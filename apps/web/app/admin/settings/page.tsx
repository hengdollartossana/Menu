'use client';

import { type AdminSettings, centsToKhr, formatKhr } from '@cafe/shared';
import { CrosshairIcon } from '@phosphor-icons/react';
import { type FormEvent, useState } from 'react';
import { PageHeader, Problem, useAction, useData } from '@/components/admin/parts';
import { Field, Toggle, ZoneMap } from '@/components/ui';
import { api } from '@/lib/api';
import { locate, type LocationProblem } from '@/lib/device';
import { texts } from '@/lib/i18n';

export default function SettingsPage() {
  const { data, error } = useData<AdminSettings>('/admin/settings');
  return data ? <SettingsForm initial={data} /> : <Problem error={error} />;
}

const NUMBERS = ['latitude', 'longitude', 'radiusM', 'khrPerUsd', 'expireMinutes'] as const;
type NumberKey = (typeof NUMBERS)[number];

function SettingsForm({ initial }: { initial: AdminSettings }) {
  const [form, setForm] = useState({
    ...initial,
    ...(Object.fromEntries(NUMBERS.map((key) => [key, String(initial[key] ?? '')])) as Record<NumberKey, string>),
  });
  const [saved, setSaved] = useState(false);
  const [locating, setLocating] = useState(false);
  const { busy, error, run } = useAction();
  const change = (part: Partial<typeof form>) => { setForm({ ...form, ...part }); setSaved(false); };
  const number = (key: NumberKey, min: number, max: number, step: number | 'any' = 1) => ({
    type: 'number', required: true, min, max, step, value: form[key],
    onChange: (e: { target: { value: string } }) => change({ [key]: e.target.value }),
  });

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const numbers = Object.fromEntries(NUMBERS.map((key) => [key, Number(form[key])]));
    const { acceptingOrders, cafePhone } = form;
    setSaved(await run(() => api('PUT', '/admin/settings', { ...numbers, acceptingOrders, cafePhone })));
  };
  const fillHere = async () => {
    setLocating(true);
    await run(async () => {
      const here = await locate(0).catch((problem: LocationProblem) => { throw new Error(texts.en[problem]); });
      change({ latitude: here.lat.toFixed(6), longitude: here.lng.toFixed(6) });
    });
    setLocating(false);
  };

  return (
    <form className="stack" style={{ gap: 24 }} onSubmit={save}>
      <PageHeader title="Settings" subtitle="Ordering area, currency and order rules">
        {saved && <span className="title-s accent" role="status">Saved</span>}
        <button className="btn small" disabled={busy}>Save changes</button>
      </PageHeader>
      <Problem error={error} />
      <div className="columns cafe">
        <section className="card panel-card">
          <h2 className="title-l">Ordering area</h2>
          <div className="map-frame"><ZoneMap /></div>
          <div className="fields three">
            <Field label="Radius in meters" {...number('radiusM', 10, 50000)} />
            <Field label="Latitude" {...number('latitude', -90, 90, 'any')} />
            <Field label="Longitude" {...number('longitude', -180, 180, 'any')} />
          </div>
          <div className="row">
            <button type="button" className="btn small outline" disabled={locating} onClick={fillHere}>
              <CrosshairIcon size={18} aria-hidden /> {locating ? 'Finding you…' : 'Use my current location'}
            </button>
            {form.latitude && form.longitude && (
              <a
                className="btn small ghost" target="_blank" rel="noreferrer"
                href={`https://www.google.com/maps?q=${encodeURIComponent(`${form.latitude},${form.longitude}`)}`}
              >
                Check on Google Maps
              </a>
            )}
          </div>
          <p className="body-m muted">Do this while you stand in the cafe. Phones can be off by 20 to 50 meters indoors, so don’t set the radius too small.</p>
        </section>
        <div>
          <section className="card panel-card">
            <h2 className="title-l">Currency</h2>
            <Field label="KHR for 1 USD" {...number('khrPerUsd', 1, 100000)} hint={`$2.50 shows as ${formatKhr(centsToKhr(250, Number(form.khrPerUsd) || 0))}`} />
          </section>
          <section className="card panel-card">
            <h2 className="title-l">Order rules</h2>
            <Field label="Minutes before a pending order expires" {...number('expireMinutes', 1, 120)} />
            <div className="row">
              <div className="grow">
                <p className="title-m">Accept orders</p>
                <p className="body-m muted">Turn this off when the cafe is closed.</p>
              </div>
              <Toggle on={form.acceptingOrders} label="Accept orders" onChange={(acceptingOrders) => change({ acceptingOrders })} />
            </div>
            <Field
              label="Cafe phone number" type="tel" maxLength={30} hint="Customers can call it from the order page. Optional."
              value={form.cafePhone} onChange={(e) => change({ cafePhone: e.target.value })}
            />
          </section>
        </div>
      </div>
    </form>
  );
}
