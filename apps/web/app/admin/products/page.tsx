'use client';

import { type AdminCategory, type AdminProduct, formatKhr, formatUsd } from '@cafe/shared';
import { FloppyDiskIcon, PencilSimpleIcon, PlusIcon, TrashIcon } from '@phosphor-icons/react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { discountText, PageHeader, Problem, useAction, useData } from '@/components/admin/parts';
import { Dialog, Photo, Toggle } from '@/components/ui';
import { api, post } from '@/lib/api';

export default function ProductsPage() {
  const router = useRouter();
  const { data: products, error, refresh } = useData<AdminProduct[]>('/admin/products');
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const action = useAction();

  return (
    <>
      <PageHeader title="Products" subtitle={products ? `${products.length} on the menu` : ' '}>
        <button type="button" className="btn small outline" onClick={() => setCategoriesOpen(true)}>Categories</button>
        <Link className="btn small" href="/admin/products/new"><PlusIcon size={18} aria-hidden /> Add product</Link>
      </PageHeader>
      <Problem error={error ?? action.error} />
      <div className="card table-card">
        <table className="table">
          <thead>
            <tr><th>Product</th><th>Category</th><th>Price</th><th>Sugar</th><th>Discount</th><th>Available</th><th><span className="sr-only">Edit</span></th></tr>
          </thead>
          <tbody>
            {products?.map((p) => (
              <tr key={p.id} className="clickable" onClick={() => router.push(`/admin/products/${p.id}`)}>
                <td><div className="row"><Photo src={p.imageUrl} /><span className="title-s">{p.nameEn}<br /><span className="caption muted">{p.nameKm}</span></span></div></td>
                <td>
                  {p.categoryName}
                  {p.isSet && <><br /><span className="caption muted">{p.includes.map((i) => `${i.quantity} × ${i.nameEn}`).join(', ')}</span></>}
                </td>
                <td><span className="title-s">{formatUsd(p.priceCents)}</span><br /><span className="caption muted">{formatKhr(p.priceKhr)}</span></td>
                <td>{p.isSet ? <span className="muted">—</span> : p.sugarLevels.length ? <span className="body-m">{p.sugarLevels.map((l) => `${l}%`).join(' · ')}</span> : <span className="muted">No choice</span>}</td>
                <td>{p.discount ? <span className="discount-tag">{discountText(p.discount)}</span> : <span className="muted">None</span>}</td>
                <td onClick={(e) => e.stopPropagation()}>
                  <Toggle
                    on={p.available} label={`${p.nameEn} available`} disabled={action.busy}
                    onChange={(available) => action.run(() => api('PATCH', `/admin/products/${p.id}`, { available }).then(refresh))}
                  />
                </td>
                <td><Link className="icon-btn" href={`/admin/products/${p.id}`} aria-label={`Edit ${p.nameEn}`}><PencilSimpleIcon size={20} /></Link></td>
              </tr>
            ))}
          </tbody>
        </table>
        {products?.length === 0 && <p className="empty">Add a category first, then your first product.</p>}
      </div>
      {categoriesOpen && <CategoriesDialog onClose={() => { setCategoriesOpen(false); void refresh(); }} />}
    </>
  );
}

function CategoriesDialog({ onClose }: { onClose: () => void }) {
  const { data: categories, error, refresh } = useData<AdminCategory[]>('/admin/categories');
  const last = Math.max(0, ...(categories ?? []).map((c) => c.position));
  return (
    <Dialog title="Categories" onClose={onClose}>
      <p className="body-m muted">
        The customer menu shows them by order number. Empty categories stay hidden. Turn on <b>Sets</b> for a group of
        sets, such as Solo set, Couple set or Family set: those show on the menu’s Sets tab.
      </p>
      <Problem error={error} />
      {categories?.map((c) => <CategoryRow key={c.id} category={c} refresh={refresh} />)}
      {categories && <CategoryRow key={`new-${categories.length}`} nextPosition={last + 1} refresh={refresh} />}
    </Dialog>
  );
}

function CategoryRow({ category, nextPosition = 0, refresh }: {
  category?: AdminCategory; nextPosition?: number; refresh: () => Promise<void>;
}) {
  const [nameEn, setNameEn] = useState(category?.nameEn ?? '');
  const [nameKm, setNameKm] = useState(category?.nameKm ?? '');
  const [position, setPosition] = useState(String(category?.position ?? nextPosition));
  const [isSet, setIsSet] = useState(category?.isSet ?? false);
  const { busy, error, run } = useAction();
  const changed = !category || nameEn !== category.nameEn || nameKm !== category.nameKm || Number(position) !== category.position || isSet !== category.isSet;

  const save = (event: FormEvent) => {
    event.preventDefault();
    const body = { nameEn, nameKm, position: Number(position) || 0, isSet };
    void run(() => (category ? api('PUT', `/admin/categories/${category.id}`, body) : post('/admin/categories', body)).then(refresh));
  };
  return (
    <form onSubmit={save} className="stack category-row" style={{ gap: 8 }}>
      <div className="row" style={{ gap: 8 }}>
        <input className="input" style={{ width: 64, padding: '0 8px', textAlign: 'center' }} inputMode="numeric" aria-label="Order number" value={position} onChange={(e) => setPosition(e.target.value)} />
        <input className="input grow" required maxLength={60} aria-label="Name in English" placeholder={category ? 'English' : 'New category'} value={nameEn} onChange={(e) => setNameEn(e.target.value)} />
        <input className="input grow" maxLength={60} aria-label="Name in Khmer" placeholder="Khmer" value={nameKm} onChange={(e) => setNameKm(e.target.value)} />
        <span className="row caption" style={{ gap: 6 }}>
          <Toggle on={isSet} label={`${nameEn || 'New category'} holds sets`} onChange={setIsSet} />
          Sets
        </span>
        <button className="icon-btn accent" disabled={busy || !changed} aria-label={category ? `Save ${category.nameEn}` : 'Add category'} style={{ opacity: changed ? 1 : 0.3 }}>
          {category ? <FloppyDiskIcon size={20} /> : <PlusIcon size={20} />}
        </button>
        {category ? (
          <button
            type="button" className="icon-btn danger" disabled={busy} aria-label={`Delete ${category.nameEn}`}
            onClick={() => run(() => api('DELETE', `/admin/categories/${category.id}`).then(refresh))}
          >
            <TrashIcon size={20} />
          </button>
        ) : <span className="icon-btn" />}
      </div>
      <Problem error={error} />
    </form>
  );
}
