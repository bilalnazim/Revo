/**
 * How many survey responses one address may send in an hour.
 *
 * The survey is open to anyone with the link, has no accounts, and has no
 * CAPTCHA -- a CAPTCHA is its own accessibility failure. A cap per address is
 * the mild alternative: a staff room sharing one connection can still all
 * answer, and a script cannot fill the table by itself. In memory, per
 * process, like the sign-in throttle.
 */

const WINDOW_MS = 60 * 60 * 1000;
const PER_ADDRESS = 10;

interface Count {
  n: number;
  since: number;
}

export class RateLimit {
  private readonly counts = new Map<string, Count>();
  private readonly now: () => number;
  private readonly limit: number;
  private readonly windowMs: number;

  constructor(limit = PER_ADDRESS, windowMs = WINDOW_MS, now: () => number = Date.now) {
    this.limit = limit;
    this.windowMs = windowMs;
    this.now = now;
  }

  /** Record one event; false if this one is over the limit. */
  allow(key: string): boolean {
    const now = this.now();
    const entry = this.counts.get(key);

    if (!entry || now - entry.since >= this.windowMs) {
      this.counts.set(key, { n: 1, since: now });
      return true;
    }

    entry.n++;
    if (this.counts.size > 10_000) {
      for (const [k, v] of this.counts) {
        if (now - v.since >= this.windowMs) this.counts.delete(k);
      }
    }
    return entry.n <= this.limit;
  }
}

declare global {
  var __arcSubmissions: RateLimit | undefined;
}

export function submissionLimit(): RateLimit {
  return (globalThis.__arcSubmissions ??= new RateLimit());
}

export const TOO_MANY =
  'Too many responses have been sent from this connection in the last hour, so this one ' +
  'was not recorded. Please try again later.';
