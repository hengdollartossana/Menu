import {
  type DiscountType, formatDistance, formatKhr, formatPhone, formatUsd, nextStatuses, type OrderStatus, PAYABLE_STATUSES,
} from '@cafe/shared';
import type { CafeClock } from '../common/cafe-clock.js';
import type { FullOrder } from '../orders/orders.service.js';
import type { InlineButton } from './telegram-api.js';

const escapeHtml = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

export const discountName = (d: { type: DiscountType; value: number }, product: string) =>
  `${d.type === 'PERCENT' ? `${d.value}%` : formatUsd(d.value)} off ${lowerFirst(product)}`;

const BUTTONS: Partial<Record<OrderStatus, Pick<InlineButton, 'text' | 'style'>>> = {
  APPROVED: { text: 'Approve', style: 'success' },
  COOKING: { text: 'Start cooking', style: 'primary' },
  READY: { text: 'Mark as ready', style: 'success' },
  COMPLETED: { text: 'Paid and done', style: 'success' },
  CANCELLED: { text: 'Cancel', style: 'danger' },
};

/** "1042:PENDING:APPROVED". The status the button was made for travels with it, so an old button can't act. */
export const encodeMove = (number: number, from: OrderStatus, to: OrderStatus) => `${number}:${from}:${to}`;

export function decodeMove(data: string): { number: number; from: OrderStatus; to: OrderStatus } | null {
  const match = /^(\d{1,9}):([A-Z]+):([A-Z]+)$/.exec(data);
  return match && { number: Number(match[1]), from: match[2] as OrderStatus, to: match[3] as OrderStatus };
}

/** "1042:PAID". Marking paid twice is refused by the database, so it needs no status. */
export const encodePaid = (number: number) => `${number}:PAID`;

export function decodePaid(data: string): number | null {
  const match = /^(\d{1,9}):PAID$/.exec(data);
  return match ? Number(match[1]) : null;
}

export function orderMessage(full: FullOrder, clock: CafeClock) {
  const { order, items, events } = full;
  const last = events.findLast((e) => e.status === order.status);
  const by = `by ${last?.actorName ?? 'the admin'} at ${last ? clock.time(last.at) : ''}`;
  const minutes = Math.round((order.expiresAt.getTime() - order.createdAt.getTime()) / 60_000);
  const [title, note] = {
    PENDING: [`New order #${order.number}`, `Waiting for approval until ${clock.time(order.expiresAt)}`],
    APPROVED: [`Order #${order.number} approved`, `Approved ${by}`],
    COOKING: [`Order #${order.number} cooking`, `Started ${by}`],
    READY: [`Order #${order.number} ready`, `Marked ready ${by}`],
    COMPLETED: [`Order #${order.number} completed`, `Closed ${by}`],
    CANCELLED: [`Order #${order.number} cancelled`, `Cancelled ${by}`],
    EXPIRED: [`Order #${order.number} expired`, `Nobody answered within ${minutes} minutes`],
  }[order.status] as [string, string];

  const lines = items.flatMap((i) => {
    const sugar = i.sugar === null ? '' : ` (${i.sugar}% sugar)`;
    const line = [`${i.quantity} × ${i.nameEn}${sugar}: ${formatUsd(i.unitPriceCents * i.quantity)}`];
    if (i.includes.length) line.push(`   ${i.includes.map((p) => `${p.quantity * i.quantity} × ${p.nameEn}`).join(', ')}`);
    if (i.discountCents && i.discountType && i.discountValue)
      line.push(`${discountName({ type: i.discountType, value: i.discountValue }, i.nameEn)}: ${formatUsd(-i.discountCents)}`);
    return line;
  });
  const text = [
    `<b>${title}</b>`,
    escapeHtml(note),
    '',
    `Table ${escapeHtml(order.tableLabel)}`,
    escapeHtml(order.customerName) + (order.telegramName ? ` (Telegram: ${escapeHtml(order.telegramName)})` : ''),
    formatPhone(order.phone),
    `${formatDistance(order.distanceM)} from the cafe`,
    ...(order.note ? ['', `<b>Note:</b> ${escapeHtml(order.note)}`] : []),
    '',
    ...lines.map(escapeHtml),
    '',
    `<b>Cash: ${formatUsd(order.totalCents)} or ${formatKhr(order.totalKhr)}</b>`,
    ...payment(full, clock),
  ].join('\n');

  const paid = order.paidAt !== null;
  const buttons = nextStatuses(order.status, 'STAFF').map((to): InlineButton => ({
    ...BUTTONS[to]!,
    ...(to === 'COMPLETED' && paid ? { text: 'Done' } : {}),
    callback_data: encodeMove(order.number, order.status, to),
  }));
  const payButton: InlineButton[] = !paid && PAYABLE_STATUSES.includes(order.status)
    ? [{ text: 'Mark paid', style: 'primary', callback_data: encodePaid(order.number) }]
    : [];
  const rows = [buttons, payButton].filter((row) => row.length);
  return { text, parse_mode: 'HTML', reply_markup: { inline_keyboard: rows } };
}

function payment({ order }: FullOrder, clock: CafeClock): string[] {
  if (order.paidAt) {
    const who = order.paidActor === 'STAFF' ? order.paidBy ?? 'staff' : 'the admin';
    const refund = order.status === 'CANCELLED' ? '. Give the money back' : '';
    return [`Paid at ${clock.time(order.paidAt)}, taken by ${escapeHtml(who)}${refund}`];
  }
  return PAYABLE_STATUSES.includes(order.status) ? ['<b>Not paid yet</b>'] : [];
}
