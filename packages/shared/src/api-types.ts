import type { DiscountType } from './discounts.js';
import type { Actor, OrderStatus } from './status.js';

export type ErrorCode =
  | 'INVALID_INPUT'
  | 'NOT_FOUND'
  | 'UNAUTHORIZED'
  | 'TOO_MANY_REQUESTS'
  | 'TABLE_NOT_FOUND'
  | 'OUTSIDE_ZONE'
  | 'NOT_ACCEPTING_ORDERS'
  | 'ITEM_UNAVAILABLE'
  | 'PRICE_CHANGED'
  | 'TOO_MANY_OPEN_ORDERS'
  | 'STATUS_CHANGED'
  | 'IN_USE'
  | 'TELEGRAM_FAILED'
  | 'BAD_IMAGE'
  | 'INTERNAL';

export interface ApiError {
  code: ErrorCode;
  message: string;
}

export interface ZoneCheck {
  inside: boolean;
  distanceM: number;
  radiusM: number;
}

export interface PriceTag {
  priceCents: number;
  priceKhr: number;
  /** Present when a discount is running. The two fields above are already discounted. */
  discount: { type: DiscountType; value: number; originalCents: number } | null;
}

export interface MenuProduct extends PriceTag {
  id: string;
  categoryId: string;
  nameEn: string;
  nameKm: string;
  descriptionEn: string;
  descriptionKm: string;
  imageUrl: string | null;
  available: boolean;
  /** Lowest first. Empty when the customer doesn't choose. */
  sugarLevels: number[];
  /** What the set is made of, with pictures. Empty for a product that isn't a set. */
  includes: (SetItem & { imageUrl: string | null })[];
}

/** One product in a set, such as 1 × Coca-Cola. */
export interface SetItem {
  nameEn: string;
  nameKm: string;
  quantity: number;
}

export interface MenuCategory {
  id: string;
  nameEn: string;
  nameKm: string;
  /** A set group: shown on the Sets tab, not with the categories. */
  isSet: boolean;
}

export interface Menu {
  table: { label: string };
  acceptingOrders: boolean;
  categories: MenuCategory[];
  products: MenuProduct[];
}

export interface QuoteLine {
  productId: string;
  nameEn: string;
  nameKm: string;
  imageUrl: string | null;
  quantity: number;
  /** The sugar level picked, in percent, or null. */
  sugar: number | null;
  /** For a set, what's in one of it. */
  includes: SetItem[];
  unitPriceCents: number;
  /** Before the discount. */
  lineCents: number;
  discountCents: number;
  discount: { type: DiscountType; value: number } | null;
}

export interface Quote {
  lines: QuoteLine[];
  /** Products that were in the request but are sold out or gone. */
  unavailableIds: string[];
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
  totalKhr: number;
}

export interface OrderView {
  number: number;
  tableLabel: string;
  status: OrderStatus;
  createdAt: string;
  expiresAt: string;
  expireMinutes: number;
  approvedAt: string | null;
  cookingAt: string | null;
  readyAt: string | null;
  cafePhone: string;
  items: Omit<QuoteLine, 'imageUrl'>[];
  totalCents: number;
  totalKhr: number;
}

export interface CustomerIdentity {
  /** False until a Telegram login client is configured on the server. */
  telegramLogin: boolean;
  telegramName: string | null;
}

export interface AdminOrder {
  id: string;
  number: number;
  status: OrderStatus;
  tableLabel: string;
  customerName: string;
  phone: string;
  /** The customer's note for the staff, or an empty string. */
  note: string;
  telegramName: string | null;
  distanceM: number;
  createdAt: string;
  totalCents: number;
  totalKhr: number;
  /** False when the message to the staff group couldn't be sent. */
  inTelegram: boolean;
  /** Null while the customer hasn't paid. */
  paid: { at: string; actor: Actor; actorName: string | null } | null;
  items: { nameEn: string; quantity: number; sugar: number | null; includes: SetItem[]; lineCents: number; discountCents: number; discount: QuoteLine['discount'] }[];
  events: { status: OrderStatus; actor: Actor; actorName: string | null; at: string }[];
}

export interface AdminProduct {
  id: string;
  categoryId: string;
  categoryName: string;
  /** True when the product is a set. */
  isSet: boolean;
  nameEn: string;
  nameKm: string;
  descriptionEn: string;
  descriptionKm: string;
  priceCents: number;
  priceKhr: number;
  imageUrl: string | null;
  available: boolean;
  sugarLevels: number[];
  /** For a set, the products in it, in order. */
  includes: (SetItem & { productId: string })[];
  discount: { type: DiscountType; value: number } | null;
}

export interface AdminCategory extends MenuCategory {
  position: number;
  productCount: number;
}

export interface AdminDiscount {
  id: string;
  name: string;
  type: DiscountType;
  value: number;
  productId: string | null;
  categoryId: string | null;
  appliesTo: string;
  startsOn: string;
  endsOn: string;
  active: boolean;
  runningNow: boolean;
}

export interface AdminSettings {
  latitude: number | null;
  longitude: number | null;
  radiusM: number;
  khrPerUsd: number;
  expireMinutes: number;
  acceptingOrders: boolean;
  cafePhone: string;
}

export interface AdminTable {
  id: string;
  label: string;
  code: string;
  /** Null when the table is free: no order on it is waiting, being made or being served. */
  busy: {
    orders: number;
    /** When the oldest open order came in. */
    since: string;
    /** What the open orders still owe. */
    unpaidCents: number;
    unpaidKhr: number;
  } | null;
}

export interface AdminTelegram {
  configured: boolean;
  botUsername: string | null;
  group: { title: string; members: number | null } | null;
  staff: { id: string; telegramUserId: string; name: string; username: string | null; approved: boolean }[];
}
