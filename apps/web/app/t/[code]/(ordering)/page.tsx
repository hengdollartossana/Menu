'use client';

import { formatUsd, type MenuProduct } from '@cafe/shared';
import { CaretRightIcon, MagnifyingGlassIcon } from '@phosphor-icons/react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useRef, useState } from 'react';
import { FindOrderLink } from '@/components/customer/find-order-link';
import { LanguageButton } from '@/components/customer/language-button';
import { OpenOrderLink } from '@/components/customer/open-order-link';
import { Prices } from '@/components/customer/parts';
import { ProductView } from '@/components/customer/product-view';
import { useTable } from '@/components/customer/table-context';
import { Photo } from '@/components/ui';
import { nameIn, useLocale } from '@/lib/use-locale';

export default function MenuPage() {
  const { t, locale } = useLocale();
  const { code, menu, lines } = useTable();
  const [chosenTab, setTab] = useState<'categories' | 'discounts'>('categories');
  // No discounts today, no Discounts tab. Also leaves the tab if the last discount ends while it's open.
  const hasDiscounts = menu.products.some((p) => p.discount);
  const tab = hasDiscounts ? chosenTab : 'categories';
  const [categoryId, setCategoryId] = useState(menu.categories[0]?.id);
  const [search, setSearch] = useState('');
  const list = useRef<HTMLDivElement>(null);

  const openId = useSearchParams().get('item');
  const open = menu.products.find((p) => p.id === openId && p.available);

  const words = search.trim().toLowerCase();
  const category = menu.categories.find((c) => c.id === categoryId) ?? menu.categories[0];
  const shown = words
    ? menu.products.filter((p) => p.nameEn.toLowerCase().includes(words) || p.nameKm.includes(words))
    : tab === 'discounts'
      ? menu.products.filter((p) => p.discount)
      : menu.products.filter((p) => p.categoryId === category?.id);

  const inCart = lines.flatMap((l) => {
    const product = menu.products.find((p) => p.id === l.productId && p.available);
    return product ? [{ quantity: l.quantity, cents: product.priceCents * l.quantity }] : [];
  });
  const count = inCart.reduce((n, l) => n + l.quantity, 0);

  return (
    <>
      <main className="phone page fixed" inert={Boolean(open)}>
        <div className="top-line">
          <span className="title-s">{t.table(menu.table.label)}</span>
          <LanguageButton />
        </div>
        <OpenOrderLink tableCode={code} />
        {!menu.acceptingOrders && <p className="notice wait" style={{ margin: '4px 16px 8px' }}>{t.closed}</p>}
        <div className="search">
          <input
            className="input" type="search" placeholder={t.search} aria-label={t.search} value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <MagnifyingGlassIcon size={24} aria-hidden />
        </div>
        {hasDiscounts && (
          <div className="tabs" role="tablist">
            {(['categories', 'discounts'] as const).map((name) => (
              <button
                type="button" role="tab" className="tab" key={name} aria-selected={tab === name}
                onClick={() => { setTab(name); setSearch(''); }}
              >
                {t[name]}
              </button>
            ))}
          </div>
        )}
        <div className="menu-body">
          {tab === 'categories' && !words && (
            <nav className="rail" aria-label={t.categories}>
              {menu.categories.map((c) => (
                <button
                  type="button" key={c.id} aria-pressed={c.id === category?.id}
                  onClick={() => { setCategoryId(c.id); list.current?.scrollTo(0, 0); }}
                >
                  <Photo src={menu.products.find((p) => p.categoryId === c.id && p.imageUrl)?.imageUrl ?? null} />
                  {nameIn(locale, c)}
                </button>
              ))}
            </nav>
          )}
          <div className="product-list" ref={list}>
            {!words && (
              <h2 className="title-l">{tab === 'discounts' ? t.todaysDiscounts : category && nameIn(locale, category)}</h2>
            )}
            {shown.map((p) => <ProductRow key={p.id} product={p} />)}
            {!shown.length && <p className="empty">{tab === 'discounts' && !words ? t.noDiscounts : t.noResults}</p>}
            <div className="center" style={{ padding: 16 }}><FindOrderLink tableCode={code} /></div>
          </div>
        </div>
        {count > 0 && (
          <div className="bottom-bar">
            <Link className="cart-bar" href={`/t/${code}/cart`}>
              <span className="count">{count}</span>
              <span className="grow">{t.viewCart}</span>
              <span>{formatUsd(inCart.reduce((n, l) => n + l.cents, 0))}</span>
            </Link>
          </div>
        )}
      </main>
      {open && <ProductView key={open.id} product={open} />}
    </>
  );
}

function ProductRow({ product }: { product: MenuProduct }) {
  const { t, locale } = useLocale();
  const { code } = useTable();
  const content = (
    <>
      <Photo src={product.imageUrl} />
      <span className="text">
        <span className="title-m name">{nameIn(locale, product)}</span>
        {product.available ? (
          <>
            <Prices item={product} />
            {product.discount && <span><span className="discount-tag">{t.off(product.discount)}</span></span>}
          </>
        ) : (
          <span className="body-m muted">{t.soldOut}</span>
        )}
      </span>
      <CaretRightIcon size={20} aria-hidden />
    </>
  );
  if (!product.available) return <div className="product-row sold-out">{content}</div>;
  return <Link className="product-row" href={`/t/${code}?item=${product.id}`} scroll={false}>{content}</Link>;
}
