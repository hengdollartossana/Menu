import { formatKhr, formatUsd, type PriceTag, type Quote, type QuoteLine } from '@cafe/shared';
import { CaretLeftIcon, MinusIcon, PlusIcon, TrashIcon } from '@phosphor-icons/react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { nameIn, useLocale } from '@/lib/use-locale';

export function Header({ title, back }: { title: string; back: string | null }) {
  const { t } = useLocale();
  return (
    <header className="app-header">
      {back ? (
        <Link className="icon-btn" href={back} replace aria-label={t.back}><CaretLeftIcon size={24} /></Link>
      ) : (
        <span className="icon-btn" />
      )}
      <h1 className="title-l">{title}</h1>
    </header>
  );
}

export function Prices({ item, large }: { item: PriceTag; large?: boolean }) {
  return (
    <span className="prices">
      <span className={`accent ${large ? 'heading-s' : 'title-s'}`}>{formatUsd(item.priceCents)}</span>
      <span className={`muted ${large ? 'body-m' : 'caption'}`}>{formatKhr(item.priceKhr)}</span>
      {item.discount && <s className={`muted ${large ? 'body-m' : 'caption'}`}>{formatUsd(item.discount.originalCents)}</s>}
    </span>
  );
}

export function Stepper({ value, min, max, label, onChange }: {
  value: number; min: number; max: number; label: string; onChange: (value: number) => void;
}) {
  const { t } = useLocale();
  const removes = min === 0 && value === 1;
  return (
    <span className="stepper" role="group" aria-label={label}>
      <button type="button" disabled={value <= min} aria-label={removes ? t.removeFromCart : t.less} onClick={() => onChange(value - 1)}>
        {removes ? <TrashIcon size={18} /> : <MinusIcon size={18} />}
      </button>
      <output aria-live="polite">{value}</output>
      <button type="button" disabled={value >= max} aria-label={t.more} onClick={() => onChange(value + 1)}>
        <PlusIcon size={18} />
      </button>
    </span>
  );
}

/** One row for each discounted product. */
export function DiscountRows({ lines }: { lines: Omit<QuoteLine, 'imageUrl'>[] }) {
  const { t, locale } = useLocale();
  return lines.map(
    (line, i) =>
      line.discount && line.discountCents > 0 && (
        <div className="accent title-s" key={i}>
          <span>{t.offItem(line.discount, nameIn(locale, line))}</span>
          <span>{formatUsd(-line.discountCents)}</span>
        </div>
      ),
  );
}

export function TotalRow({ quote, children }: { quote: Pick<Quote, 'totalCents' | 'totalKhr'>; children?: ReactNode }) {
  const { t } = useLocale();
  return (
    <div className="summary">
      {children}
      <div className="title-l">
        <span>{t.total}</span>
        <span>{formatUsd(quote.totalCents)}</span>
      </div>
      <div className="body-m muted">
        <span />
        <span>{formatKhr(quote.totalKhr)}</span>
      </div>
    </div>
  );
}
