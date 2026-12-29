import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Shell } from '@/components/admin/shell';

export const metadata: Metadata = { title: 'Cafe admin' };

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <Shell>{children}</Shell>;
}
