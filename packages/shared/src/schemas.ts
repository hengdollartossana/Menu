import { z } from 'zod';
import { ORDER_STATUSES } from './status.js';
import { normalizePhone } from './phone.js';

const text = (max: number) => z.string().trim().min(1).max(max);
const optionalText = (max: number) => z.string().trim().max(max).default('');
const uuid = z.uuid();
const isoDate = z.iso.date();

export const locationSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

/** Sugar in percent of the usual amount. */
const sugar = z.int().min(0).max(100);

export const cartLineSchema = z.object({
  productId: uuid,
  quantity: z.int().min(1).max(50),
  /** One of the product's sugar levels, or null for a product without them. */
  sugar: sugar.nullable().default(null),
});
/** The same product with another sugar level is another line. */
export const lineKey = (line: { productId: string; sugar?: number | null }) => `${line.productId}:${line.sugar ?? '-'}`;
const cartLines = z
  .array(cartLineSchema)
  .min(1)
  .max(50)
  .refine((lines) => new Set(lines.map(lineKey)).size === lines.length, 'Duplicate product');

export const quoteSchema = z.object({ lines: cartLines });

const phone = z.string().max(30).refine((v) => normalizePhone(v) !== null, 'Not a phone number');

export const createOrderSchema = z.object({
  /** Made once per checkout, so a double tap or a retry can't place two orders. */
  requestId: uuid,
  tableCode: text(40),
  lines: cartLines,
  location: locationSchema,
  customerName: text(60),
  phone,
  /** Optional request for the staff, such as "less sugar" or "no chili". */
  note: optionalText(200),
  /** The total the customer saw. The server refuses the order if its own total differs. */
  expectedTotalCents: z.int().min(0),
  locale: z.enum(['en', 'km']).default('en'),
});

export const findOrderSchema = z.object({ tableCode: text(40), phone });

export const loginSchema = z.object({ email: z.email().max(200), password: z.string().min(1).max(200) });

export const categorySchema = z.object({
  nameEn: text(60),
  nameKm: optionalText(60),
  position: z.int().min(0).max(999).default(0),
  /** A set group, such as "Couple set": its products are sets, shown on the Sets tab. */
  isSet: z.boolean().default(false),
});

export const productSchema = z.object({
  categoryId: uuid,
  nameEn: text(80),
  nameKm: optionalText(80),
  descriptionEn: optionalText(500),
  descriptionKm: optionalText(500),
  priceCents: z.int().min(1).max(1_000_000),
  available: z.boolean().default(true),
  /** The sugar levels a customer can pick, lowest first. Empty: no choice, such as for food. */
  sugarLevels: z
    .array(sugar)
    .max(6)
    .default([])
    .transform((levels) => [...new Set(levels)].sort((a, b) => a - b)),
  /** What a set is made of. Only for products in a set group, which need at least one. */
  includes: z
    .array(z.object({ productId: uuid, quantity: z.int().min(1).max(20) }))
    .max(12)
    .default([])
    .refine((items) => new Set(items.map((i) => i.productId)).size === items.length, 'Duplicate product'),
});
export const productPatchSchema = z.object({ available: z.boolean() });

export const discountSchema = z
  .object({
    name: text(80),
    type: z.enum(['PERCENT', 'FIXED']),
    value: z.int().min(1).max(1_000_000),
    productId: uuid.nullable(),
    categoryId: uuid.nullable(),
    startsOn: isoDate,
    endsOn: isoDate,
    active: z.boolean().default(true),
  })
  .refine((d) => d.type !== 'PERCENT' || d.value <= 100, { path: ['value'], message: 'At most 100 percent' })
  .refine((d) => !(d.productId && d.categoryId), { path: ['productId'], message: 'Pick a product or a category' })
  .refine((d) => d.endsOn >= d.startsOn, { path: ['endsOn'], message: 'Ends before it starts' });
export const discountPatchSchema = z.object({ active: z.boolean() });

export const settingsSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  radiusM: z.int().min(10).max(50_000),
  khrPerUsd: z.int().min(1).max(100_000),
  expireMinutes: z.int().min(1).max(120),
  acceptingOrders: z.boolean(),
  cafePhone: optionalText(30),
});

export const tableSchema = z.object({ label: text(20) });

export const staffSchema = z.object({
  telegramUserId: z.string().regex(/^\d{1,19}$/, 'Digits only'),
  name: text(80),
});

export const orderMoveSchema = z.object({
  from: z.enum(ORDER_STATUSES),
  to: z.enum(ORDER_STATUSES),
});

export type CartLine = z.infer<typeof cartLineSchema>;
export type CreateOrderInput = z.infer<typeof createOrderSchema>;
export type ProductInput = z.infer<typeof productSchema>;
export type CategoryInput = z.infer<typeof categorySchema>;
export type DiscountInput = z.infer<typeof discountSchema>;
export type SettingsInput = z.infer<typeof settingsSchema>;
export type StaffInput = z.infer<typeof staffSchema>;
