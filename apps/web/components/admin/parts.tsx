import type { DiscountType } from '@cafe/shared';
import { formatUsd } from '@cafe/shared';
import { type ReactNode, useCallback, useState } from 'react';
import { get, messageOf } from '@/lib/api';
import { usePoll } from '@/lib/use-poll';

export function PageHeader({ title, subtitle, children }: { title: string; subtitle: string; children?: ReactNode }) {
  return (
    <header className="page-header">
      <div className="grow">
        <h1 className="heading-l">{title}</h1>
        <p className="muted body-m">{subtitle}</p>
      </div>
      {children}
    </header>
  );
}

export function Problem({ error }: { error: unknown }) {
  return error ? <p className="notice bad" role="alert">{messageOf(error)}</p> : null;
}

export function useData<T>(path: string, seconds = 0) {
  return usePoll(useCallback(() => get<T>(path), [path]), seconds);
}

/** Runs one change at a time and keeps its error. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      return true;
    } catch (e) {
      setError(e);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
}

export const discountText = (d: { type: DiscountType; value: number }) =>
  `${d.type === 'PERCENT' ? `${d.value}%` : formatUsd(d.value)} off`;

export const timeText = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

/** "29 Dec" from "2026-12-29" */
export const dayText = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
