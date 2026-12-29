'use client';

import {
  ForkKnifeIcon, GearSixIcon, QrCodeIcon, ReceiptIcon, SignOutIcon, StorefrontIcon, TagIcon, TelegramLogoIcon,
} from '@phosphor-icons/react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { type FormEvent, type ReactNode, useEffect, useState } from 'react';
import { ApiFailure, get, messageOf, post, SIGNED_OUT } from '@/lib/api';
import { Field } from '../ui';

const NAV = [
  { href: '/admin/orders', label: 'Orders', Icon: ReceiptIcon },
  { href: '/admin/products', label: 'Products', Icon: ForkKnifeIcon },
  { href: '/admin/discounts', label: 'Discounts', Icon: TagIcon },
  { href: '/admin/tables', label: 'Tables', Icon: QrCodeIcon },
  { href: '/admin/telegram', label: 'Telegram', Icon: TelegramLogoIcon },
  { href: '/admin/settings', label: 'Settings', Icon: GearSixIcon },
];

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [state, setState] = useState<'loading' | 'in' | 'out'>('loading');
  const [problem, setProblem] = useState('');

  useEffect(() => {
    get('/admin/session')
      .then(() => setState('in'))
      .catch((error) => {
        setState('out');
        if (!(error instanceof ApiFailure && error.code === 'UNAUTHORIZED')) setProblem(messageOf(error));
      });
    const signedOut = () => setState('out');
    window.addEventListener(SIGNED_OUT, signedOut);
    return () => window.removeEventListener(SIGNED_OUT, signedOut);
  }, []);

  if (state === 'loading') return <main aria-busy />;
  if (state === 'out') return <SignIn problem={problem} onSignedIn={() => { setProblem(''); setState('in'); }} />;

  return (
    <div className="admin">
      <nav className="sidebar" aria-label="Dashboard">
        <div className="brand">
          <span className="brand-mark"><StorefrontIcon size={22} aria-hidden /></span>
          <span className="title-l">Cafe admin</span>
        </div>
        {NAV.map(({ href, label, Icon }) => (
          <Link key={href} href={href} className="nav-item" aria-current={path.startsWith(href) ? 'page' : undefined}>
            <Icon size={20} aria-hidden /> {label}
          </Link>
        ))}
        <button
          type="button" className="nav-item last"
          onClick={() => void post('/admin/logout').then(() => setState('out'), (error) => alert(messageOf(error)))}
        >
          <SignOutIcon size={20} aria-hidden /> Sign out
        </button>
      </nav>
      <main className="admin-main">{children}</main>
    </div>
  );
}

function SignIn({ problem: initial, onSignedIn }: { problem: string; onSignedIn: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [problem, setProblem] = useState(initial);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setProblem('');
    try {
      await post('/admin/login', { email, password });
      onSignedIn();
    } catch (error) {
      setProblem(messageOf(error));
      setBusy(false);
    }
  };

  return (
    <main className="sign-in">
      <form className="card" onSubmit={submit}>
        <span className="brand-mark"><StorefrontIcon size={22} aria-hidden /></span>
        <div>
          <h1 className="heading-m">Sign in</h1>
          <p className="body-m muted">Manage the menu and the orders of your cafe.</p>
        </div>
        <Field label="Email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <Field
          label="Password" type="password" autoComplete="current-password" required value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {problem && <p className="notice bad" role="alert">{problem}</p>}
        <button className="btn block" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
    </main>
  );
}
