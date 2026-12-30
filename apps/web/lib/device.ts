/** What the customer's phone remembers. Everything here can vanish, so nothing important lives only here. */
import type { CartLine } from '@cafe/shared';

const CART_HOURS = 6;
const ORDER_HOURS = 24;

function read<T>(storage: Storage, key: string): T | null {
  try {
    return JSON.parse(storage.getItem(key) ?? 'null') as T | null;
  } catch {
    return null;
  }
}
function write(storage: Storage, key: string, value: unknown) {
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    // Private browsing or a full disk. The app still works until the page closes.
  }
}
const fresh = (at: number, hours: number) => Date.now() - at < hours * 3_600_000;

export function readCart(tableCode: string): CartLine[] {
  const saved = read<{ at: number; lines: CartLine[] }>(localStorage, `cafe.cart.${tableCode}`);
  if (!saved || !fresh(saved.at, CART_HOURS)) return [];
  // Carts saved before sugar levels existed have no sugar.
  return saved.lines.map((l) => ({ ...l, sugar: l.sugar ?? null }));
}
export const writeCart = (tableCode: string, lines: CartLine[]) =>
  write(localStorage, `cafe.cart.${tableCode}`, { at: Date.now(), lines });

export interface KnownOrder {
  token: string;
  tableCode: string;
  at: number;
}
export const readOrders = (): KnownOrder[] =>
  (read<KnownOrder[]>(localStorage, 'cafe.orders') ?? []).filter((o) => fresh(o.at, ORDER_HOURS));
export function rememberOrder(token: string, tableCode: string) {
  const others = readOrders().filter((o) => o.token !== token);
  write(localStorage, 'cafe.orders', [{ token, tableCode, at: Date.now() }, ...others].slice(0, 20));
}

export interface Contact {
  name: string;
  phone: string;
}
export const readContact = (): Contact => read<Contact>(localStorage, 'cafe.contact') ?? { name: '', phone: '' };
export const writeContact = (contact: Contact) => write(localStorage, 'cafe.contact', contact);

export interface Spot {
  lat: number;
  lng: number;
  at: number;
}
/** The last position that was inside the area. Kept for this tab only, for 30 minutes. */
export function readSpot(): Spot | null {
  const spot = read<Spot>(sessionStorage, 'cafe.spot');
  return spot && fresh(spot.at, 0.5) ? spot : null;
}
export const writeSpot = (spot: Spot | null) => write(sessionStorage, 'cafe.spot', spot);

export type LocationProblem = 'denied' | 'unavailable' | 'insecure';
export function locate(maximumAge: number): Promise<{ lat: number; lng: number }> {
  return new Promise((resolve, reject: (problem: LocationProblem) => void) => {
    if (!window.isSecureContext) return reject('insecure');
    if (!navigator.geolocation) return reject('unavailable');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ lat: coords.latitude, lng: coords.longitude }),
      (error) => reject(error.code === error.PERMISSION_DENIED ? 'denied' : 'unavailable'),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge },
    );
  });
}

/** The same cart keeps the same id until the order goes through, so a retry can't order twice. */
export function requestIdFor(tableCode: string, lines: CartLine[]): string {
  const cart = JSON.stringify([tableCode, lines]);
  const saved = read<{ cart: string; id: string }>(sessionStorage, 'cafe.request');
  if (saved?.cart === cart) return saved.id;
  const id = crypto.randomUUID();
  write(sessionStorage, 'cafe.request', { cart, id });
  return id;
}
export const forgetRequestId = () => write(sessionStorage, 'cafe.request', null);
