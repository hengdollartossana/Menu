import { formatUsd, lineKey, type MenuProduct } from '@cafe/shared';
import { CaretLeftIcon } from '@phosphor-icons/react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { includesIn, nameIn, useLocale } from '@/lib/use-locale';
import { Photo } from '../ui';
import { Prices, Stepper } from './parts';
import { MAX_QUANTITY, useTable } from './table-context';

/** Lies over the menu, so the menu keeps its scroll position. */
export function ProductView({ product }: { product: MenuProduct }) {
  const { t, locale } = useLocale();
  const { code, menu, lines, setQuantity } = useTable();
  const router = useRouter();
  const levels = product.sugarLevels;
  // Starts at the usual amount: 100% when offered, else the most sugar on offer.
  const [sugar, setSugar] = useState<number | null>(levels.length ? (levels.includes(100) ? 100 : levels.at(-1)!) : null);
  const line = { productId: product.id, sugar };
  const inCart = lines.find((l) => lineKey(l) === lineKey(line))?.quantity ?? 0;
  const room = MAX_QUANTITY - inCart;
  const [quantity, setCount] = useState(1);
  const description = (locale === 'km' && product.descriptionKm) || product.descriptionEn;

  return (
    <div className="product-sheet">
      <main className="phone">
        <div className="hero">
          <Photo src={product.imageUrl} />
          <Link className="icon-btn" href={`/t/${code}`} replace scroll={false} aria-label={t.back}>
            <CaretLeftIcon size={24} />
          </Link>
        </div>
        <div className="stack grow" style={{ gap: 12, padding: 16 }}>
          <div className="row">
            <h1 className="heading-m grow">{nameIn(locale, product)}</h1>
            {product.discount && <span className="discount-tag">{t.off(product.discount)}</span>}
          </div>
          <Prices item={product} large />
          {description && <p className="muted">{description}</p>}
          {product.includes.length > 0 && (
            <div className="stack" style={{ gap: 8, marginTop: 8 }}>
              <p className="title-l">{t.inTheSet}</p>
              <ul className="set-list">
                {product.includes.map((item, i) => (
                  <li key={i}>
                    <Photo src={item.imageUrl} />
                    <span className="grow">{nameIn(locale, item)}</span>
                    <span className="set-qty">× {item.quantity}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {levels.length > 0 && (
            <div className="stack" style={{ gap: 8, marginTop: 8 }} role="group" aria-label={t.sugar}>
              <p className="title-m">{t.sugar}</p>
              <div className="chips">
                {levels.map((level) => (
                  <button
                    type="button" className="chip" key={level} aria-pressed={sugar === level} onClick={() => setSugar(level)}
                  >
                    {level}%
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
        <div className="bottom-bar">
          {menu.acceptingOrders ? (
            <>
              <div className="row">
                <span className="title-m grow">{t.quantity}</span>
                <Stepper value={quantity} min={1} max={Math.max(1, room)} label={t.quantity} onChange={setCount} />
              </div>
              <button
                type="button" className="btn block" disabled={room < 1}
                onClick={() => {
                  setQuantity(line, inCart + quantity);
                  router.replace(`/t/${code}`, { scroll: false });
                }}
              >
                {t.add(quantity, formatUsd(product.priceCents * quantity))}
              </button>
            </>
          ) : (
            <p className="notice wait">{t.closed}</p>
          )}
        </div>
      </main>
    </div>
  );
}
