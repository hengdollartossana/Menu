import type { ApiError, ErrorCode } from '@cafe/shared';

export class ApiFailure extends Error {
  constructor(readonly code: ErrorCode | 'OFFLINE', message: string) {
    super(message);
  }
}

/** Sent when the dashboard session ended, so the sign-in form can come back. */
export const SIGNED_OUT = 'cafe:signed-out';

export async function api<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  const isForm = body instanceof FormData;
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: body === undefined || isForm ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
      cache: 'no-store',
    });
  } catch {
    throw new ApiFailure('OFFLINE', "Can't reach the cafe. Check your internet connection.");
  }
  const data = (await res.json().catch(() => null)) as unknown;
  if (res.ok) return data as T;
  const error = data as ApiError | null;
  if (error?.code === 'UNAUTHORIZED') window.dispatchEvent(new Event(SIGNED_OUT));
  throw new ApiFailure(error?.code ?? 'INTERNAL', error?.message ?? 'Something went wrong. Try again.');
}

export const get = <T,>(path: string) => api<T>('GET', path);
export const post = <T,>(path: string, body?: unknown) => api<T>('POST', path, body);
export const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong.');
