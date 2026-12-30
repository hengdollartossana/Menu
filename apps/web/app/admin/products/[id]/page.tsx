'use client';

import { type AdminCategory, type AdminProduct, type AdminSettings, centsToKhr, formatKhr, formatUsd, parseUsd } from '@cafe/shared';
import { ArrowLeftIcon, TrashIcon, UploadSimpleIcon } from '@phosphor-icons/react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { type FormEvent, useEffect, useState } from 'react';
import { PageHeader, Problem, useAction, useData } from '@/components/admin/parts';
import { Field, Photo, Toggle } from '@/components/ui';
import { api, post } from '@/lib/api';

export default function ProductPage() {
  const { id } = useParams<{ id: string }>();
  const { data: products, error } = useData<AdminProduct[]>('/admin/products');
  const { data: categories, error: categoriesError } = useData<AdminCategory[]>('/admin/categories');
  const { data: settings } = useData<AdminSettings>('/admin/settings');
  const product = products?.find((p) => p.id === id);
  if (!products || !categories || !settings) return <Problem error={error ?? categoriesError} />;
  if (id !== 'new' && !product) return <PageHeader title="Product not found" subtitle="It may have been deleted already." />;
  // A set holds ordinary products, never another set or itself.
  const parts = products.filter((p) => !p.isSet && p.id !== id);
  return <ProductForm product={product} categories={categories} parts={parts} khrPerUsd={settings.khrPerUsd} />;
}

function ProductForm({ product, categories, parts, khrPerUsd }: {
  product?: AdminProduct; categories: AdminCategory[]; parts: AdminProduct[]; khrPerUsd: number;
}) {
  const router = useRouter();
  const [form, setForm] = useState({
    nameEn: product?.nameEn ?? '',
    nameKm: product?.nameKm ?? '',
    price: product ? (product.priceCents / 100).toFixed(2) : '',
    categoryId: product?.categoryId ?? categories[0]?.id ?? '',
    descriptionEn: product?.descriptionEn ?? '',
    descriptionKm: product?.descriptionKm ?? '',
    available: product?.available ?? true,
    sugarLevels: product?.sugarLevels ?? [],
    includes: product?.includes.map(({ productId, quantity }) => ({ productId, quantity })) ?? [],
  });
  const isSet = categories.find((c) => c.id === form.categoryId)?.isSet ?? false;
  const [otherLevel, setOtherLevel] = useState('');
  /** Set once the product exists, so saving again after a failed upload doesn't add it twice. */
  const [savedId, setSavedId] = useState(product?.id);
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState(product?.imageUrl ?? null);
  const [over, setOver] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [checked, setChecked] = useState(false);
  const { busy, error, run } = useAction();

  useEffect(() => {
    if (!photo) return;
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  const cents = parseUsd(form.price);
  const priceOk = cents !== null && cents > 0;
  const text = (key: 'nameEn' | 'nameKm' | 'price' | 'descriptionEn' | 'descriptionKm') => ({
    value: form[key],
    onChange: (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value }),
  });

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (!priceOk || (isSet && !form.includes.length)) return;
    const { price: _, ...rest } = form;
    // Sets don't offer a sugar choice; ordinary products hold nothing.
    const body = isSet ? { ...rest, priceCents: cents, sugarLevels: [] } : { ...rest, priceCents: cents, includes: [] };
    const ok = await run(async () => {
      let id = savedId;
      if (id) await api('PUT', `/admin/products/${id}`, body);
      else {
        id = (await post<{ id: string }>('/admin/products', body)).id;
        setSavedId(id);
      }
      if (photo) {
        const data = new FormData();
        data.set('image', photo);
        await post(`/admin/products/${id}/image`, data);
      }
    });
    if (ok) router.push('/admin/products');
  };

  if (!categories.length)
    return <PageHeader title="Add product" subtitle="Add a category on the Products page first." />;

  return (
    <form className="stack" style={{ gap: 24 }} onSubmit={save}>
      <PageHeader title={product ? (isSet ? 'Edit set' : 'Edit product') : 'Add product'} subtitle={product?.nameEn ?? 'It shows on the menu as soon as you save it.'}>
        <Link className="btn small outline" href="/admin/products"><ArrowLeftIcon size={18} aria-hidden /> Back</Link>
        <button className="btn small" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
      </PageHeader>
      <Problem error={error} />
      <div className="columns wide-left">
        <section className="card panel-card">
          <h2 className="title-l">Details</h2>
          <div className="fields">
            <Field label="Name in English" required maxLength={80} {...text('nameEn')} />
            <Field label="Name in Khmer" maxLength={80} lang="km" {...text('nameKm')} />
            <Field
              label="Price in USD" required inputMode="decimal" placeholder="2.50" {...text('price')}
              hint={priceOk ? `${formatKhr(centsToKhr(cents, khrPerUsd))} at today’s rate` : 'For example 2.50'}
              error={checked && !priceOk ? 'Enter a price, for example 2.50' : ''}
            />
            <label className="field">
              <span>Category</span>
              <select className="input" value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
                <optgroup label="Categories">
                  {categories.filter((c) => !c.isSet).map((c) => <option key={c.id} value={c.id}>{c.nameEn}</option>)}
                </optgroup>
                {categories.some((c) => c.isSet) && (
                  <optgroup label="Sets">
                    {categories.filter((c) => c.isSet).map((c) => <option key={c.id} value={c.id}>{c.nameEn}</option>)}
                  </optgroup>
                )}
              </select>
            </label>
          </div>
          <label className="field">
            <span>Description</span>
            <textarea className="input" maxLength={500} {...text('descriptionEn')} />
          </label>
          <label className="field">
            <span>Description in Khmer</span>
            <textarea className="input" maxLength={500} lang="km" {...text('descriptionKm')} />
          </label>
          <hr className="divider" />
          {isSet ? (
            <SetContents
              items={form.includes} parts={parts} priceCents={priceOk ? cents : null}
              error={checked && !form.includes.length ? 'Add at least one product to the set.' : ''}
              onChange={(includes) => setForm({ ...form, includes })}
            />
          ) : (
            <SugarLevels
              levels={form.sugarLevels} other={otherLevel} setOther={setOtherLevel}
              onChange={(sugarLevels) => setForm({ ...form, sugarLevels })}
            />
          )}
          <hr className="divider" />
          <div className="row">
            <div className="grow">
              <p className="title-m">Available</p>
              <p className="body-m muted">Turn this off when it’s sold out. Customers still see it.</p>
            </div>
            <Toggle on={form.available} label="Available" onChange={(available) => setForm({ ...form, available })} />
          </div>
          {product && (
            <>
              <hr className="divider" />
              <div className="actions" style={{ justifyContent: 'flex-start', alignItems: 'center' }}>
                {confirming ? (
                  <>
                    <span className="title-s">Delete {product.nameEn}? Old orders keep it.</span>
                    <button type="button" className="btn small outline" onClick={() => setConfirming(false)}>Keep it</button>
                    <button
                      type="button" className="btn small dangerous" disabled={busy}
                      onClick={async () => (await run(() => api('DELETE', `/admin/products/${product.id}`))) && router.push('/admin/products')}
                    >
                      Yes, delete
                    </button>
                  </>
                ) : (
                  <button type="button" className="btn small ghost danger" onClick={() => setConfirming(true)}>Delete product</button>
                )}
              </div>
            </>
          )}
        </section>
        <section className="card panel-card product-photo">
          <h2 className="title-l">Photo</h2>
          <Photo src={preview} />
          <label
            className={`upload ${over ? 'over' : ''}`}
            onDragOver={(e) => { e.preventDefault(); setOver(true); }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); setPhoto(e.dataTransfer.files[0] ?? null); }}
          >
            <UploadSimpleIcon size={24} className="accent" aria-hidden />
            <span className="title-s">Drop a photo or choose a file</span>
            <span className="caption muted">JPG or PNG, square works best</span>
            <input
              className="sr-only" type="file" accept="image/jpeg,image/png,image/webp"
              onChange={(e) => e.target.files?.[0] && setPhoto(e.target.files[0])}
            />
          </label>
        </section>
      </div>
    </form>
  );
}

const MAX_SET_ITEMS = 12;

/** What's in a set: products and how many of each. */
function SetContents({ items, parts, priceCents, error, onChange }: {
  items: { productId: string; quantity: number }[];
  parts: AdminProduct[];
  priceCents: number | null;
  error: string;
  onChange: (items: { productId: string; quantity: number }[]) => void;
}) {
  const byId = new Map(parts.map((p) => [p.id, p]));
  const left = parts.filter((p) => !items.some((i) => i.productId === p.id));
  const separately = items.reduce((n, i) => n + (byId.get(i.productId)?.priceCents ?? 0) * i.quantity, 0);
  const setQuantity = (productId: string, quantity: number) =>
    onChange(items.map((i) => (i.productId === productId ? { ...i, quantity } : i)));
  return (
    <div className="stack" style={{ gap: 12 }}>
      <div>
        <p className="title-m">What’s in this set</p>
        <p className="body-m muted">
          {items.length
            ? `Bought one by one: ${formatUsd(separately)}.${priceCents !== null && priceCents < separately ? ` The set saves ${formatUsd(separately - priceCents)}.` : ''}`
            : 'Pick the products a customer gets, such as a noodle soup and a Coca-Cola.'}
        </p>
      </div>
      {items.map((item) => {
        const part = byId.get(item.productId);
        return (
          <div className="row set-row" key={item.productId}>
            <Photo src={part?.imageUrl ?? null} />
            <span className="title-s grow">{part?.nameEn ?? 'Deleted product'}</span>
            <input
              className="input" style={{ width: 72, textAlign: 'center' }} type="number" min={1} max={20}
              aria-label={`How many ${part?.nameEn ?? ''}`} value={item.quantity}
              onChange={(e) => setQuantity(item.productId, Math.min(20, Math.max(1, Math.round(Number(e.target.value)) || 1)))}
            />
            <button
              type="button" className="icon-btn danger" aria-label={`Take ${part?.nameEn ?? 'it'} out`}
              onClick={() => onChange(items.filter((i) => i.productId !== item.productId))}
            >
              <TrashIcon size={20} />
            </button>
          </div>
        );
      })}
      {items.length < MAX_SET_ITEMS && left.length > 0 && (
        <label className="field">
          <span>Add a product</span>
          <select
            className="input" value="" aria-invalid={Boolean(error)}
            onChange={(e) => e.target.value && onChange([...items, { productId: e.target.value, quantity: 1 }])}
          >
            <option value="">Choose…</option>
            {left.map((p) => <option key={p.id} value={p.id}>{p.nameEn} · {formatUsd(p.priceCents)}</option>)}
          </select>
          {error && <span className="caption danger">{error}</span>}
        </label>
      )}
    </div>
  );
}

const PRESET_LEVELS = [0, 25, 30, 50, 70, 75, 100];
const MAX_LEVELS = 6;

/** Which sugar levels customers can pick for this product. None picked: no choice, as for food. */
function SugarLevels({ levels, onChange, other, setOther }: {
  levels: number[]; onChange: (levels: number[]) => void; other: string; setOther: (value: string) => void;
}) {
  const shown = [...new Set([...PRESET_LEVELS, ...levels])].sort((a, b) => a - b);
  const full = levels.length >= MAX_LEVELS;
  const toggle = (level: number) =>
    onChange(levels.includes(level) ? levels.filter((l) => l !== level) : [...levels, level].sort((a, b) => a - b));
  const typed = /^\d{1,3}$/.test(other.trim()) ? Number(other.trim()) : null;
  const typedOk = typed !== null && typed <= 100 && !levels.includes(typed) && !full;
  const add = () => {
    if (!typedOk) return;
    toggle(typed);
    setOther('');
  };
  return (
    <div className="stack" style={{ gap: 12 }}>
      <div>
        <p className="title-m">Sugar levels</p>
        <p className="body-m muted">
          {levels.length
            ? `Customers pick one: ${levels.map((l) => `${l}%`).join(', ')}.`
            : 'Customers don’t choose sugar. Pick levels for drinks.'}
        </p>
      </div>
      <div className="chips" role="group" aria-label="Sugar levels">
        {shown.map((level) => (
          <button
            type="button" className="chip" key={level} aria-pressed={levels.includes(level)}
            disabled={full && !levels.includes(level)} onClick={() => toggle(level)}
          >
            {level}%
          </button>
        ))}
      </div>
      <div className="row" style={{ alignItems: 'flex-end' }}>
        <Field
          label="Another level, in percent" inputMode="numeric" placeholder="40" maxLength={3} value={other}
          onChange={(e) => setOther(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}
          hint={full ? `At most ${MAX_LEVELS} levels.` : ''}
          error={other.trim() && typed !== null && typed > 100 ? 'At most 100' : ''}
        />
        <button type="button" className="btn small outline" disabled={!typedOk} onClick={add} style={{ marginBottom: full ? 30 : 0 }}>
          Add
        </button>
      </div>
    </div>
  );
}
