'use client';

import type { AdminTelegram } from '@cafe/shared';
import { CheckCircleIcon, PlusIcon } from '@phosphor-icons/react';
import { type FormEvent, useState } from 'react';
import { PageHeader, Problem, useAction, useData } from '@/components/admin/parts';
import { Dialog, Field } from '@/components/ui';
import { api, post } from '@/lib/api';

export default function TelegramPage() {
  const [code, setCode] = useState<{ command: string; minutes: number } | null>(null);
  const [adding, setAdding] = useState(false);
  const [sent, setSent] = useState(false);
  // Faster while somebody is connecting a group, so the page notices it.
  const { data, error, refresh } = useData<AdminTelegram>('/admin/telegram', code ? 3 : 15);
  const { busy, error: actionError, run } = useAction();
  if (!data) return <Problem error={error} />;

  const connect = () => run(async () => setCode(await post('/admin/telegram/connect-code')));
  const approve = (telegramUserId: string, name: string) => post('/admin/telegram/staff', { telegramUserId, name }).then(refresh);

  return (
    <>
      <PageHeader title="Telegram" subtitle="New orders go to one staff group. Only the people below can press the buttons." />
      {!data.configured && (
        <p className="notice wait">The server has no bot token yet. Set TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET, then restart it.</p>
      )}
      <Problem error={error ?? actionError} />
      <div className="columns cafe">
        <div>
          <section className="card panel-card">
            <h2 className="title-l">Order group</h2>
            <div className="row">
              <span className="avatar solid">{data.group ? initials(data.group.title) : '?'}</span>
              <div className="grow">
                <p className="title-m">{data.group?.title ?? 'No group yet'}</p>
                <p className="body-m muted">
                  {data.group ? (data.group.members === null ? 'Telegram group' : `${data.group.members} members`) : 'Orders stay in the dashboard only'}
                </p>
              </div>
              {data.group && <span className="badge READY"><CheckCircleIcon size={16} aria-hidden /> Connected</span>}
            </div>
            <div className="actions" style={{ justifyContent: 'flex-start' }}>
              {data.group && (
                <button
                  type="button" className="btn small secondary" disabled={busy}
                  onClick={async () => { setSent(false); setSent(await run(() => post('/admin/telegram/test'))); }}
                >
                  Send a test message
                </button>
              )}
              <button type="button" className={`btn small ${data.group ? 'outline' : ''}`} disabled={busy || !data.configured} onClick={connect}>
                {data.group ? 'Change group' : 'Connect a group'}
              </button>
            </div>
            {sent && <p className="notice good" role="status">Sent. Check the group.</p>}
          </section>
          <section className="card panel-card">
            <div className="row">
              <h2 className="title-l grow">Staff</h2>
              <button type="button" className="btn small outline" onClick={() => setAdding(true)}><PlusIcon size={18} aria-hidden /> Add staff</button>
            </div>
            <div>
              {data.staff.map((person) => (
                <div className="staff-row" key={person.id}>
                  <span className="avatar">{initials(person.name)}</span>
                  <div className="grow">
                    <p className="title-s">{person.name}</p>
                    <p className="caption muted">{person.username ? `@${person.username}` : `Telegram ID ${person.telegramUserId}`}</p>
                  </div>
                  {!person.approved && (
                    <button type="button" className="btn small" disabled={busy} onClick={() => run(() => approve(person.telegramUserId, person.name))}>
                      Approve
                    </button>
                  )}
                  <button
                    type="button" className="btn small ghost danger" disabled={busy}
                    onClick={() => run(() => api('DELETE', `/admin/telegram/staff/${person.id}`).then(refresh))}
                  >
                    {person.approved ? 'Remove' : 'Decline'}
                  </button>
                </div>
              ))}
              {!data.staff.length && <p className="body-m muted">Nobody yet. Staff can send /join in the group, then you approve them here.</p>}
            </div>
          </section>
        </div>
        <section className="card panel-card">
          <h2 className="title-l">Message preview</h2>
          <div className="chat">
            <div className="bubble">
              <b>New order #1042</b>{'\nWaiting for approval until 11:30\n\nTable 5\nSokha\n012 345 678\n20 m from the cafe\n\n2 × Iced latte: $5.00\n20% off iced latte: −$1.00\n1 × Fried rice with egg: $3.50\n\n'}
              <b>Cash: $7.50 or 30,000 KHR</b>
            </div>
            <div className="bubble-keys" aria-hidden><span>Approve</span><span>Cancel</span></div>
          </div>
        </section>
      </div>
      {code && (
        <Dialog title="Connect a group" onClose={() => { setCode(null); void refresh(); }}>
          <ol className="body-m" style={{ paddingLeft: 20 }}>
            <li>Add {data.botUsername ? `@${data.botUsername}` : 'the bot'} to your staff group in Telegram.</li>
            <li>Send this message in the group within {code.minutes} minutes:</li>
          </ol>
          <p className="code-box">{code.command}</p>
          <p className="body-m muted">The bot answers in the group when it worked. This page updates on its own.</p>
          <div className="actions"><button type="button" className="btn small" onClick={() => { setCode(null); void refresh(); }}>Done</button></div>
        </Dialog>
      )}
      {adding && <AddStaff onClose={() => setAdding(false)} add={approve} />}
    </>
  );
}

const initials = (name: string) => name.split(/\s+/).slice(0, 2).map((w) => [...w][0] ?? '').join('').toUpperCase();

function AddStaff({ onClose, add }: { onClose: () => void; add: (id: string, name: string) => Promise<void> }) {
  const [name, setName] = useState('');
  const [id, setId] = useState('');
  const { busy, error, run } = useAction();
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (await run(() => add(id.trim(), name))) onClose();
  };
  return (
    <Dialog title="Add staff" onClose={onClose}>
      <p className="body-m muted">Easier: ask them to send /join in the group. They then show up in the list and you press Approve.</p>
      <form className="stack" style={{ gap: 16 }} onSubmit={submit}>
        <Field label="Name" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
        <Field
          label="Telegram user ID" required inputMode="numeric" pattern="\s*\d{1,19}\s*" title="Digits only" hint="A number, not the @username"
          value={id} onChange={(e) => setId(e.target.value)}
        />
        <Problem error={error} />
        <div className="actions">
          <button type="button" className="btn small outline" onClick={onClose}>Cancel</button>
          <button className="btn small" disabled={busy}>Add staff</button>
        </div>
      </form>
    </Dialog>
  );
}
