'use client';

import { formatDistance, type ZoneCheck } from '@cafe/shared';
import { CrosshairIcon } from '@phosphor-icons/react';
import { type ReactNode, useState } from 'react';
import { post } from '@/lib/api';
import { locate, type LocationProblem } from '@/lib/device';
import { errorText, useLocale } from '@/lib/use-locale';
import { ZoneMap } from '../ui';
import { FindOrderLink } from './find-order-link';
import { LanguageButton } from './language-button';
import { OpenOrderLink } from './open-order-link';
import { useTable } from './table-context';

/** Shows the location screen until the customer is inside the ordering area. */
export function ZoneGate({ children }: { children: ReactNode }) {
  const { t } = useLocale();
  const { code, menu, inside, setSpot } = useTable();
  const [busy, setBusy] = useState(false);
  const [far, setFar] = useState<ZoneCheck | null>(null);
  const [problem, setProblem] = useState('');

  const check = async () => {
    setBusy(true);
    setProblem('');
    try {
      const spot = await locate(far ? 0 : 30_000);
      const zone = await post<ZoneCheck>('/zone-check', spot);
      if (zone.inside) {
        setFar(null);
        setSpot({ ...spot, at: Date.now() });
      } else {
        setFar(zone);
      }
    } catch (error) {
      setProblem(typeof error === 'string' ? t[error as LocationProblem] : errorText(t, error));
    }
    setBusy(false);
  };

  if (inside) return children;
  return (
    <main className="phone">
      <div className="top-line">
        <span className="title-s">{t.table(menu.table.label)}</span>
        <LanguageButton />
      </div>
      <OpenOrderLink tableCode={code} />
      <div className="gate" aria-live="polite">
        <ZoneMap outside={far !== null} />
        <div className="stack" style={{ gap: 8 }}>
          <h1 className="heading-m">{far ? t.outsideTitle : t.shareTitle}</h1>
          <p className="muted">
            {far ? t.outsideBody(formatDistance(far.distanceM), formatDistance(far.radiusM)) : t.shareBody}
          </p>
        </div>
        {problem && <p className="notice bad" role="alert">{problem}</p>}
      </div>
      <div className="bottom-bar">
        <button type="button" className="btn block" disabled={busy} onClick={check}>
          <CrosshairIcon size={20} aria-hidden />
          {busy ? t.checking : far ? t.checkAgain : t.shareButton}
        </button>
        <FindOrderLink tableCode={code} />
      </div>
    </main>
  );
}
