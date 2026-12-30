/**
 * Who may see the results.
 *
 * Spec section 7: no account system. The aggregate view and the export still
 * cannot be public -- the free-text answers are the sensitive part of a
 * survey -- so they sit behind one shared password, set in the environment,
 * and a signed cookie that lasts a working day. There is nothing to
 * enumerate and nothing to reset; changing the password changes the
 * environment.
 */

import { createHmac, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';

const COOKIE = 'arc_results';
const HOURS = 8;

function secret(): string | null {
  const value = process.env.ARC_RESULTS_PASSWORD;
  return value && value.length > 0 ? value : null;
}

/** Results are switched off entirely until a password is configured. */
export function resultsConfigured(): boolean {
  return secret() !== null;
}

function token(expires: number): string {
  const mac = createHmac('sha256', secret() ?? '').update(String(expires)).digest('base64url');
  return `${expires}.${mac}`;
}

export function passwordMatches(candidate: string): boolean {
  const expected = secret();
  if (!expected) return false;
  const a = Buffer.from(candidate);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function grantResultsAccess(): Promise<void> {
  const expires = Date.now() + HOURS * 60 * 60 * 1000;
  const store = await cookies();
  store.set(COOKIE, token(expires), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/arc/results',
    expires: new Date(expires),
  });
}

export async function revokeResultsAccess(): Promise<void> {
  const store = await cookies();
  store.delete({ name: COOKIE, path: '/arc/results' });
}

export async function hasResultsAccess(): Promise<boolean> {
  if (!secret()) return false;
  const store = await cookies();
  const value = store.get(COOKIE)?.value;
  if (!value) return false;

  const [expiresText] = value.split('.');
  const expires = Number(expiresText);
  if (!Number.isFinite(expires) || expires < Date.now()) return false;

  const a = Buffer.from(value);
  const b = Buffer.from(token(expires));
  return a.length === b.length && timingSafeEqual(a, b);
}
