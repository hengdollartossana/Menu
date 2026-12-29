'use client';

import { Message } from '@/components/customer/table-context';
import { useLocale } from '@/lib/use-locale';

export default function Home() {
  const { t } = useLocale();
  return <Message title={t.scanTitle} body={t.scanBody} />;
}
