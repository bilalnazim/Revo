import { headers } from 'next/headers';

/**
 * The address a request came from, for throttling password guesses.
 *
 * Behind Caddy that is the first entry of X-Forwarded-For. Without a proxy
 * there is nothing to read and every request shares one bucket, which only
 * matters in a deployment shape this project does not use.
 *
 * Not in a 'use server' file on purpose: every export of one of those becomes
 * an action the browser can call, and this is not that.
 */
export async function requestAddress(): Promise<string> {
  const list = await headers();
  const forwarded = list.get('x-forwarded-for');
  return forwarded?.split(',')[0]?.trim() || list.get('x-real-ip') || 'unknown';
}
