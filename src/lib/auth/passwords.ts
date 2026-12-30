/**
 * Password hashing with scrypt.
 *
 * scrypt is in Node's standard library, so there is no native module to build
 * and nothing to keep patched -- worth something on a project that has to be
 * deployable and maintainable by whoever picks it up next.
 *
 * The cost parameters are stored alongside each hash, so they can be raised
 * later without invalidating existing passwords: an old hash still verifies
 * against the parameters it was made with.
 */

import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';
import { promisify } from 'node:util';

// promisify resolves to the overload without options, which is the one we do
// not want: the cost parameters are the entire point.
const scryptAsync = promisify(scrypt) as (
  password: string,
  salt: Buffer,
  keylen: number,
  options: ScryptOptions,
) => Promise<Buffer>;

/** Memory use is 128 * N * r bytes, about 16 MB here. */
const N = 16384;
const R = 8;
const P = 1;
const KEY_LENGTH = 64;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scryptAsync(password.normalize('NFKC'), salt, KEY_LENGTH, {
    N,
    r: R,
    p: P,
  });

  return ['scrypt', N, R, P, salt.toString('base64'), key.toString('base64')].join('$');
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;

  const [, n, r, p, saltB64, keyB64] = parts;
  const salt = Buffer.from(saltB64, 'base64');
  const expected = Buffer.from(keyB64, 'base64');

  let actual: Buffer;
  try {
    actual = await scryptAsync(password.normalize('NFKC'), salt, expected.length, {
      N: Number(n),
      r: Number(r),
      p: Number(p),
    });
  } catch {
    return false;
  }

  // Constant time: a length check first, because timingSafeEqual throws on a
  // mismatch and that throw would itself leak the length.
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

/**
 * Deliberately permissive. Length is the property that matters, and rules about
 * symbols and mixed case mostly produce passwords that are harder to type and
 * no harder to guess -- a real cost for someone typing without seeing the
 * screen, or using speech input.
 */
/** Which rule a new password breaks; the caller speaks it in the user's language. */
export function passwordProblem(password: string): 'too-short' | 'too-long' | null {
  if (password.length < 10) return 'too-short';
  if (password.length > 200) return 'too-long';
  return null;
}
