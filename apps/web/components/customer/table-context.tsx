'use client';

import { type CartLine, lineKey, type Menu } from '@cafe/shared';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { ApiFailure, get } from '@/lib/api';
import { readCart, readSpot, type Spot, writeCart, writeSpot } from '@/lib/device';
import { errorText, useLocale } from '@/lib/use-locale';
import { usePoll } from '@/lib/use-poll';

export const MAX_QUANTITY = 50;

export type LineId = Pick<CartLine, 'productId' | 'sugar'>;

interface TableState {
  code: string;
  menu: Menu;
  lines: CartLine[];
  /** Sets how many of this product with this sugar level are in the cart. 0 takes the line out. */
  setQuantity: (item: LineId, quantity: number) => void;
  setLines: (lines: CartLine[]) => void;
  /** True after a location check that passed. The server checks again when the order is placed. */
  inside: boolean;
  /** The spot that passed the check, or null to ask for the location again. */
  setSpot: (spot: Spot | null) => void;
}

const TableContext = createContext<TableState | null>(null);
export const useTable = () => useContext(TableContext)!;

/** Everything under /t/{code}: loads the menu and keeps the cart. */
export function TableProvider({ code, children }: { code: string; children: ReactNode }) {
  const { t } = useLocale();
  const { data: menu, error } = usePoll(useCallback(() => get<Menu>(`/menu/${encodeURIComponent(code)}`), [code]), 120);
  const [lines, setLinesState] = useState<CartLine[]>([]);
  const [inside, setInside] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setLinesState(readCart(code));
    setInside(readSpot() !== null);
    setReady(true);
  }, [code]);

  const setLines = useCallback(
    (next: CartLine[]) => {
      setLinesState(next);
      writeCart(code, next);
    },
    [code],
  );
  const setQuantity = useCallback(
    ({ productId, sugar }: LineId, quantity: number) => {
      const n = Math.min(quantity, MAX_QUANTITY);
      const key = lineKey({ productId, sugar });
      const exists = lines.some((l) => lineKey(l) === key);
      if (n < 1) setLines(lines.filter((l) => lineKey(l) !== key));
      else if (exists) setLines(lines.map((l) => (lineKey(l) === key ? { ...l, quantity: n } : l)));
      else setLines([...lines, { productId, sugar, quantity: n }]);
    },
    [lines, setLines],
  );
  const setSpot = useCallback((spot: Spot | null) => {
    writeSpot(spot);
    setInside(spot !== null);
  }, []);

  const value = useMemo(
    () => menu && { code, menu, lines, setQuantity, setLines, inside, setSpot },
    [code, menu, lines, setQuantity, setLines, inside, setSpot],
  );

  if (error && !menu) {
    const gone = error instanceof ApiFailure && error.code === 'TABLE_NOT_FOUND';
    return <Message title={gone ? t.notFoundTitle : errorText(t, error)} body={gone ? t.notFoundBody : ''} />;
  }
  if (!ready || !value) return <main className="phone page" aria-busy />;
  return <TableContext value={value}>{children}</TableContext>;
}

export function Message({ title, body }: { title: string; body: string }) {
  return (
    <main className="phone">
      <div className="gate">
        <div>
          <h1 className="heading-m">{title}</h1>
          <p className="muted">{body}</p>
        </div>
      </div>
    </main>
  );
}
