'use client';

import { type OrderStatus } from '@cafe/shared';
import {
  BellRingingIcon, CheckCircleIcon, CheckIcon, ClockIcon, CookingPotIcon, HourglassMediumIcon, ImageIcon, StorefrontIcon,
  XCircleIcon, XIcon,
} from '@phosphor-icons/react';
import { type InputHTMLAttributes, type ReactNode, useEffect, useRef } from 'react';

const STATUS_ICONS = {
  PENDING: ClockIcon, APPROVED: CheckIcon, COOKING: CookingPotIcon, READY: BellRingingIcon,
  COMPLETED: CheckCircleIcon, CANCELLED: XCircleIcon, EXPIRED: HourglassMediumIcon,
} as const;

export function StatusBadge({ status, label }: { status: OrderStatus; label: string }) {
  const Icon = STATUS_ICONS[status];
  return (
    <span className={`badge ${status}`}>
      <Icon size={16} aria-hidden /> {label}
    </span>
  );
}

export function Photo({ src, size }: { src: string | null; size?: number }) {
  // Pictures are resized when uploaded, and the storage address is not known at build time.
  // eslint-disable-next-line @next/next/no-img-element
  if (src) return <img className="photo" src={src} alt="" width={size} height={size} loading="lazy" />;
  return (
    <span className="photo">
      <ImageIcon size={24} aria-hidden />
    </span>
  );
}

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: string;
  error?: string;
}
export function Field({ label, hint, error, ...input }: FieldProps) {
  return (
    <label className="field">
      <span>{label}</span>
      <input className="input" aria-invalid={Boolean(error)} {...input} />
      {(error || hint) && <span className={`caption ${error ? 'danger' : 'muted'}`}>{error || hint}</span>}
    </label>
  );
}

export function Toggle(props: { on: boolean; onChange: (on: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button" role="switch" className="toggle" aria-checked={props.on} aria-label={props.label}
      disabled={props.disabled} onClick={() => props.onChange(!props.on)}
    >
      {props.on && <CheckIcon size={14} aria-hidden />}
    </button>
  );
}

/** Native dialog, so focus trapping and Escape come from the browser. Mount it to open it. */
export function Dialog({ title, onClose, side, badge, children }: {
  title: string; onClose: () => void; side?: boolean; badge?: ReactNode; children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref} className={side ? 'side' : 'modal'} aria-label={title}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="dialog-body">
        <div className="row">
          <h2 className="heading-s grow">{title}</h2>
          {badge}
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}><XIcon size={24} /></button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

/** The drawing from Figma ("Zone map"). It is an illustration, not a real map. */
export function ZoneMap({ outside }: { outside?: boolean }) {
  return (
    <svg className="map" viewBox="0 0 326 240" fill="none" aria-hidden>
      <clipPath id="zone-map"><rect width="326" height="240" rx="16" /></clipPath>
      <g clipPath="url(#zone-map)">
        <path fill="#EBF1F3" d="M0 0h326v240H0z" />
        <path fill="#fff" d="M0 150h326v16H0zM66 0h14v240H66zM214 0h18v240h-18zM0 52h326v10H0z" />
        <rect x="246" y="180" width="90" height="70" rx="12" fill="#D5F0F5" />
        <rect x="-10" y="-10" width="60" height="46" rx="8" fill="#DCE5E8" />
        <rect x="98" y="176" width="40" height="40" rx="8" fill="#DCE5E8" />
        <rect x="250" y="74" width="50" height="56" rx="8" fill="#DCE5E8" />
        <circle opacity=".18" cx="147" cy="110" r="84" fill="#0E7490" />
        <circle cx="147" cy="110" r="83" strokeWidth="2" stroke="#0E7490" />
        <circle cx="147" cy="110" r="20" fill="#0E7490" />
        <StorefrontIcon x="136" y="99" size={22} color="#fff" />
        {outside && (
          <>
            <circle opacity=".25" cx="284" cy="208" r="14" fill="#B91C1C" />
            <circle cx="284" cy="208" r="6.5" fill="#B91C1C" strokeWidth="3" stroke="#fff" />
          </>
        )}
      </g>
    </svg>
  );
}
