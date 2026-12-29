export type DiscountType = 'PERCENT' | 'FIXED';

export interface DiscountRule {
  id: string;
  type: DiscountType;
  /** Whole percent for PERCENT, cents off each item for FIXED. */
  value: number;
  /** Both null means the discount applies to the whole menu. */
  productId: string | null;
  categoryId: string | null;
}

/** Cents taken off one item. Never more than its price. */
export function discountPerItem(priceCents: number, rule: Pick<DiscountRule, 'type' | 'value'>): number {
  const off = rule.type === 'PERCENT' ? Math.round((priceCents * rule.value) / 100) : rule.value;
  return Math.min(priceCents, Math.max(0, off));
}

/** Discounts don't stack: the one that saves the customer most wins. */
export function bestDiscount<R extends DiscountRule>(
  product: { id: string; categoryId: string; priceCents: number },
  rules: readonly R[],
): { rule: R; offCents: number } | null {
  let best: { rule: R; offCents: number } | null = null;
  for (const rule of rules) {
    if (rule.productId && rule.productId !== product.id) continue;
    if (rule.categoryId && rule.categoryId !== product.categoryId) continue;
    const offCents = discountPerItem(product.priceCents, rule);
    if (offCents > 0 && offCents > (best?.offCents ?? 0)) best = { rule, offCents };
  }
  return best;
}
