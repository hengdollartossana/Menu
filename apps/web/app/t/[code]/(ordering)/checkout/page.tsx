'use client';

import { type CustomerIdentity, normalizePhone } from '@cafe/shared';
import { ForkKnifeIcon, MapPinIcon, MoneyIcon, TelegramLogoIcon } from '@phosphor-icons/react';
import { useRouter } from 'next/navigation';
import { type FormEvent, useEffect, useState } from 'react';
import { Header, TotalRow } from '@/components/customer/parts';
import { useTable } from '@/components/customer/table-context';
import { useQuote } from '@/components/customer/use-quote';
import { Field } from '@/components/ui';
import { ApiFailure, get, post } from '@/lib/api';
import {
  forgetRequestId, locate, type LocationProblem, readContact, rememberOrder, requestIdFor, writeContact,
} from '@/lib/device';
import { errorText, useLocale } from '@/lib/use-locale';

export default function CheckoutPage() {
  const { t, locale } = useLocale();
  const { code, menu, lines, setLines, setSpot } = useTable();
  const { quote, current, error: quoteError, refresh, removed } = useQuote();
  const router = useRouter();
  const [contact, setContact] = useState({ name: '', phone: '' });
  const [note, setNote] = useState('');
  const [me, setMe] = useState<CustomerIdentity | null>(null);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    const saved = readContact();
    setContact(saved);
    get<CustomerIdentity>('/me')
      .then((identity) => {
        setMe(identity);
        if (identity.telegramName) setContact((c) => ({ ...c, name: c.name || identity.telegramName! }));
      })
      .catch(() => {}); // Only the optional Telegram login needs it.
  }, []);
  useEffect(() => {
    if (!lines.length && !busy) router.replace(`/t/${code}/cart`);
  }, [lines, busy, code, router]);

  const nameOk = contact.name.trim() !== '';
  const phoneOk = normalizePhone(contact.phone) !== null;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (!nameOk || !phoneOk || !quote || !current || busy) return;
    setBusy(true);
    setProblem('');
    writeContact(contact);
    try {
      const location = await locate(60_000);
      const { token } = await post<{ token: string }>('/orders', {
        requestId: requestIdFor(code, lines),
        tableCode: code,
        lines,
        location,
        customerName: contact.name,
        phone: contact.phone,
        note,
        expectedTotalCents: quote.totalCents,
        locale,
      });
      forgetRequestId();
      rememberOrder(token, code);
      setLines([]);
      router.replace(`/o/${token}`);
      return; // Stays busy until the order page opens.
    } catch (error) {
      if (error instanceof ApiFailure && error.code === 'OUTSIDE_ZONE') return setSpot(null);
      if (error instanceof ApiFailure && ['PRICE_CHANGED', 'ITEM_UNAVAILABLE'].includes(error.code)) void refresh();
      setProblem(typeof error === 'string' ? t[error as LocationProblem] : errorText(t, error));
    }
    setBusy(false);
  };

  return (
    <main className="phone">
      <Header title={t.checkout} back={`/t/${code}/cart`} />
      <form className="grow stack" onSubmit={submit} noValidate>
        <div className="grow stack" style={{ gap: 20, padding: '8px 16px 16px' }}>
          <p className="notice good"><MapPinIcon size={20} aria-hidden /> {t.inside}</p>
          <div className="row">
            <span className="icon-tile"><ForkKnifeIcon size={22} aria-hidden /></span>
            <div>
              <p className="title-m">{t.table(menu.table.label)}</p>
              <p className="body-m muted">{t.fromQr}</p>
            </div>
          </div>
          <Field
            label={t.yourName} autoComplete="name" maxLength={60} value={contact.name}
            error={checked && !nameOk ? t.nameMissing : ''}
            onChange={(e) => setContact({ ...contact, name: e.target.value })}
          />
          <Field
            label={t.phone} type="tel" autoComplete="tel" maxLength={30} placeholder="012 345 678" value={contact.phone}
            hint={t.phoneHint} error={checked && !phoneOk ? t.phoneWrong : ''}
            onChange={(e) => setContact({ ...contact, phone: e.target.value })}
          />
          <label className="field">
            <span>{t.note}</span>
            <textarea
              className="input" maxLength={200} rows={3} placeholder={t.notePlaceholder} value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <span className="caption muted">{t.noteHint}</span>
          </label>
          {me?.telegramName ? (
            <p className="body-m muted row"><TelegramLogoIcon size={20} aria-hidden /> {t.telegramAs(me.telegramName)}</p>
          ) : (
            me?.telegramLogin && (
              <div className="stack" style={{ gap: 8 }}>
                <a
                  className="btn outline block" onClick={() => writeContact(contact)}
                  href={`/api/auth/telegram/start?returnTo=${encodeURIComponent(`/t/${code}/checkout`)}`}
                >
                  <TelegramLogoIcon size={20} aria-hidden /> {t.telegramLogin}
                </a>
                <p className="caption muted center">{t.telegramHint}</p>
              </div>
            )
          )}
          <hr className="divider" />
          <div className="row">
            <span className="icon-tile"><MoneyIcon size={22} aria-hidden /></span>
            <div>
              <p className="title-m">{t.payCash}</p>
              <p className="body-m muted">{t.payCashHint}</p>
            </div>
          </div>
        </div>
        <div className="bottom-bar">
          {removed && <p className="notice wait" role="status">{t.removedSoldOut}</p>}
          {Boolean(problem || quoteError) && (
            <p className="notice bad" role="alert">{problem || errorText(t, quoteError)}</p>
          )}
          {quote && <TotalRow quote={quote} />}
          <button className="btn block" disabled={busy || !current || !menu.acceptingOrders}>
            {busy ? t.placing : t.placeOrder}
          </button>
        </div>
      </form>
    </main>
  );
}
