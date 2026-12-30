/**
 * Slowing down password guessing.
 *
 * Revo will sit on the open internet holding people's personal documents
 * behind a password, so an unlimited number of guesses is not acceptable. This
 * counts failed attempts per account and per address, and refuses further
 * tries for a while once either count is exceeded.
 *
 * Two deliberate choices:
 *
 *   - Only *failures* count. A user who signs in correctly is never slowed,
 *     however often, and a successful attempt clears their account's count.
 *   - The refusal is spoken and says how long to wait. A blind user who has
 *     mistyped three times is the most likely person to hit this, and "try
 *     again later" with no figure would be one more silent-ish failure.
 *
 * In memory, per process. The deployment is one process (docs/DEPLOYMENT.md),
 * so this is enough; if it ever becomes several, the counts move to a
 * `login_attempts` table and nothing else changes.
 */

const WINDOW_MS = 15 * 60 * 1000;

/** Guesses allowed against one account within the window. */
const PER_ACCOUNT = 10;

/** Guesses allowed from one address within the window, across all accounts. */
const PER_ADDRESS = 50;

interface Count {
  failures: number;
  /** When the window opened. */
  since: number;
}

export class Throttle {
  private readonly accounts = new Map<string, Count>();
  private readonly addresses = new Map<string, Count>();
  private readonly now: () => number;

  /** The clock is injectable so the tests can move time rather than wait. */
  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  /**
   * Null if an attempt may proceed, otherwise how many minutes to wait, for
   * the caller to say in the user's language. Checked before the password is
   * looked at, so a locked account costs no hashing.
   */
  refusal(account: string, address: string): number | null {
    const waitMs = Math.max(
      this.remaining(this.accounts, account, PER_ACCOUNT),
      this.remaining(this.addresses, address, PER_ADDRESS),
    );
    if (waitMs <= 0) return null;
    return Math.max(1, Math.ceil(waitMs / 60_000));
  }

  failed(account: string, address: string): void {
    this.bump(this.accounts, account);
    this.bump(this.addresses, address);
  }

  succeeded(account: string): void {
    this.accounts.delete(account);
  }

  private remaining(table: Map<string, Count>, key: string, limit: number): number {
    const entry = table.get(key);
    if (!entry) return 0;

    const age = this.now() - entry.since;
    if (age >= WINDOW_MS) {
      table.delete(key);
      return 0;
    }
    return entry.failures >= limit ? WINDOW_MS - age : 0;
  }

  private bump(table: Map<string, Count>, key: string): void {
    const entry = table.get(key);
    const now = this.now();

    if (!entry || now - entry.since >= WINDOW_MS) {
      table.set(key, { failures: 1, since: now });
    } else {
      entry.failures++;
    }

    // Keep the tables from growing without bound under a scan of many
    // addresses: drop anything whose window has closed.
    if (table.size > 10_000) {
      for (const [k, v] of table) {
        if (now - v.since >= WINDOW_MS) table.delete(k);
      }
    }
  }
}

declare global {
  var __revoThrottle: Throttle | undefined;
}

/** One throttle per process, surviving hot reloads in development. */
export function loginThrottle(): Throttle {
  return (globalThis.__revoThrottle ??= new Throttle());
}
