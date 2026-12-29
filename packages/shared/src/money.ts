/** All money is an integer: USD in cents, KHR in riel. USD is the source of truth. */

/** The smallest riel note in everyday use is 100, so shown and collected riel are rounded to it. */
export const KHR_ROUNDING = 100;

/** `khrPerUsd` is riel for one dollar, for example 4000. */
export function centsToKhr(cents: number, khrPerUsd: number): number {
  return Math.round((cents * khrPerUsd) / 100 / KHR_ROUNDING) * KHR_ROUNDING;
}

export function formatUsd(cents: number): string {
  const sign = cents < 0 ? '−' : '';
  const abs = Math.abs(cents);
  return `${sign}$${Math.floor(abs / 100).toLocaleString('en-US')}.${String(abs % 100).padStart(2, '0')}`;
}

export function formatKhr(khr: number): string {
  return `${khr.toLocaleString('en-US')} KHR`;
}

/** Parses a typed dollar amount without going through floats. Returns null if it isn't one. */
export function parseUsd(text: string): number | null {
  const match = /^\$?(\d{1,6})(?:\.(\d{1,2}))?$/.exec(text.trim());
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
}
