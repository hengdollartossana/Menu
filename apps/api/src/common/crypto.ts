import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url');
export const sha256 = (value: string) => createHash('sha256').update(value).digest('base64url');

/** Constant-time comparison that also hides the length. */
export const safeEqual = (a: string, b: string) =>
  timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());

const scryptAsync = promisify<string, Buffer, number, { N: number; r: number; p: number; maxmem: number }, Buffer>(scrypt);
const SCRYPT = { N: 2 ** 16, r: 8, p: 1, maxmem: 128 * 1024 * 1024 };

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scryptAsync(password.normalize('NFKC'), salt, 32, SCRYPT);
  return `${salt.toString('base64url')}.${key.toString('base64url')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [salt = '', key = ''] = stored.split('.');
  const actual = await scryptAsync(password.normalize('NFKC'), Buffer.from(salt, 'base64url'), 32, SCRYPT);
  const expected = Buffer.from(key, 'base64url');
  return expected.length === actual.length && timingSafeEqual(actual, expected);
}

/** A tamper-proof cookie value that stops working after `expiresAt`. */
export function sign(payload: object, secret: string, maxAgeSeconds: number): string {
  const body = Buffer.from(JSON.stringify({ ...payload, exp: Date.now() + maxAgeSeconds * 1000 })).toString('base64url');
  return `${body}.${createHmac('sha256', secret).update(body).digest('base64url')}`;
}

export function unsign<T>(value: string | undefined, secret: string): T | null {
  const [body, mac] = value?.split('.') ?? [];
  if (!body || !mac || !safeEqual(mac, createHmac('sha256', secret).update(body).digest('base64url'))) return null;
  const payload = JSON.parse(Buffer.from(body, 'base64url').toString()) as T & { exp: number };
  return payload.exp > Date.now() ? payload : null;
}
