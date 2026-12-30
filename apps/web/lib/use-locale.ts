import { useEffect, useSyncExternalStore } from 'react';
import { ApiFailure, messageOf } from './api';
import { type Locale, type Texts, texts } from './i18n';

const KEY = 'cafe.locale';
const listeners = new Set<() => void>();
let current: Locale | null = null;

function read(): Locale {
  if (!current) {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(KEY);
    } catch {}
    current = saved === 'en' || saved === 'km' ? saved : navigator.language.startsWith('km') ? 'km' : 'en';
  }
  return current;
}

export function setLocale(locale: Locale) {
  current = locale;
  try {
    localStorage.setItem(KEY, locale);
  } catch {}
  listeners.forEach((listener) => listener());
}

export function useLocale() {
  const locale = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    read,
    () => 'en' as const,
  );
  useEffect(() => void (document.documentElement.lang = locale), [locale]);
  return { locale, t: texts[locale] };
}

/** Khmer falls back to English where the cafe hasn't typed a Khmer name. */
export const nameIn = (locale: Locale, item: { nameEn: string; nameKm: string }) =>
  (locale === 'km' && item.nameKm) || item.nameEn;

/** What's in a set, such as "Beef noodle soup + 2 × Coca-Cola". `times` sets of it. */
export const includesIn = (locale: Locale, items: { nameEn: string; nameKm: string; quantity: number }[], times = 1) =>
  items.map((i) => (i.quantity * times > 1 ? `${i.quantity * times} × ` : '') + nameIn(locale, i)).join(' + ');

export const errorText = (t: Texts, error: unknown) =>
  (error instanceof ApiFailure && t.errors[error.code]) || messageOf(error);
