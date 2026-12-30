import Link from 'next/link';
import { useLocale } from '@/lib/use-locale';

/** Part of "Find my order". See apps/api/src/customer/find-order.controller.ts for how to remove it. */
export function FindOrderLink({ tableCode }: { tableCode: string }) {
  const { t } = useLocale();
  return (
    <Link className="btn ghost small" href={`/t/${tableCode}/find`}>
      {t.findLink}
    </Link>
  );
}
