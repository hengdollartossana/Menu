'use client';

import { formatUsd, lineKey } from '@cafe/shared';
import Link from 'next/link';
import { DiscountRows, Header, Stepper, TotalRow } from '@/components/customer/parts';
import { MAX_QUANTITY, useTable } from '@/components/customer/table-context';
import { useQuote } from '@/components/customer/use-quote';
import { Photo } from '@/components/ui';
import { errorText, includesIn, nameIn, useLocale } from '@/lib/use-locale';

export default function CartPage() {
  const { t, locale } = useLocale();
  const { code, menu, lines, setQuantity } = useTable();
  const { quote, current, error, removed } = useQuote();

  return (
    <main className="phone">
      <Header title={t.cartTitle} back={`/t/${code}`} />
      <div className="grow" style={{ padding: '4px 16px 16px' }}>
        {removed && <p className="notice wait" role="status">{t.removedSoldOut}</p>}
        {Boolean(error) && <p className="notice bad" role="alert">{errorText(t, error)}</p>}
        {lines.map((line) => {
          const priced = quote?.lines.find((l) => lineKey(l) === lineKey(line));
          const item = priced ?? menu.products.find((p) => p.id === line.productId);
          if (!item) return null;
          const name = nameIn(locale, item);
          return (
            <div className="cart-line" key={lineKey(line)}>
              <Photo src={item.imageUrl} />
              <div className="grow stack" style={{ gap: 4 }}>
                <span className="title-m">{name}</span>
                {line.sugar !== null && <span className="body-m muted">{t.sugarLevel(line.sugar)}</span>}
                {item.includes.length > 0 && <span className="set-includes">{includesIn(locale, item.includes)}</span>}
                {priced && <span className="body-m muted">{t.each(formatUsd(priced.unitPriceCents))}</span>}
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <Stepper
                    value={line.quantity} min={0} max={MAX_QUANTITY} label={`${t.quantity}, ${name}`}
                    onChange={(n) => setQuantity(line, n)}
                  />
                  {priced && <span className="title-m">{formatUsd(priced.unitPriceCents * line.quantity)}</span>}
                </div>
              </div>
            </div>
          );
        })}
        {!lines.length && (
          <div className="empty stack" style={{ gap: 16, alignItems: 'center' }}>
            {t.cartEmpty}
            <Link className="btn secondary" href={`/t/${code}`} replace>{t.backToMenu}</Link>
          </div>
        )}
      </div>
      {lines.length > 0 && quote && (
        <div className="bottom-bar" aria-busy={!current}>
          <TotalRow quote={quote}>
            <div className="body-m">
              <span>{t.subtotal}</span>
              <span>{formatUsd(quote.subtotalCents)}</span>
            </div>
            <DiscountRows lines={quote.lines} />
          </TotalRow>
          {menu.acceptingOrders ? (
            <Link className="btn block" href={`/t/${code}/checkout`}>{t.goToCheckout}</Link>
          ) : (
            <p className="notice wait">{t.closed}</p>
          )}
        </div>
      )}
    </main>
  );
}
