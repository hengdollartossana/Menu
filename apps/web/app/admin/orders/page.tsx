'use client';

import { type AdminOrder, formatDistance, formatKhr, formatUsd, nextStatuses, ORDER_STATUSES, type OrderStatus, PAYABLE_STATUSES } from '@cafe/shared';
import {
  BellRingingIcon, CheckCircleIcon, CheckIcon, CookingPotIcon, CurrencyCircleDollarIcon, HourglassMediumIcon, PaperPlaneTiltIcon, WarningIcon, XCircleIcon,
} from '@phosphor-icons/react';
import { useState } from 'react';
import { dayText, discountText, PageHeader, Problem, timeText, useAction, useData } from '@/components/admin/parts';
import { Dialog, StatusBadge } from '@/components/ui';
import { post } from '@/lib/api';
import { texts } from '@/lib/i18n';
import { includesIn } from '@/lib/use-locale';

const LABELS = texts.en.status;
const unpaid = (o: AdminOrder) => !o.paid && PAYABLE_STATUSES.includes(o.status);

export default function OrdersPage() {
  const [day, setDay] = useState('');
  const { data, error, refresh } = useData<{ day: string; today: string; orders: AdminOrder[] }>(
    `/admin/orders${day ? `?day=${day}` : ''}`, 10,
  );
  const [filter, setFilter] = useState<OrderStatus | 'ALL' | 'UNPAID'>('ALL');
  const [openId, setOpenId] = useState<string | null>(null);

  const orders = data?.orders ?? [];
  const shown = filter === 'ALL' ? orders : orders.filter((o) => (filter === 'UNPAID' ? unpaid(o) : o.status === filter));
  const owed = orders.filter(unpaid);
  const open = orders.find((o) => o.id === openId);
  const isToday = !data || data.day === data.today;

  return (
    <>
      <PageHeader title="Orders" subtitle={`${isToday ? 'Today' : dayText(data.day)}, ${orders.length} ${orders.length === 1 ? 'order' : 'orders'}`}>
        <input
          className="input" style={{ width: 180 }} type="date" aria-label="Day" value={data?.day ?? ''} max={data?.today}
          onChange={(e) => setDay(e.target.value === data?.today ? '' : e.target.value)}
        />
      </PageHeader>
      <Problem error={error} />
      <div className="chips">
        {(['ALL', ...ORDER_STATUSES] as const).map((status) => (
          <button type="button" className="chip" key={status} aria-pressed={filter === status} onClick={() => setFilter(status)}>
            {status === 'ALL' ? 'All' : LABELS[status]}
            <span className="caption">{status === 'ALL' ? orders.length : orders.filter((o) => o.status === status).length}</span>
          </button>
        ))}
        <button type="button" className="chip" aria-pressed={filter === 'UNPAID'} onClick={() => setFilter('UNPAID')}>
          Not paid
          <span className="caption">{owed.length}</span>
        </button>
      </div>
      {owed.length > 0 && (
        <p className="notice wait body-m">
          <CurrencyCircleDollarIcon size={20} aria-hidden />
          {owed.length} {owed.length === 1 ? 'order has' : 'orders have'} not paid yet: {formatUsd(owed.reduce((n, o) => n + o.totalCents, 0))} or {formatKhr(owed.reduce((n, o) => n + o.totalKhr, 0))}.
        </p>
      )}
      <div className="card table-card">
        <table className="table">
          <thead>
            <tr>
              <th>Order</th><th>Time</th><th>Table</th><th>Customer</th><th>Items</th><th className="right">Total</th><th>Status</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((o) => (
              <tr key={o.id} className="clickable" onClick={() => setOpenId(o.id)}>
                <td><button type="button" className="title-s">#{o.number}</button></td>
                <td>{timeText(o.createdAt)}</td>
                <td>Table {o.tableLabel}</td>
                <td><span className="title-s">{o.customerName}</span><br /><span className="caption muted">{o.phone}</span></td>
                <td>
                  {o.items.map((i) => `${i.quantity} × ${i.nameEn}${i.sugar === null ? '' : ` (${i.sugar}% sugar)`}${i.includes.length ? ` (${includesIn('en', i.includes, i.quantity)})` : ''}`).join(', ')}
                  {o.note && <><br /><span className="caption muted">Note: {o.note}</span></>}
                </td>
                <td className="right"><span className="title-s">{formatUsd(o.totalCents)}</span><br /><span className="caption muted">{formatKhr(o.totalKhr)}</span></td>
                <td>
                  <StatusBadge status={o.status} label={LABELS[o.status]} />
                  {unpaid(o) && <><br /><span className="caption unpaid">Not paid</span></>}
                  {o.paid && o.status !== 'COMPLETED' && <><br /><span className="caption muted">Paid</span></>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {data && !shown.length && <p className="empty">{orders.length ? 'No orders with this status.' : 'No orders on this day.'}</p>}
      </div>
      {open && <OrderPanel key={open.id} order={open} onClose={() => setOpenId(null)} refresh={refresh} />}
    </>
  );
}

const MOVES: Partial<Record<OrderStatus, string>> = {
  APPROVED: 'Approve', COOKING: 'Start cooking', READY: 'Mark as ready', COMPLETED: 'Paid and done', CANCELLED: 'Cancel order',
};
const EVENTS: Record<OrderStatus, { text: string; Icon: typeof CheckIcon }> = {
  PENDING: { text: 'Sent', Icon: PaperPlaneTiltIcon },
  APPROVED: { text: 'Approved', Icon: CheckIcon },
  COOKING: { text: 'Cooking started', Icon: CookingPotIcon },
  READY: { text: 'Marked as ready', Icon: BellRingingIcon },
  COMPLETED: { text: 'Paid and closed', Icon: CheckCircleIcon },
  CANCELLED: { text: 'Cancelled', Icon: XCircleIcon },
  EXPIRED: { text: 'Expired without an answer', Icon: HourglassMediumIcon },
};

function eventText({ status, actor, actorName }: { status: OrderStatus | 'PAID'; actor: AdminOrder['events'][number]['actor']; actorName: string | null }) {
  const text = status === 'PAID' ? 'Marked paid' : EVENTS[status].text;
  if (actor === 'CUSTOMER') return `${text} by the customer`;
  if (actor === 'STAFF') return `${text} by ${actorName ?? 'staff'} in Telegram`;
  return actor === 'ADMIN' ? `${text} in the dashboard` : text;
}

function OrderPanel({ order, onClose, refresh }: { order: AdminOrder; onClose: () => void; refresh: () => Promise<void> }) {
  const { busy, error, run } = useAction();
  const [confirming, setConfirming] = useState(false);
  const next = nextStatuses(order.status, 'ADMIN');
  const markPaid = async () => {
    await run(() => post(`/admin/orders/${order.id}/paid`));
    await refresh();
  };
  // Paying when the order is closed is part of closing it, so it only shows up apart when it came first.
  const paidEarly = order.paid && !order.events.some((e) => e.status === 'COMPLETED' && e.at === order.paid!.at);
  const history = [
    ...order.events,
    ...(paidEarly ? [{ status: 'PAID' as const, ...order.paid! }] : []),
  ].sort((a, b) => a.at.localeCompare(b.at));
  const move = async (to: OrderStatus) => {
    await run(() => post(`/admin/orders/${order.id}/move`, { from: order.status, to }));
    setConfirming(false);
    await refresh();
  };

  return (
    <Dialog
      side title={`Order #${order.number}`} onClose={onClose}
      badge={<StatusBadge status={order.status} label={LABELS[order.status]} />}
    >
      {!order.inTelegram && next.length > 0 && (
        <p className="notice wait"><WarningIcon size={20} aria-hidden /> Staff can’t see this order in Telegram. Handle it here.</p>
      )}
      <div className="customer-box body-m">
        <span className="title-m">Table {order.tableLabel}</span>
        <span>{order.customerName}{order.telegramName && ` (Telegram: ${order.telegramName})`}</span>
        <a href={`tel:${order.phone.replaceAll(' ', '')}`} className="accent">{order.phone}</a>
        <span className="muted">{formatDistance(order.distanceM)} from the cafe</span>
      </div>
      {order.note && (
        <p className="notice wait body-m" style={{ whiteSpace: 'pre-wrap' }}><span><b>Note:</b> {order.note}</span></p>
      )}
      <div className="summary body-m">
        {order.items.map((item, i) => (
          <div key={i} style={{ flexWrap: 'wrap' }}>
            <span className="grow">
              {item.quantity} × {item.nameEn}{item.sugar !== null && <span className="muted"> · {item.sugar}% sugar</span>}
              {item.includes.length > 0 && <><br /><span className="caption muted">{includesIn('en', item.includes, item.quantity)}</span></>}
            </span>
            <span>{formatUsd(item.lineCents)}</span>
            {item.discount && item.discountCents > 0 && (
              <span className="accent" style={{ flexBasis: '100%', display: 'flex', justifyContent: 'space-between' }}>
                <span>{discountText(item.discount)}</span><span>{formatUsd(-item.discountCents)}</span>
              </span>
            )}
          </div>
        ))}
        <hr className="divider" style={{ margin: '8px 0', display: 'block' }} />
        <div className="title-m"><span>Cash to collect</span><span>{formatUsd(order.totalCents)}</span></div>
        <div className="muted"><span /><span>{formatKhr(order.totalKhr)}</span></div>
        {unpaid(order) && <div className="title-s unpaid"><span>Not paid yet</span></div>}
        {order.paid && <div className="title-s accent"><span>Paid at {timeText(order.paid.at)}</span></div>}
        {order.paid && order.status === 'CANCELLED' && <div className="title-s unpaid"><span>Cancelled after paying: give the money back</span></div>}
      </div>
      <Problem error={error} />
      {(next.length > 0 || unpaid(order)) && (
        <div className="actions">
          {confirming ? (
            <>
              <span className="title-s grow">Cancel this order?</span>
              <button type="button" className="btn small outline" onClick={() => setConfirming(false)}>Keep it</button>
              <button type="button" className="btn small dangerous" disabled={busy} onClick={() => move('CANCELLED')}>Yes, cancel</button>
            </>
          ) : (
            <>
              {next.toReversed().map((to) => (
                <button
                  type="button" key={to} className={`btn small ${to === 'CANCELLED' ? 'outline' : ''}`} disabled={busy}
                  onClick={() => (to === 'CANCELLED' ? setConfirming(true) : move(to))}
                >
                  {to === 'COMPLETED' && order.paid ? 'Done' : MOVES[to]}
                </button>
              ))}
              {unpaid(order) && (
                <button type="button" className="btn small outline" disabled={busy} onClick={markPaid}>
                  <CurrencyCircleDollarIcon size={18} aria-hidden /> Mark paid
                </button>
              )}
            </>
          )}
        </div>
      )}
      <section className="stack" style={{ gap: 12 }}>
        <h3 className="title-m">History</h3>
        {history.map((event, i) => {
          const Icon = event.status === 'PAID' ? CurrencyCircleDollarIcon : EVENTS[event.status].Icon;
          return (
            <div className="event body-m" key={i}>
              <span className="marker"><Icon size={18} aria-hidden /></span>
              <span className="grow">{eventText(event)}</span>
              <span className="muted">{timeText(event.at)}</span>
            </div>
          );
        })}
      </section>
    </Dialog>
  );
}
