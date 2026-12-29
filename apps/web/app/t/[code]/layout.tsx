import type { ReactNode } from 'react';
import { TableProvider } from '@/components/customer/table-context';

export default async function TableLayout({ children, params }: { children: ReactNode; params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <TableProvider code={code}>{children}</TableProvider>;
}
