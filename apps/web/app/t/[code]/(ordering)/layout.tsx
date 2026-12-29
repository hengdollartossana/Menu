'use client';

import type { ReactNode } from 'react';
import { ZoneGate } from '@/components/customer/zone-gate';

/** The pages that need the location check. "Find my order" lives outside this group. */
export default function OrderingLayout({ children }: { children: ReactNode }) {
  return <ZoneGate>{children}</ZoneGate>;
}
