'use client';

import { formatUsd, type MenuProduct } from '@cafe/shared';
import { CaretRightIcon, CheckCircleIcon, MagnifyingGlassIcon, ShoppingCartIcon, XIcon } from '@phosphor-icons/react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { FindOrderLink } from '@/components/customer/find-order-link';
import { LanguageButton } from '@/components/customer/language-button';
import { OpenOrderLink } from '@/components/customer/open-order-link';
import { Prices } from '@/components/customer/parts';
import { ProductView } from '@/components/customer/product-view';
import { useTable } from '@/components/customer/table-context';
import { Photo } from '@/components/ui';
import { includesIn, nameIn, useLocale } from '@/lib/use-locale';

export default function MenuPage() {
  const { t, locale } = useLocale();
  const { code, menu, lines } = useTable();
  const [chosenTab, setTab] = useState<'categories' | 'sets'>('categories');
  // No sets on the menu, no Sets tab. Also leaves the tab if the last set goes while it's open.
  const hasSets = menu.categories.some((c) => c.isSet);
  const tab = hasSets ? chosenTab : 'categories';
  const [search, setSearch] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const rail = useRef<HTMLElement>(null);

  const openId = useSearchParams().get('item');
  const open = menu.products.find((p) => p.id === openId && p.available);

  const words = search.trim().toLowerCase();
  // Without a search, each tab is one long list: its categories (or set groups) with products, in order.
  const byCategory = !words;
  const sections = menu.categories
    .filter((category) => category.isSet === (tab === 'sets'))
    .map((category) => ({ category, products: menu.products.filter((p) => p.categoryId === category.id) }))
    .filter((s) => s.products.length > 0);
  const shown = words ? menu.products.filter((p) => p.nameEn.toLowerCase().includes(words) || p.nameKm.includes(words)) : [];
  const { activeId, sectionRef, onScroll, jumpTo } = useScrollSpy(
    list, rail, sections.map((s) => s.category.id), byCategory, tab,
  );

  const inCart = lines.flatMap((l) => {
    const product = menu.products.find((p) => p.id === l.productId && p.available);
    return product ? [{ quantity: l.quantity, cents: product.priceCents * l.quantity }] : [];
  });
  const count = inCart.reduce((n, l) => n + l.quantity, 0);
  const added = useAddedSignal(count);

  return (
    <>
      <main className="phone fixed" inert={Boolean(open)}>
        <div className="top-line menu-head">
          <span className="table-label">
            <img className="table-icon" src="/table.svg" alt="" />
            <span className="title-l">{t.table(menu.table.label)}</span>
          </span>
          <span className="head-actions">
            <LanguageButton />
            <Link className="head-cart" href={`/t/${code}/cart`} aria-label={`${t.viewCart}${count ? `, ${count}` : ''}`}>
              <ShoppingCartIcon key={added} className={added ? 'bump' : ''} size={24} weight="fill" aria-hidden />
              {count > 0 && <span key={`n${added}`} className={`count${added ? ' bump' : ''}`}>{count}</span>}
            </Link>
          </span>
        </div>
        <OpenOrderLink tableCode={code} />
        {!menu.acceptingOrders && <p className="notice wait" style={{ margin: '4px 16px 8px' }}>{t.closed}</p>}
        <div className="search">
          <MagnifyingGlassIcon size={20} aria-hidden />
          <input
            className="input" type="search" placeholder={t.search} aria-label={t.search} value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button type="button" className="search-clear" aria-label={t.clearSearch} onClick={() => setSearch('')}>
              <XIcon size={16} weight="bold" aria-hidden />
            </button>
          )}
        </div>
        {hasSets && (
          <div className="tabs" role="tablist">
            {(['categories', 'sets'] as const).map((name) => (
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
          {byCategory && (
            <nav className="rail" aria-label={t.categories} ref={rail}>
              {sections.map(({ category: c }) => (
                <button type="button" key={c.id} data-id={c.id} aria-pressed={c.id === activeId} onClick={() => jumpTo(c.id)}>
                  <Photo src={menu.products.find((p) => p.categoryId === c.id && p.imageUrl)?.imageUrl ?? null} />
                  {nameIn(locale, c)}
                </button>
              ))}
            </nav>
          )}
          <div className="product-list" ref={list} onScroll={onScroll}>
            {byCategory ? (
              sections.map(({ category: c, products }) => (
                <section key={c.id} ref={sectionRef(c.id)}>
                  <h2 className="title-l">{nameIn(locale, c)}</h2>
                  {products.map((p) => <ProductRow key={p.id} product={p} />)}
                </section>
              ))
            ) : (
              <>
                {shown.map((p) => <ProductRow key={p.id} product={p} />)}
                {!shown.length && <p className="empty">{t.noResults}</p>}
              </>
            )}
            <div className="center" style={{ padding: 16 }}><FindOrderLink tableCode={code} /></div>
          </div>
        </div>
        <div role="status" aria-live="polite">
          {added > 0 && (
            <span className="added-toast" key={added}>
              <CheckCircleIcon size={20} weight="fill" aria-hidden /> {t.addedToCart}
            </span>
          )}
        </div>
        {count > 0 && (
          <div className="bottom-bar">
            <Link className="cart-bar" href={`/t/${code}/cart`}>
              <span className="cart-icon">
                <ShoppingCartIcon size={26} weight="fill" aria-hidden />
                <span className="count">{count}</span>
              </span>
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
        {product.includes.length > 0 && <span className="set-includes">{includesIn(locale, product.includes)}</span>}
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

/**
 * Counts up each time the cart grows while the menu is open, so the cart icon can bounce and a short
 * "Added to cart" note can show. 0 while there's nothing to show.
 */
function useAddedSignal(count: number) {
  const last = useRef(count);
  const [signal, setSignal] = useState(0);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const grew = count > last.current;
    last.current = count;
    if (!grew) return;
    setSignal((n) => n + 1);
    setShown(true);
    const timer = setTimeout(() => setShown(false), 1800);
    return () => clearTimeout(timer);
  }, [count]);
  return shown ? signal : 0;
}

/** Scrolls `box` so `target` sits at its top (or, for the rail, just into view). */
function scrollWithin(box: HTMLElement, target: HTMLElement, mode: 'top' | 'nearest', smooth: boolean) {
  const offset = target.getBoundingClientRect().top - box.getBoundingClientRect().top;
  let top = box.scrollTop + offset;
  if (mode === 'nearest') {
    if (offset >= 0 && offset + target.offsetHeight <= box.clientHeight) return;
    if (offset > 0) top -= box.clientHeight - target.offsetHeight;
  }
  box.scrollTo({ top, behavior: smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto' });
}

/**
 * The category rail follows the list: the active category is the last one whose section has reached
 * the top. A tap on the rail scrolls the list to that section; the spy waits until that scroll ends.
 */
function useScrollSpy(
  list: RefObject<HTMLDivElement | null>, rail: RefObject<HTMLElement | null>, ids: string[], enabled: boolean,
  /** Which list is showing. Another one starts at its top. */
  view: string,
) {
  const [picked, setPicked] = useState<string | undefined>(ids[0]);
  const activeId = picked && ids.includes(picked) ? picked : ids[0];
  const sections = useRef(new Map<string, HTMLElement>());
  const jumping = useRef<ReturnType<typeof setTimeout> | null>(null);

  const sectionRef = (id: string) => (el: HTMLElement | null) => {
    if (el) sections.current.set(id, el);
    else sections.current.delete(id);
  };

  const onScroll = () => {
    const box = list.current;
    if (!box || !enabled) return;
    if (jumping.current) {
      // A tap started this scroll. Wait for it to settle before following along again.
      clearTimeout(jumping.current);
      jumping.current = setTimeout(() => (jumping.current = null), 150);
      return;
    }
    const top = box.getBoundingClientRect().top + 1;
    let current: string | undefined = ids[0];
    for (const id of ids) if ((sections.current.get(id)?.getBoundingClientRect().top ?? Infinity) <= top) current = id;
    // At the very bottom the last category may be too short to reach the top, so it wins there.
    if (box.scrollTop + box.clientHeight >= box.scrollHeight - 2) current = ids.at(-1);
    if (current !== activeId) setPicked(current);
  };

  const jumpTo = (id: string) => {
    const box = list.current;
    const section = sections.current.get(id);
    setPicked(id);
    if (!box || !section) return;
    if (jumping.current) clearTimeout(jumping.current);
    jumping.current = setTimeout(() => (jumping.current = null), 600);
    scrollWithin(box, section, 'top', true);
  };

  // Keep the active category visible in the rail as the list scrolls.
  useEffect(() => {
    const box = rail.current;
    const button = box?.querySelector<HTMLElement>(`[data-id="${activeId}"]`);
    if (box && button) scrollWithin(box, button, 'nearest', true);
  }, [activeId, rail]);

  // Search results and the other tab start at the top. Clearing a search returns to the category that was open.
  const shownView = useRef(view);
  useEffect(() => {
    const box = list.current;
    const section = activeId && sections.current.get(activeId);
    if (!enabled || shownView.current !== view) {
      box?.scrollTo(0, 0);
      setPicked(ids[0]);
    } else if (box && section) scrollWithin(box, section, 'top', false);
    shownView.current = view;
    // Only when the long list appears or changes, not on every scroll.
  }, [enabled, view]);

  return { activeId, sectionRef, onScroll, jumpTo };
}
