'use client';

import { useEffect, useState } from 'react';

const KEY = 'cafe.splash';
const SHOW_MS = 4000;
const FADE_MS = 400;

/** A welcome picture shown once per visit, over the menu while it loads. A tap skips it. */
export function Splash() {
  const [state, setState] = useState<'shown' | 'fading' | 'gone'>('shown');

  useEffect(() => {
    let seen = false;
    try {
      seen = sessionStorage.getItem(KEY) === '1';
    } catch {}
    if (seen) return setState('gone');
    const timer = setTimeout(() => setState('fading'), SHOW_MS);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (state !== 'fading') return;
    // Marked only once it has been seen, so a page reload mid-splash shows it again.
    try {
      sessionStorage.setItem(KEY, '1');
    } catch {}
    const timer = setTimeout(() => setState('gone'), FADE_MS);
    return () => clearTimeout(timer);
  }, [state]);

  if (state === 'gone') return null;
  return (
    <div className={`splash${state === 'fading' ? ' fading' : ''}`} onClick={() => setState('fading')} role="presentation">
      <img src="/splash/welcome.webp" alt="" fetchPriority="high" />
      <div className="splash-text">
        <p className="splash-km" lang="km">សូមស្វាគមន៍</p>
        <p className="splash-en" lang="en">Welcome</p>
      </div>
    </div>
  );
}
