import {
  Body, Controller, Delete, Get, Inject, Param, ParseUUIDPipe, Patch, Post, Put, UploadedFile, UseGuards, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  type AdminCategory, type AdminDiscount, type AdminProduct, bestDiscount, type CategoryInput, categorySchema, centsToKhr,
  type DiscountInput, discountPatchSchema, discountSchema, type ProductInput, productPatchSchema, productSchema,
} from '@cafe/shared';
import { and, asc, count, desc, eq, inArray, ne } from 'drizzle-orm';
import { CafeClock } from '../common/cafe-clock.js';
import { AppError } from '../common/errors.js';
import { SettingsService } from '../common/settings.service.js';
import { valid } from '../common/zod.pipe.js';
import { DB, type Database } from '../db/database.js';
import { categories, discounts, products, setItems } from '../db/schema.js';
import { type Discount, PricingService } from '../orders/pricing.service.js';
import { StorageService } from '../storage/storage.service.js';
import { AdminGuard } from './auth.js';

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const found = <T>(row: T | undefined): T => {
  if (!row) throw new AppError('NOT_FOUND', 'It may have been deleted already.');
  return row;
};

@Controller('admin')
@UseGuards(AdminGuard)
export class CatalogController {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly settings: SettingsService,
    private readonly pricing: PricingService,
    private readonly storage: StorageService,
    private readonly clock: CafeClock,
  ) {}

  // Products

  @Get('products')
  async listProducts(): Promise<AdminProduct[]> {
    const [rows, running, settings, sets] = await Promise.all([
      this.db
        .select()
        .from(products)
        .innerJoin(categories, eq(categories.id, products.categoryId))
        .orderBy(asc(categories.position), asc(categories.createdAt), asc(products.createdAt)),
      this.pricing.runningDiscounts(),
      this.settings.get(),
      this.pricing.setContents(),
    ]);
    return rows.map(({ products: p, categories: c }) => {
      const best = bestDiscount(p, running);
      return {
        id: p.id,
        categoryId: p.categoryId,
        categoryName: c.nameEn,
        isSet: c.isSet,
        nameEn: p.nameEn,
        nameKm: p.nameKm,
        descriptionEn: p.descriptionEn,
        descriptionKm: p.descriptionKm,
        priceCents: p.priceCents,
        priceKhr: centsToKhr(p.priceCents, settings.khrPerUsd),
        imageUrl: this.storage.url(p.imageKey),
        available: p.available,
        sugarLevels: p.sugarLevels,
        includes: (sets.get(p.id) ?? []).map(({ productId, nameEn, nameKm, quantity }) => ({ productId, nameEn, nameKm, quantity })),
        discount: best && { type: best.rule.type, value: best.rule.value },
      };
    });
  }

  @Post('products')
  async createProduct(@Body(valid(productSchema)) body: ProductInput) {
    const { includes, ...fields } = await this.checkProduct(body);
    return this.db.transaction(async (tx) => {
      const [row] = await tx.insert(products).values(fields).returning({ id: products.id });
      await this.saveIncludes(tx, row!.id, includes);
      return row;
    });
  }

  @Put('products/:id')
  async updateProduct(@Param('id', ParseUUIDPipe) id: string, @Body(valid(productSchema)) body: ProductInput) {
    const { includes, ...fields } = await this.checkProduct(body, id);
    if (includes.length) {
      // Becoming a set while sitting in another set would make a set of sets.
      const [held] = await this.db.select({ n: count() }).from(setItems).where(eq(setItems.productId, id));
      if (held!.n) throw new AppError('IN_USE', 'A set holds this product. Take it out of that set first.');
    }
    return this.db.transaction(async (tx) => {
      const [row] = await tx.update(products).set(fields).where(eq(products.id, id)).returning({ id: products.id });
      found(row);
      await tx.delete(setItems).where(eq(setItems.setId, id));
      await this.saveIncludes(tx, id, includes);
      return row;
    });
  }

  @Patch('products/:id')
  async setAvailable(@Param('id', ParseUUIDPipe) id: string, @Body(valid(productPatchSchema)) body: { available: boolean }) {
    const [row] = await this.db.update(products).set(body).where(eq(products.id, id)).returning({ id: products.id });
    return found(row);
  }

  @Delete('products/:id')
  async deleteProduct(@Param('id', ParseUUIDPipe) id: string) {
    const [held] = await this.db
      .select({ name: products.nameEn })
      .from(setItems)
      .innerJoin(products, eq(products.id, setItems.setId))
      .where(eq(setItems.productId, id))
      .limit(1);
    if (held) throw new AppError('IN_USE', `It’s in the set “${held.name}”. Take it out of that set first.`);
    const [row] = await this.db.delete(products).where(eq(products.id, id)).returning();
    await this.storage.remove(found(row).imageKey);
    return { ok: true };
  }

  @Post('products/:id/image')
  @UseInterceptors(FileInterceptor('image', { limits: { fileSize: MAX_IMAGE_BYTES, files: 1 } }))
  async setImage(@Param('id', ParseUUIDPipe) id: string, @UploadedFile() file: Express.Multer.File | undefined) {
    if (!file) throw new AppError('BAD_IMAGE', 'Choose a picture first.');
    const [before] = await this.db.select().from(products).where(eq(products.id, id));
    found(before);
    const imageKey = await this.storage.saveImage(file.buffer);
    await this.db.update(products).set({ imageKey }).where(eq(products.id, id));
    await this.storage.remove(before!.imageKey);
    return { imageUrl: this.storage.url(imageKey) };
  }

  // Categories

  @Get('categories')
  async listCategories(): Promise<AdminCategory[]> {
    return this.db
      .select({
        id: categories.id,
        nameEn: categories.nameEn,
        nameKm: categories.nameKm,
        position: categories.position,
        isSet: categories.isSet,
        productCount: count(products.id),
      })
      .from(categories)
      .leftJoin(products, eq(products.categoryId, categories.id))
      .groupBy(categories.id)
      .orderBy(asc(categories.position), asc(categories.createdAt));
  }

  @Post('categories')
  async createCategory(@Body(valid(categorySchema)) body: CategoryInput) {
    const [row] = await this.db.insert(categories).values(body).returning({ id: categories.id });
    return row;
  }

  @Put('categories/:id')
  async updateCategory(@Param('id', ParseUUIDPipe) id: string, @Body(valid(categorySchema)) body: CategoryInput) {
    // Products and sets are kept apart, so a group with products in it can't switch between them.
    const [used] = await this.db
      .select({ n: count() })
      .from(products)
      .innerJoin(categories, eq(categories.id, products.categoryId))
      .where(and(eq(categories.id, id), ne(categories.isSet, body.isSet)));
    if (used!.n) throw new AppError('IN_USE', 'Move or delete its products first, then change whether it holds sets.');
    const [row] = await this.db.update(categories).set(body).where(eq(categories.id, id)).returning({ id: categories.id });
    return found(row);
  }

  @Delete('categories/:id')
  async deleteCategory(@Param('id', ParseUUIDPipe) id: string) {
    const [used] = await this.db.select({ n: count() }).from(products).where(eq(products.categoryId, id));
    if (used!.n) throw new AppError('IN_USE', 'Move or delete its products first.');
    await this.db.delete(categories).where(eq(categories.id, id));
    return { ok: true };
  }

  // Discounts

  @Get('discounts')
  async listDiscounts(): Promise<AdminDiscount[]> {
    const rows = await this.db
      .select({ discount: discounts, product: products.nameEn, category: categories.nameEn })
      .from(discounts)
      .leftJoin(products, eq(products.id, discounts.productId))
      .leftJoin(categories, eq(categories.id, discounts.categoryId))
      .orderBy(desc(discounts.startsOn), desc(discounts.createdAt));
    return rows.map(({ discount: d, product, category }) => ({
      id: d.id,
      name: d.name,
      type: d.type,
      value: d.value,
      productId: d.productId,
      categoryId: d.categoryId,
      appliesTo: product ?? (category ? `All ${category.toLowerCase()}` : 'Whole menu'),
      startsOn: d.startsOn,
      endsOn: d.endsOn,
      active: d.active,
      runningNow: this.isRunning(d),
    }));
  }

  @Post('discounts')
  async createDiscount(@Body(valid(discountSchema)) body: DiscountInput) {
    await this.requireTarget(body);
    const [row] = await this.db.insert(discounts).values(body).returning({ id: discounts.id });
    return row;
  }

  @Put('discounts/:id')
  async updateDiscount(@Param('id', ParseUUIDPipe) id: string, @Body(valid(discountSchema)) body: DiscountInput) {
    await this.requireTarget(body);
    const [row] = await this.db.update(discounts).set(body).where(eq(discounts.id, id)).returning({ id: discounts.id });
    return found(row);
  }

  @Patch('discounts/:id')
  async setActive(@Param('id', ParseUUIDPipe) id: string, @Body(valid(discountPatchSchema)) body: { active: boolean }) {
    const [row] = await this.db.update(discounts).set(body).where(eq(discounts.id, id)).returning({ id: discounts.id });
    return found(row);
  }

  @Delete('discounts/:id')
  async deleteDiscount(@Param('id', ParseUUIDPipe) id: string) {
    await this.db.delete(discounts).where(eq(discounts.id, id));
    return { ok: true };
  }

  private isRunning(d: Discount) {
    const today = this.clock.today();
    return d.active && d.startsOn <= today && today <= d.endsOn;
  }

  private async requireCategory(id: string) {
    const [row] = await this.db.select({ id: categories.id, isSet: categories.isSet }).from(categories).where(eq(categories.id, id));
    if (!row) throw new AppError('INVALID_INPUT', 'Pick a category.');
    return row;
  }

  /** A set needs what's in it, made of ordinary products. Anything else has nothing in it. */
  private async checkProduct(body: ProductInput, id?: string): Promise<ProductInput> {
    const { isSet } = await this.requireCategory(body.categoryId);
    if (!isSet) return { ...body, includes: [] };
    if (!body.includes.length) throw new AppError('INVALID_INPUT', 'Add what’s in the set.');
    const ids = body.includes.map((i) => i.productId);
    if (id && ids.includes(id)) throw new AppError('INVALID_INPUT', 'A set can’t hold itself.');
    const parts = await this.db
      .select({ id: products.id, isSet: categories.isSet })
      .from(products)
      .innerJoin(categories, eq(categories.id, products.categoryId))
      .where(inArray(products.id, ids));
    if (parts.length !== ids.length) throw new AppError('INVALID_INPUT', 'A product in the set was deleted. Pick it again.');
    if (parts.some((p) => p.isSet)) throw new AppError('INVALID_INPUT', 'A set can hold products, not other sets.');
    return body;
  }

  private async saveIncludes(tx: Pick<Database, 'insert'>, setId: string, includes: ProductInput['includes']) {
    if (!includes.length) return;
    await tx.insert(setItems).values(includes.map(({ productId, quantity }, position) => ({ setId, productId, quantity, position })));
  }

  private async requireTarget({ productId, categoryId }: DiscountInput) {
    if (categoryId) await this.requireCategory(categoryId);
    if (productId) {
      const [row] = await this.db.select({ id: products.id }).from(products).where(eq(products.id, productId));
      if (!row) throw new AppError('INVALID_INPUT', 'Pick a product.');
    }
  }
}
