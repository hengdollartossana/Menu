'use client';

import { normalizePhone } from '@cafe/shared';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { Header } from '@/components/customer/parts';
import { useTable } from '@/components/customer/table-context';
import { Field } from '@/components/ui';
import { ApiFailure, post } from '@/lib/api';
import { rememberOrder } from '@/lib/device';
import { errorText, useLocale } from '@/lib/use-locale';

/** "Find my order", for a customer whose browser forgot the order. */
export default function FindOrderPage() {
  const { t } = useLocale();
  const { code, menu } = useTable();
  const router = useRouter();
  const [phone, setPhone] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!normalizePhone(phone)) return setProblem(t.phoneWrong);
    setBusy(true);
    setProblem('');
    try {
      const { token } = await post<{ token: string }>('/find-order', { tableCode: code, phone });
      rememberOrder(token, code);
      return router.replace(`/o/${token}`);
    } catch (error) {
      setProblem(error instanceof ApiFailure && error.code === 'NOT_FOUND' ? t.findNothing : errorText(t, error));
    }
    setBusy(false);
  };

  return (
    <main className="phone">
      <Header title={t.findTitle} back={`/t/${code}`} />
      <form className="grow stack" onSubmit={submit} noValidate>
        <div className="grow stack" style={{ gap: 20, padding: '8px 16px' }}>
          <p className="muted">{t.findBody(menu.table.label)}</p>
          <Field
            label={t.phone} type="tel" autoComplete="tel" maxLength={30} placeholder="012 345 678"
            value={phone} error={problem} onChange={(e) => setPhone(e.target.value)}
          />
        </div>
        <div className="bottom-bar"><button className="btn block" disabled={busy}>{busy ? t.checking : t.findButton}</button></div>
      </form>
    </main>
  );
}
