import { Inject, Injectable } from '@nestjs/common';
import { bestDiscount, type CartLine, centsToKhr, type PriceTag, type Quote } from '@cafe/shared';
import { and, eq, gte, inArray, lte } from 'drizzle-orm';
import { CafeClock } from '../common/cafe-clock.js';
import { DB, type Database } from '../db/database.js';
import { discounts, products } from '../db/schema.js';
import { StorageService } from '../storage/storage.service.js';

type Product = typeof products.$inferSelect;
export type Discount = typeof discounts.$inferSelect;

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
    const [found, running] = await Promise.all([
      this.db.select().from(products).where(inArray(products.id, lines.map((l) => l.productId))),
      this.runningDiscounts(),
    ]);
    const byId = new Map(found.map((p) => [p.id, p]));
    const quote: Quote = {
      lines: [], unavailableIds: [], subtotalCents: 0, discountCents: 0, totalCents: 0, totalKhr: 0,
    };
    for (const { productId, quantity, sugar } of lines) {
      const product = byId.get(productId);
      // A sugar level the drink doesn't offer (any more) counts as unavailable, like a sold-out item.
      const sugarOk = product?.sugarLevels.length ? sugar !== null && product.sugarLevels.includes(sugar) : sugar === null;
      if (!product?.available || !sugarOk) {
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
