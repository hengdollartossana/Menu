'use client';

import { type AdminTable, formatKhr, formatUsd } from '@cafe/shared';
import { PlusIcon, PrinterIcon } from '@phosphor-icons/react';
import QRCode from 'qrcode';
import { type FormEvent, useEffect, useState } from 'react';
import { PageHeader, Problem, timeText, useAction, useData } from '@/components/admin/parts';
import { Dialog } from '@/components/ui';
import { api, post } from '@/lib/api';

export default function TablesPage() {
  const { data: tables, error, refresh } = useData<AdminTable[]>('/admin/tables', 10);
  const [label, setLabel] = useState('');
  const [changing, setChanging] = useState<AdminTable | null>(null);
  const { busy, error: actionError, run } = useAction();
  const local = ['localhost', '127.0.0.1'].includes(window.location.hostname);
  const inUse = tables?.filter((t) => t.busy).length ?? 0;

  const add = async (event: FormEvent) => {
    event.preventDefault();
    if (await run(() => post('/admin/tables', { label }).then(refresh))) setLabel('');
  };

  return (
    <>
      <div className="no-print stack" style={{ gap: 24 }}>
        <PageHeader title="Tables" subtitle="Each table has its own QR code. Print them and put one on every table.">
          <button type="button" className="btn small outline" disabled={!tables?.length} onClick={() => window.print()}>
            <PrinterIcon size={18} aria-hidden /> Print all codes
          </button>
        </PageHeader>
        {local && (
          <p className="notice wait">These codes open {window.location.origin}. Print them from the dashboard’s public address instead.</p>
        )}
        <Problem error={error ?? actionError} />
        {tables && tables.length > 0 && (
          <p className="title-s">
            {inUse === 0 ? 'All tables are free.' : `${inUse} of ${tables.length} ${tables.length === 1 ? 'table' : 'tables'} in use, ${tables.length - inUse} free.`}
          </p>
        )}
        <form className="row" onSubmit={add}>
          <input
            className="input" style={{ width: 220 }} required maxLength={20} placeholder="Table number or name" aria-label="Table number or name"
            value={label} onChange={(e) => setLabel(e.target.value)}
          />
          <button className="btn" disabled={busy}><PlusIcon size={18} aria-hidden /> Add table</button>
        </form>
      </div>
      <div className="qr-grid">
        {tables?.map((table) => (
          <div className="card qr-card" key={table.id}>
            <h2 className="title-l">Table {table.label}</h2>
            <TableStatus busy={table.busy} />
            <QrImage url={`${window.location.origin}/t/${table.code}`} label={table.label} />
            <p className="body-m muted">Scan to order</p>
            <div className="row no-print" style={{ gap: 4 }}>
              <a className="btn small ghost" href={`/t/${table.code}`} target="_blank">Open</a>
              <button type="button" className="btn small ghost" onClick={() => setChanging(table)}>Change</button>
            </div>
          </div>
        ))}
      </div>
      {tables?.length === 0 && <p className="empty">Add your first table.</p>}
      {changing && (
        <Dialog title={`Table ${changing.label}`} onClose={() => setChanging(null)}>
          <p className="body-m">
            A new code stops the printed one from working. Use it if somebody orders for this table without sitting there. Orders already sent are not affected.
          </p>
          <Problem error={actionError} />
          <div className="actions">
            <button
              type="button" className="btn small ghost danger" style={{ marginRight: 'auto' }} disabled={busy}
              onClick={async () => (await run(() => api('DELETE', `/admin/tables/${changing.id}`).then(refresh))) && setChanging(null)}
            >
              Delete table
            </button>
            <button type="button" className="btn small outline" onClick={() => setChanging(null)}>Cancel</button>
            <button
              type="button" className="btn small" disabled={busy}
              onClick={async () => (await run(() => post(`/admin/tables/${changing.id}/new-code`).then(refresh))) && setChanging(null)}
            >
              Make a new code
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}

function QrImage({ url, label }: { url: string; label: string }) {
  const [src, setSrc] = useState('');
  useEffect(() => void QRCode.toDataURL(url, { width: 480, margin: 1, errorCorrectionLevel: 'M' }).then(setSrc), [url]);
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img src={src} alt={`QR code for table ${label}`} /> : null;
}

function TableStatus({ busy }: { busy: AdminTable['busy'] }) {
  if (!busy) return <span className="badge table-free no-print">Free</span>;
  return (
    <span className="no-print stack" style={{ gap: 4, alignItems: 'center' }}>
      <span className="badge table-busy">In use</span>
      <span className="caption muted">
        {busy.orders} {busy.orders === 1 ? 'order' : 'orders'} since {timeText(busy.since)}
      </span>
      {busy.unpaidCents > 0
        ? <span className="caption unpaid">Not paid: {formatUsd(busy.unpaidCents)} or {formatKhr(busy.unpaidKhr)}</span>
        : <span className="caption muted">Paid</span>}
    </span>
  );
}
