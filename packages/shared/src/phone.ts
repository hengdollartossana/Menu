/**
 * One spelling per phone number, so "012 345 678", "+855 12 345 678" and "855-12-345-678" match.
 * Returns null when it can't be a phone number.
 */
export function normalizePhone(input: string): string | null {
  if (!/^[\d\s()+.\-]+$/.test(input)) return null;
  let digits = input.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('855')) digits = `0${digits.slice(3).replace(/^0/, '')}`;
  return digits.length >= 8 && digits.length <= 15 ? digits : null;
}

/** 012345678 → 012 345 678 */
export function formatPhone(normalized: string): string {
  const match = /^(0\d{2})(\d{3})(\d{3,4})$/.exec(normalized);
  return match ? `${match[1]} ${match[2]} ${match[3]}` : normalized;
}
