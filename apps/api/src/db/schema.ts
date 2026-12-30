import { sql } from 'drizzle-orm';
import {
  bigint, boolean, check, date, doublePrecision, index, integer, jsonb, pgEnum, pgTable, primaryKey, text, timestamp, uuid,
} from 'drizzle-orm/pg-core';

// Money columns are integers: *_cents is USD cents, *_khr is riel.

export const orderStatus = pgEnum('order_status', [
  'PENDING', 'APPROVED', 'COOKING', 'READY', 'COMPLETED', 'CANCELLED', 'EXPIRED',
]);
export const discountType = pgEnum('discount_type', ['PERCENT', 'FIXED']);
export const actorType = pgEnum('actor_type', ['CUSTOMER', 'STAFF', 'ADMIN', 'SYSTEM']);

const id = () => uuid('id').primaryKey().defaultRandom();
const at = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => at('created_at').notNull().defaultNow();

/** One row, id 1. */
export const settings = pgTable(
  'settings',
  {
    id: integer('id').primaryKey().default(1),
    latitude: doublePrecision('latitude'),
    longitude: doublePrecision('longitude'),
    radiusM: integer('radius_m').notNull().default(300),
    khrPerUsd: integer('khr_per_usd').notNull().default(4000),
    expireMinutes: integer('expire_minutes').notNull().default(10),
    acceptingOrders: boolean('accepting_orders').notNull().default(true),
    cafePhone: text('cafe_phone').notNull().default(''),
    telegramChatId: bigint('telegram_chat_id', { mode: 'number' }),
    telegramChatTitle: text('telegram_chat_title'),
    telegramConnectCode: text('telegram_connect_code'),
    telegramConnectExpiresAt: at('telegram_connect_expires_at'),
  },
  (t) => [check('settings_one_row', sql`${t.id} = 1`)],
);

export const categories = pgTable('categories', {
  id: id(),
  nameEn: text('name_en').notNull(),
  nameKm: text('name_km').notNull().default(''),
  position: integer('position').notNull().default(0),
  /** A set group, such as "Couple set". Its products are sets, see setItems. */
  isSet: boolean('is_set').notNull().default(false),
  createdAt: createdAt(),
});

export const products = pgTable(
  'products',
  {
    id: id(),
    categoryId: uuid('category_id').notNull().references(() => categories.id, { onDelete: 'restrict' }),
    nameEn: text('name_en').notNull(),
    nameKm: text('name_km').notNull().default(''),
    descriptionEn: text('description_en').notNull().default(''),
    descriptionKm: text('description_km').notNull().default(''),
    priceCents: integer('price_cents').notNull(),
    /** Object storage key. A value that starts with "/" is a sample picture served by the web app. */
    imageKey: text('image_key'),
    available: boolean('available').notNull().default(true),
    /** Sugar levels in percent that customers pick from, lowest first. Empty: no choice. */
    sugarLevels: integer('sugar_levels').array().notNull().default(sql`'{}'::integer[]`),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.categoryId), check('products_price_positive', sql`${t.priceCents} > 0`)],
);

/** What a set is made of, such as 1 × Beef noodle soup and 1 × Coca-Cola. */
export const setItems = pgTable(
  'set_items',
  {
    setId: uuid('set_id').notNull().references(() => products.id, { onDelete: 'cascade' }),
    /** Restrict: a product can't be deleted while a set still holds it. */
    productId: uuid('product_id').notNull().references(() => products.id, { onDelete: 'restrict' }),
    position: integer('position').notNull(),
    quantity: integer('quantity').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.setId, t.productId] }),
    index().on(t.productId),
    check('set_items_quantity_positive', sql`${t.quantity} > 0`),
  ],
);

export const discounts = pgTable('discounts', {
  id: id(),
  name: text('name').notNull(),
  type: discountType('type').notNull(),
  value: integer('value').notNull(),
  /** Both null: the whole menu. */
  productId: uuid('product_id').references(() => products.id, { onDelete: 'cascade' }),
  categoryId: uuid('category_id').references(() => categories.id, { onDelete: 'cascade' }),
  /** Both days included, in the cafe's time zone. */
  startsOn: date('starts_on').notNull(),
  endsOn: date('ends_on').notNull(),
  active: boolean('active').notNull().default(true),
  createdAt: createdAt(),
});

export const cafeTables = pgTable('cafe_tables', {
  id: id(),
  label: text('label').notNull().unique(),
  /** Random, in the QR code. Making a new one turns old printed codes off. */
  code: text('code').notNull().unique(),
  createdAt: createdAt(),
});

export const orders = pgTable(
  'orders',
  {
    id: id(),
    number: integer('number').notNull().unique().generatedAlwaysAsIdentity({ startWith: 1001 }),
    /** Opens the customer's status page. */
    token: text('token').notNull().unique(),
    requestId: uuid('request_id').notNull().unique(),
    status: orderStatus('status').notNull().default('PENDING'),
    tableId: uuid('table_id').references(() => cafeTables.id, { onDelete: 'set null' }),
    tableLabel: text('table_label').notNull(),
    customerName: text('customer_name').notNull(),
    /** Normalized, see normalizePhone. */
    phone: text('phone').notNull(),
    /** The customer's note for the staff. Empty when there is none. */
    note: text('note').notNull().default(''),
    telegramUserId: text('telegram_user_id'),
    telegramName: text('telegram_name'),
    locale: text('locale').notNull().default('en'),
    /** The distance is kept, the customer's coordinates are not. */
    distanceM: integer('distance_m').notNull(),
    subtotalCents: integer('subtotal_cents').notNull(),
    discountCents: integer('discount_cents').notNull(),
    totalCents: integer('total_cents').notNull(),
    khrPerUsd: integer('khr_per_usd').notNull(),
    totalKhr: integer('total_khr').notNull(),
    expiresAt: at('expires_at').notNull(),
    telegramChatId: bigint('telegram_chat_id', { mode: 'number' }),
    telegramMessageId: integer('telegram_message_id'),
    /** When the customer paid. Null until then. Closing an order as paid and done also sets it. */
    paidAt: at('paid_at'),
    paidActor: actorType('paid_actor'),
    paidBy: text('paid_by'),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.createdAt), index().on(t.status), index().on(t.tableId, t.phone)],
);

export const orderItems = pgTable(
  'order_items',
  {
    id: id(),
    orderId: uuid('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    /** Only for reports. Name and price below are copies, so later menu edits don't change old orders. */
    productId: uuid('product_id').references(() => products.id, { onDelete: 'set null' }),
    nameEn: text('name_en').notNull(),
    nameKm: text('name_km').notNull(),
    unitPriceCents: integer('unit_price_cents').notNull(),
    quantity: integer('quantity').notNull(),
    /** The sugar level picked, in percent. Null for products without a choice. */
    sugar: integer('sugar'),
    /** For a set, a copy of what was in it. */
    includes: jsonb('includes').$type<{ nameEn: string; nameKm: string; quantity: number }[]>().notNull().default([]),
    discountType: discountType('discount_type'),
    discountValue: integer('discount_value'),
    /** For the whole line. */
    discountCents: integer('discount_cents').notNull().default(0),
  },
  (t) => [index().on(t.orderId), check('order_items_quantity_positive', sql`${t.quantity} > 0`)],
);

export const orderEvents = pgTable(
  'order_events',
  {
    id: id(),
    orderId: uuid('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
    status: orderStatus('status').notNull(),
    actor: actorType('actor').notNull(),
    actorName: text('actor_name'),
    at: at('at').notNull(),
  },
  (t) => [index().on(t.orderId)],
);

export const staff = pgTable('staff', {
  id: id(),
  telegramUserId: text('telegram_user_id').notNull().unique(),
  name: text('name').notNull(),
  username: text('username'),
  /** False while the person has only sent /join and waits for the admin. */
  approved: boolean('approved').notNull().default(false),
  createdAt: createdAt(),
});

export const admins = pgTable('admins', {
  id: id(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  createdAt: createdAt(),
});

export const adminSessions = pgTable('admin_sessions', {
  /** SHA-256 of the cookie, so a leaked table can't be used to sign in. */
  tokenHash: text('token_hash').primaryKey(),
  adminId: uuid('admin_id').notNull().references(() => admins.id, { onDelete: 'cascade' }),
  expiresAt: at('expires_at').notNull(),
});
