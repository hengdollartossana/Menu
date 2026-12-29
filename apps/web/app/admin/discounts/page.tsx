'use client';

import { type AdminCategory, type AdminDiscount, type AdminProduct, discountPerItem, type DiscountType, formatUsd, parseUsd } from '@cafe/shared';
import { PencilSimpleIcon, PlusIcon } from '@phosphor-icons/react';
import { type FormEvent, useState } from 'react';
import { dayText, discountText, PageHeader, Problem, useAction, useData } from '@/components/admin/parts';
import { Dialog, Field, Toggle } from '@/components/ui';
import { api, post } from '@/lib/api';

export default function DiscountsPage() {
  const { data: discounts, error, refresh } = useData<AdminDiscount[]>('/admin/discounts');
  const [editing, setEditing] = useState<AdminDiscount | 'new' | null>(null);
  const action = useAction();
  const running = discounts?.filter((d) => d.runningNow).length ?? 0;

  return (
    <>
      <PageHeader title="Discounts" subtitle={`${running} running now. If two fit the same product, the customer gets the bigger one.`}>
        <button type="button" className="btn small" onClick={() => setEditing('new')}><PlusIcon size={18} aria-hidden /> Add discount</button>
      </PageHeader>
      <Problem error={error ?? action.error} />
      <div className="card table-card">
        <table className="table">
          <thead><tr><th>Name</th><th>Applies to</th><th>Amount</th><th>Dates</th><th>Running</th><th><span className="sr-only">Edit</span></th></tr></thead>
          <tbody>
            {discounts?.map((d) => (
              <tr key={d.id} className="clickable" onClick={() => setEditing(d)}>
                <td className="title-s">{d.name}</td>
                <td>{d.appliesTo}</td>
                <td><span className="discount-tag">{discountText(d)}</span></td>
                <td>
                  {dayText(d.startsOn)} to {dayText(d.endsOn)}
                  {d.active && !d.runningNow && <><br /><span className="caption muted">Not on these dates now</span></>}
                </td>
                <td onClick={(e) => e.stopPropagation()}>
                  <Toggle
                    on={d.active} label={`${d.name} on`} disabled={action.busy}
                    onChange={(active) => action.run(() => api('PATCH', `/admin/discounts/${d.id}`, { active }).then(refresh))}
                  />
                </td>
                <td><button type="button" className="icon-btn" aria-label={`Edit ${d.name}`}><PencilSimpleIcon size={20} /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
        {discounts?.length === 0 && <p className="empty">No discounts yet.</p>}
      </div>
      {editing && (
        <DiscountDialog
          discount={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); void refresh(); }}
        />
      )}
    </>
  );
}

function DiscountDialog({ discount, onClose, onSaved }: { discount?: AdminDiscount; onClose: () => void; onSaved: () => void }) {
  const { data: products } = useData<AdminProduct[]>('/admin/products');
  const { data: categories } = useData<AdminCategory[]>('/admin/categories');
  const today = new Date().toLocaleDateString('en-CA');
  const [name, setName] = useState(discount?.name ?? '');
  const [type, setType] = useState<DiscountType>(discount?.type ?? 'PERCENT');
  const [amount, setAmount] = useState(
    !discount ? '' : discount.type === 'PERCENT' ? String(discount.value) : (discount.value / 100).toFixed(2),
  );
  // "all", "product:<id>" or "category:<id>"
  const [target, setTarget] = useState(
    discount?.productId ? `product:${discount.productId}` : discount?.categoryId ? `category:${discount.categoryId}` : 'all',
  );
  const [startsOn, setStartsOn] = useState(discount?.startsOn ?? today);
  const [endsOn, setEndsOn] = useState(discount?.endsOn ?? today);
  const [checked, setChecked] = useState(false);
  const { busy, error, run } = useAction();

  const value = type === 'FIXED' ? parseUsd(amount) : /^\d{1,3}$/.test(amount.trim()) ? Number(amount) : null;
  const valueOk = value !== null && value > 0 && (type === 'FIXED' || value <= 100);
  const datesOk = endsOn >= startsOn;
  const [kind, targetId = null] = target.split(':');
  const product = products?.find((p) => p.id === targetId);
  const hint =
    valueOk && product
      ? `${product.nameEn} goes from ${formatUsd(product.priceCents)} to ${formatUsd(product.priceCents - discountPerItem(product.priceCents, { type, value }))}`
      : type === 'PERCENT' ? 'From 1 to 100' : 'Taken off each item';

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (!valueOk || !datesOk) return;
    const body = {
      name, type, value, startsOn, endsOn, active: discount?.active ?? true,
      productId: kind === 'product' ? targetId : null,
      categoryId: kind === 'category' ? targetId : null,
    };
    if (await run(() => (discount ? api('PUT', `/admin/discounts/${discount.id}`, body) : post('/admin/discounts', body)))) onSaved();
  };

  return (
    <Dialog title={discount ? 'Edit discount' : 'Add discount'} onClose={onClose}>
      <form className="stack" style={{ gap: 16 }} onSubmit={save}>
        <Field label="Name" required maxLength={80} placeholder="Iced latte week" value={name} onChange={(e) => setName(e.target.value)} />
        <div className="chips" role="group" aria-label="Type">
          <button type="button" className="chip" aria-pressed={type === 'PERCENT'} onClick={() => setType('PERCENT')}>Percent</button>
          <button type="button" className="chip" aria-pressed={type === 'FIXED'} onClick={() => setType('FIXED')}>Fixed amount</button>
        </div>
        <Field
          label={type === 'PERCENT' ? 'Percent off' : 'Amount off in USD'} required inputMode="decimal" value={amount} hint={hint}
          error={checked && !valueOk ? (type === 'PERCENT' ? 'Enter a whole number from 1 to 100' : 'Enter an amount, for example 0.50') : ''}
          onChange={(e) => setAmount(e.target.value)}
        />
        <label className="field">
          <span>Applies to</span>
          <select className="input" value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="all">Whole menu</option>
            <optgroup label="Categories">
              {categories?.map((c) => <option key={c.id} value={`category:${c.id}`}>{c.nameEn}</option>)}
            </optgroup>
            <optgroup label="Products">
              {products?.map((p) => <option key={p.id} value={`product:${p.id}`}>{p.nameEn}</option>)}
            </optgroup>
          </select>
        </label>
        <div className="fields">
          <Field label="Starts" type="date" required value={startsOn} onChange={(e) => setStartsOn(e.target.value)} />
          <Field label="Ends" type="date" required value={endsOn} error={datesOk ? '' : 'Ends before it starts'} onChange={(e) => setEndsOn(e.target.value)} />
        </div>
        <Problem error={error} />
        <div className="actions">
          {discount && (
            <button
              type="button" className="btn small ghost danger" style={{ marginRight: 'auto' }} disabled={busy}
              onClick={async () => (await run(() => api('DELETE', `/admin/discounts/${discount.id}`))) && onSaved()}
            >
              Delete
            </button>
          )}
          <button type="button" className="btn small outline" onClick={onClose}>Cancel</button>
          <button className="btn small" disabled={busy}>Save discount</button>
        </div>
      </form>
    </Dialog>
  );
}
