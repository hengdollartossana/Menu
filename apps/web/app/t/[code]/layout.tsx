import type { ReactNode } from 'react';
import { Splash } from '@/components/customer/splash';
import { TableProvider } from '@/components/customer/table-context';

export default async function TableLayout({ children, params }: { children: ReactNode; params: Promise<{ code: string }> }) {
  const { code } = await params;
  return (
    <>
      <Splash />
      <TableProvider code={code}>{children}</TableProvider>
    </>
  );
}
