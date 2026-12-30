import { isFinal, type OrderView } from '@cafe/shared';
import { CaretRightIcon } from '@phosphor-icons/react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { get } from '@/lib/api';
import { readOrders } from '@/lib/device';
import { useLocale } from '@/lib/use-locale';
import { StatusBadge } from '../ui';

/** A way back to an order that is still open, for somebody who scanned the table again. */
export function OpenOrderLink({ tableCode }: { tableCode: string }) {
  const { t } = useLocale();
  const [open, setOpen] = useState<{ token: string; order: OrderView } | null>(null);

  useEffect(() => {
    let live = true;
    void (async () => {
      for (const { token } of readOrders().filter((o) => o.tableCode === tableCode)) {
        const order = await get<OrderView>(`/orders/${token}`).catch(() => null);
        if (!live) return;
        if (order && !isFinal(order.status)) return setOpen({ token, order });
      }
    })();
    return () => void (live = false);
  }, [tableCode]);

  if (!open) return null;
  return (
    <Link className="order-link" href={`/o/${open.token}`}>
      <span className="grow">
        <span className="title-s">{t.viewOrder}</span>
        <br />
        <span className="caption muted">{t.order(open.order.number)}</span>
      </span>
      <StatusBadge status={open.order.status} label={t.status[open.order.status]} />
      <CaretRightIcon size={20} aria-hidden />
    </Link>
  );
}
