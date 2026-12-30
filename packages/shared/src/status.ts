export const ORDER_STATUSES = [
  'PENDING',
  'APPROVED',
  'COOKING',
  'READY',
  'COMPLETED',
  'CANCELLED',
  'EXPIRED',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const FINAL_STATUSES: readonly OrderStatus[] = ['COMPLETED', 'CANCELLED', 'EXPIRED'];
export const isFinal = (status: OrderStatus) => FINAL_STATUSES.includes(status);

export type Actor = 'CUSTOMER' | 'STAFF' | 'ADMIN' | 'SYSTEM';

/** What staff can do with a Telegram button. */
const STAFF_MOVES: Partial<Record<OrderStatus, readonly OrderStatus[]>> = {
  PENDING: ['APPROVED', 'CANCELLED'],
  APPROVED: ['COOKING', 'CANCELLED'],
  COOKING: ['READY'],
  READY: ['COMPLETED'],
};

/** Admins can also cancel late, for an order that nobody picks up or pays for. */
const ADMIN_MOVES: Partial<Record<OrderStatus, readonly OrderStatus[]>> = {
  ...STAFF_MOVES,
  COOKING: ['READY', 'CANCELLED'],
  READY: ['COMPLETED', 'CANCELLED'],
};

export function nextStatuses(from: OrderStatus, actor: Actor): readonly OrderStatus[] {
  if (actor === 'STAFF') return STAFF_MOVES[from] ?? [];
  if (actor === 'ADMIN') return ADMIN_MOVES[from] ?? [];
  if (actor === 'SYSTEM') return from === 'PENDING' ? ['EXPIRED'] : [];
  return [];
}

/** Orders that are on the table: waiting, approved, cooking or ready. */
export const OPEN_STATUSES: readonly OrderStatus[] = ['PENDING', 'APPROVED', 'COOKING', 'READY'];
/** An order can be marked paid once the cafe has taken it, until it is closed. */
export const PAYABLE_STATUSES: readonly OrderStatus[] = ['APPROVED', 'COOKING', 'READY'];
