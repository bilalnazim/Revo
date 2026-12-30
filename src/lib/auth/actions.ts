'use server';

import { randomUUID } from 'node:crypto';
import { redirect } from 'next/navigation';

import { execute, query } from '@/lib/db/client';
import type { Messages } from '@/lib/i18n/messages';
import { getMessages } from '@/lib/i18n/server';
import { hashPassword, passwordProblem, verifyPassword } from './passwords';
import { requestAddress } from './request-address';
import { endSession, purgeExpiredSessions, startSession } from './session';
import { loginThrottle } from './throttle';

export type AuthResult = { ok: false; message: string };

/**
 * Deliberately loose. The purpose is to catch a typo before the user waits for
 * a sign-in that can never work, not to adjudicate what a valid address is --
 * every strict pattern rejects addresses that genuinely exist.
 */
function emailProblem(email: string, m: Messages): string | null {
  if (email.length === 0) return m.auth.emailEmpty;
  if (email.length > 255) return m.auth.emailTooLong;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return m.auth.emailInvalid;
  return null;
}

export async function signUp(formData: FormData): Promise<AuthResult> {
  const { m } = await getMessages();
  const email = String(formData.get('email') ?? '').trim().toLowerCase();
  const password = String(formData.get('password') ?? '');

  const rule = passwordProblem(password);
  const problem =
    emailProblem(email, m) ??
    (rule === 'too-short' ? m.auth.passwordTooShort : rule === 'too-long' ? m.auth.passwordTooLong : null);
  if (problem) return { ok: false, message: problem };

  const existing = await query<{ id: string }>('select id from users where email = ? limit 1', [
    email,
  ]);
  if (existing.length > 0) {
    return { ok: false, message: m.auth.exists };
  }

  const id = randomUUID();
  await execute('insert into users (id, email, password_hash) values (?, ?, ?)', [
    id,
    email,
    await hashPassword(password),
  ]);

  await startSession(id);
  redirect('/');
}

export async function signIn(formData: FormData): Promise<AuthResult> {
  const { m } = await getMessages();
  const email = String(formData.get('email') ?? '').trim().toLowerCase();
  const password = String(formData.get('password') ?? '');

  const throttle = loginThrottle();
  const address = await requestAddress();
  const wait = throttle.refusal(email, address);
  if (wait !== null) return { ok: false, message: m.auth.tooManyAttempts(wait) };

  const rows = await query<{ id: string; password_hash: string }>(
    'select id, password_hash from users where email = ? limit 1',
    [email],
  );

  const user = rows[0];
  // Hash even when there is no such account, so the response time does not
  // reveal which addresses are registered.
  const valid = user
    ? await verifyPassword(password, user.password_hash)
    : await verifyPassword(password, DUMMY_HASH);

  if (!user || !valid) {
    throttle.failed(email, address);
    // One message for both causes, for the same reason.
    return { ok: false, message: m.auth.noMatch };
  }

  throttle.succeeded(email);
  await purgeExpiredSessions();
  await startSession(user.id);
  redirect('/');
}

export async function signOut(): Promise<void> {
  await endSession();
  redirect('/sign-in');
}

/** A well-formed hash of a value nobody holds, used only to spend equal time. */
const DUMMY_HASH =
  'scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA==$' +
  'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==';
