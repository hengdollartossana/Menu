import { lineKey, type Quote } from '@cafe/shared';
import { useCallback, useEffect, useState } from 'react';
import { post } from '@/lib/api';
import { usePoll } from '@/lib/use-poll';
import { useTable } from './table-context';

/** The server's prices for the cart. Takes sold-out products out of the cart. */
export function useQuote() {
  const { lines, setLines } = useTable();
  const [removed, setRemoved] = useState(false);
  const load = useCallback(async () => (lines.length ? post<Quote>('/quote', { lines }) : null), [lines]);
  const { data: quote, error, refresh } = usePoll<Quote | null>(load, 0);

  useEffect(() => {
    if (!quote?.unavailableIds.length) return;
    const gone = new Set(quote.unavailableIds);
    if (!lines.some((l) => gone.has(l.productId))) return;
    setRemoved(true);
    setLines(lines.filter((l) => !gone.has(l.productId)));
  }, [quote, lines, setLines]);

  /** False while the shown prices belong to an older cart. */
  const current =
    quote !== null && !quote.unavailableIds.length && quote.lines.length === lines.length &&
    lines.every((l) => quote.lines.some((q) => lineKey(q) === lineKey(l) && q.quantity === l.quantity));
  return { quote, current, error, refresh, removed };
}
