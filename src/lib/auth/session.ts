/**
 * Sessions.
 *
 * Opaque server-side rows rather than signed tokens, so that signing out
 * genuinely revokes access instead of relying on a cookie being discarded. The
 * database stores only a SHA-256 of the cookie value, so a leaked backup
 * contains no usable sessions.
 */

import { createHash, randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { execute, query } from '@/lib/db/client';

const COOKIE = 'revo_session';
const LIFETIME_DAYS = 30;

/**
 * How long the file cabinet stays open after a second sign-in.
 *
 * Short on purpose. Papers are certificates and contracts, and the point of the
 * lock is that walking away from an unlocked device does not leave them open.
 * Long enough to file a few things; short enough that it is not effectively off.
 */
const PAPERS_UNLOCK_MINUTES = 15;

export interface SessionUser {
  id: string;
  email: string;
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * Issue a session and set the cookie. Only callable from a Server Action or
 * Route Handler -- Next does not allow a Server Component to set cookies.
 */
export async function startSession(userId: string): Promise<void> {
  const token = randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + LIFETIME_DAYS * 24 * 60 * 60 * 1000);

  // Expiry is computed by the database, not here. Storing a UTC datetime and
  // then comparing it against the server's now() silently misbehaves whenever
  // the database is not running in UTC; letting one clock decide both sides
  // removes the question. The Date above is only for the browser's cookie.
  await execute(
    `insert into sessions (token_hash, user_id, expires_at)
     values (?, ?, date_add(now(), interval ${LIFETIME_DAYS} day))`,
    [hashToken(token), userId],
  );

  const store = await cookies();
  store.set(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    expires,
  });
}

export async function endSession(): Promise<void> {
  const store = await cookies();
  const token = store.get(COOKIE)?.value;

  if (token) {
    await execute('delete from sessions where token_hash = ?', [hashToken(token)]);
  }
  store.delete(COOKIE);
}

/** The signed-in user, or null. Safe to call from a Server Component. */
export async function getCurrentUser(): Promise<SessionUser | null> {
  const store = await cookies();
  const token = store.get(COOKIE)?.value;
  if (!token) return null;

  const rows = await query<{ id: string; email: string }>(
    `select u.id, u.email
       from sessions s
       join users u on u.id = s.user_id
      where s.token_hash = ? and s.expires_at > now()
      limit 1`,
    [hashToken(token)],
  );

  return rows[0] ?? null;
}

/**
 * The signed-in user, or a redirect to sign in. Every page and action that
 * touches a document goes through this -- it is what makes "documents belong to
 * the uploading user only" (spec section 6) true rather than intended.
 */
export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect('/sign-in');
  return user;
}

/**
 * Open the file cabinet for this session, after the password has been checked
 * again. Recorded on the session rather than the account, so it does not follow
 * the user to another device and does not survive signing out.
 */
export async function unlockPapers(): Promise<void> {
  const store = await cookies();
  const token = store.get(COOKIE)?.value;
  if (!token) return;

  await execute(
    `update sessions
        set papers_unlocked_until = date_add(now(), interval ${PAPERS_UNLOCK_MINUTES} minute)
      where token_hash = ?`,
    [hashToken(token)],
  );
}

export async function lockPapers(): Promise<void> {
  const store = await cookies();
  const token = store.get(COOKIE)?.value;
  if (!token) return;

  await execute('update sessions set papers_unlocked_until = null where token_hash = ?', [
    hashToken(token),
  ]);
}

export async function isPapersUnlocked(): Promise<boolean> {
  const store = await cookies();
  const token = store.get(COOKIE)?.value;
  if (!token) return false;

  const rows = await query<{ open: number }>(
    `select (papers_unlocked_until is not null and papers_unlocked_until > now()) as open
       from sessions where token_hash = ? limit 1`,
    [hashToken(token)],
  );

  return Boolean(rows[0]?.open);
}

/**
 * Signed in, and the file cabinet open. Every page and action touching a paper
 * goes through this, so the second sign-in is a real gate rather than a label
 * on a link.
 */
export async function requirePapersAccess(): Promise<SessionUser> {
  const user = await requireUser();
  if (!(await isPapersUnlocked())) redirect('/papers/unlock');
  return user;
}

/** Housekeeping, called opportunistically on sign-in. */
export async function purgeExpiredSessions(): Promise<void> {
  await execute('delete from sessions where expires_at <= now()');
}
