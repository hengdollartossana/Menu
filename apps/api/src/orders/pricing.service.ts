import { Inject, Injectable } from '@nestjs/common';
import { bestDiscount, type CartLine, centsToKhr, type PriceTag, type Quote, type SetItem } from '@cafe/shared';
import { aliasedTable, and, asc, eq, gte, inArray, lte } from 'drizzle-orm';
import { CafeClock } from '../common/cafe-clock.js';
import { DB, type Database } from '../db/database.js';
import { discounts, products, setItems } from '../db/schema.js';
import { StorageService } from '../storage/storage.service.js';

type Product = typeof products.$inferSelect;
export type Discount = typeof discounts.$inferSelect;
export type SetContent = SetItem & { productId: string; available: boolean; imageKey: string | null };

const part = aliasedTable(products, 'part');

/** The only place that decides what something costs. */
@Injectable()
export class PricingService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly clock: CafeClock,
    private readonly storage: StorageService,
  ) {}

  runningDiscounts(): Promise<Discount[]> {
    const today = this.clock.today();
    return this.db
      .select()
      .from(discounts)
      .where(and(eq(discounts.active, true), lte(discounts.startsOn, today), gte(discounts.endsOn, today)));
  }

  /** What each set is made of, in order. Every set, or only the ones asked for. */
  async setContents(setIds?: string[]): Promise<Map<string, SetContent[]>> {
    if (setIds && !setIds.length) return new Map();
    const rows = await this.db
      .select({
        setId: setItems.setId, productId: setItems.productId, quantity: setItems.quantity,
        nameEn: part.nameEn, nameKm: part.nameKm, available: part.available, imageKey: part.imageKey,
      })
      .from(setItems)
      .innerJoin(part, eq(part.id, setItems.productId))
      .where(setIds && inArray(setItems.setId, setIds))
      .orderBy(asc(setItems.position));
    const map = new Map<string, SetContent[]>();
    for (const { setId, ...item } of rows) map.set(setId, [...(map.get(setId) ?? []), item]);
    return map;
  }

  tag(product: Product, running: Discount[], khrPerUsd: number): PriceTag {
    const best = bestDiscount(product, running);
    const priceCents = product.priceCents - (best?.offCents ?? 0);
    return {
      priceCents,
      priceKhr: centsToKhr(priceCents, khrPerUsd),
      discount: best && { type: best.rule.type, value: best.rule.value, originalCents: product.priceCents },
    };
  }

  async quote(lines: CartLine[], khrPerUsd: number): Promise<Quote> {
    const ids = lines.map((l) => l.productId);
    const [found, running, sets] = await Promise.all([
      this.db.select().from(products).where(inArray(products.id, ids)),
      this.runningDiscounts(),
      this.setContents(ids),
    ]);
    const byId = new Map(found.map((p) => [p.id, p]));
    const quote: Quote = {
      lines: [], unavailableIds: [], subtotalCents: 0, discountCents: 0, totalCents: 0, totalKhr: 0,
    };
    for (const { productId, quantity, sugar } of lines) {
      const product = byId.get(productId);
      // A sugar level the drink doesn't offer (any more) counts as unavailable, like a sold-out item.
      const sugarOk = product?.sugarLevels.length ? sugar !== null && product.sugarLevels.includes(sugar) : sugar === null;
      const includes = sets.get(productId) ?? [];
      // A set sells only while everything in it does.
      if (!product?.available || !sugarOk || includes.some((i) => !i.available)) {
        quote.unavailableIds.push(productId);
        continue;
      }
      const best = bestDiscount(product, running);
      const lineCents = product.priceCents * quantity;
      const discountCents = (best?.offCents ?? 0) * quantity;
      quote.lines.push({
        productId,
        nameEn: product.nameEn,
        nameKm: product.nameKm,
        imageUrl: this.storage.url(product.imageKey),
        quantity,
        sugar,
        includes: includes.map(({ nameEn, nameKm, quantity }) => ({ nameEn, nameKm, quantity })),
        unitPriceCents: product.priceCents,
        lineCents,
        discountCents,
        discount: best && { type: best.rule.type, value: best.rule.value },
      });
      quote.subtotalCents += lineCents;
      quote.discountCents += discountCents;
    }
    quote.totalCents = quote.subtotalCents - quote.discountCents;
    quote.totalKhr = centsToKhr(quote.totalCents, khrPerUsd);
    return quote;
  }
}
