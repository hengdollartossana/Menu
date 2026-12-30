'use client';

import { formatKhr, formatUsd, isFinal, type OrderStatus, type OrderView } from '@cafe/shared';
import {
  ArrowCounterClockwiseIcon, BellRingingIcon, CheckIcon, CookingPotIcon, PaperPlaneTiltIcon, PhoneIcon,
} from '@phosphor-icons/react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { LanguageButton } from '@/components/customer/language-button';
import { DiscountRows } from '@/components/customer/parts';
import { Message } from '@/components/customer/table-context';
import { StatusBadge } from '@/components/ui';
import { ApiFailure, get } from '@/lib/api';
import { readOrders, writeCart } from '@/lib/device';
import { errorText, includesIn, nameIn, useLocale } from '@/lib/use-locale';
import { usePoll } from '@/lib/use-poll';

const STEPS: OrderStatus[] = ['PENDING', 'APPROVED', 'COOKING', 'READY', 'COMPLETED'];
const clock = (iso: string | null) =>
  iso ? new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '';

export default function OrderPage() {
  const { t, locale } = useLocale();
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const [done, setDone] = useState(false);
  const { data: order, error } = usePoll(
    useCallback(() => get<OrderView>(`/orders/${encodeURIComponent(token)}`), [token]),
    done ? 0 : 5,
  );
  const [tableCode, setTableCode] = useState<string | null>(null);

  useEffect(() => setTableCode(readOrders().find((o) => o.token === token)?.tableCode ?? null), [token]);
  useEffect(() => setDone(order !== null && isFinal(order.status)), [order]);

  if (!order) {
    if (!error) return <main className="phone page" aria-busy />;
    const gone = error instanceof ApiFailure && error.code === 'NOT_FOUND';
    return <Message title={gone ? t.notFoundTitle : errorText(t, error)} body={gone ? t.notFoundBody : ''} />;
  }

  const { status } = order;
  const money = `${formatUsd(order.totalCents)} ${t.or} ${formatKhr(order.totalKhr)}`;
  const body = {
    PENDING: t.pendingBody(order.expireMinutes),
    APPROVED: t.approvedBody,
    COOKING: t.cookingBody(clock(order.approvedAt)),
    READY: t.readyBody(money),
    COMPLETED: t.completedBody,
    CANCELLED: t.cancelledBody,
    EXPIRED: t.expiredBody(order.expireMinutes),
  }[status];

  const again = () => {
    writeCart(tableCode!, order.items.flatMap(({ productId, quantity, sugar }) => (productId ? [{ productId, quantity, sugar }] : [])));
    router.push(`/t/${tableCode}/checkout`);
  };

  return (
    <main className="phone page">
      <div className="top-line">
        <span className="title-s">{t.table(order.tableLabel)}</span>
        <LanguageButton />
      </div>
      <div className="grow stack" style={{ gap: 20, padding: 16 }}>
        <div className="stack" style={{ gap: 8, alignItems: 'flex-start' }} aria-live="polite">
          <StatusBadge status={status} label={t.status[status]} />
          <h1 className="heading-m">{t.headline[status]}</h1>
          <p className="muted">{body}</p>
        </div>
        {Boolean(error) && <p className="notice bad" role="alert">{errorText(t, error)}</p>}
        {status !== 'CANCELLED' && status !== 'EXPIRED' && status !== 'COMPLETED' && <Progress order={order} />}
        <section className="card receipt body-m">
          <div className="title-m">
            <h2 className="title-m">{t.order(order.number)}</h2>
            <span className="muted body-m">{t.table(order.tableLabel)}</span>
          </div>
          {order.items.map((item, i) => (
            <div key={i}>
              <span>
                {item.quantity} × {nameIn(locale, item)}{item.sugar !== null && ` (${t.sugarLevel(item.sugar)})`}
                {item.includes.length > 0 && <><br /><span className="muted">{includesIn(locale, item.includes, item.quantity)}</span></>}
              </span>
              <span>{formatUsd(item.lineCents)}</span>
            </div>
          ))}
          <DiscountRows lines={order.items} />
          <hr className="divider" />
          <div className="title-m">
            <span>{status === 'CANCELLED' || status === 'EXPIRED' ? t.total : t.payInCash}</span>
            <span>{money}</span>
          </div>
        </section>
        {order.cafePhone && status !== 'COMPLETED' && (
          <a className="btn outline block" href={`tel:${order.cafePhone.replace(/[^\d+]/g, '')}`}>
            <PhoneIcon size={20} aria-hidden /> {t.callCafe}
          </a>
        )}
      </div>
      {tableCode && (
        <div className="bottom-bar">
          {status === 'EXPIRED' ? (
            <button type="button" className="btn block" onClick={again}>
              <ArrowCounterClockwiseIcon size={20} aria-hidden /> {t.sendAgain}
            </button>
          ) : (
            <Link className={`btn block ${done ? '' : 'secondary'}`} href={`/t/${tableCode}`}>
              {done ? t.backToMenu : t.orderMore}
            </Link>
          )}
        </div>
      )}
    </main>
  );
}

function Progress({ order }: { order: OrderView }) {
  const { t } = useLocale();
  const at = STEPS.indexOf(order.status);
  const rows = [
    { step: 'PENDING', Icon: PaperPlaneTiltIcon, title: t.sent, note: at === 0 ? <TimeLeft order={order} /> : clock(order.createdAt) },
    { step: 'APPROVED', Icon: CheckIcon, title: t.status.APPROVED, note: order.approvedAt && t.approvedAt(clock(order.approvedAt)) },
    { step: 'COOKING', Icon: CookingPotIcon, title: t.status.COOKING, note: order.cookingAt && t.startedAt(clock(order.cookingAt)) },
    { step: 'READY', Icon: BellRingingIcon, title: t.status.READY, note: order.readyAt && t.readyAt(clock(order.readyAt)) },
  ] as const;
  return (
    <ol className="card steps">
      {rows.map(({ step, Icon, title, note }) => {
        const n = STEPS.indexOf(step);
        const state = n < at ? 'done' : n === at ? 'current' : 'waiting';
        return (
          <li className={`step ${state}`} key={step} aria-current={state === 'current' ? 'step' : undefined}>
            <span className="marker">{state === 'done' ? <CheckIcon size={20} aria-hidden /> : <Icon size={20} aria-hidden />}</span>
            <span className="stack">
              <span className="title-m">{title}</span>
              {note && <span className="caption muted">{note}</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function TimeLeft({ order }: { order: OrderView }) {
  const { t } = useLocale();
  const minutes = () => Math.ceil((Date.parse(order.expiresAt) - Date.now()) / 60_000);
  const [left, setLeft] = useState(minutes);
  useEffect(() => {
    const timer = setInterval(() => setLeft(minutes()), 5000);
    return () => clearInterval(timer);
  });
  // The phone's clock can be wrong, so keep the number believable.
  return t.minutesLeft(Math.min(order.expireMinutes, Math.max(1, left)));
}
