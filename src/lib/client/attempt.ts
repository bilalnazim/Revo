/**
 * Calling a server action from the browser, without ever failing silently.
 *
 * An action that *returns* a failure is easy: every one of ours comes back
 * with a message written to be spoken. An action that *throws* is the danger.
 * It happens when the network drops, when the server is restarting, or when
 * the request is rejected before the action runs at all -- a body over the
 * size limit, say -- and the rejection then surfaces as an unhandled promise
 * in the console, where a user who cannot see the screen will never find it.
 * Build spec section 2.1: silent failure is the worst outcome in this product.
 *
 * So every call goes through here, and a thrown error becomes the same shape
 * as a returned one, with a message that says what to do next.
 */

import { unstable_rethrow } from 'next/navigation';

export type Failure = { ok: false; message: string };

/** `noAnswer` is the sentence to speak, in the user's language (m.common.noAnswer). */
export async function attempt<T>(work: Promise<T>, noAnswer: string): Promise<T | Failure> {
  try {
    return await work;
  } catch (error) {
    // A redirect() inside the action arrives here as a thrown signal that
    // Next's own runtime must see, or a successful sign-in would announce a
    // failure while the page changed underneath it.
    unstable_rethrow(error);
    console.error('Server action failed', error);
    return { ok: false, message: noAnswer };
  }
}

/**
 * The size limit, checked before anything is sent. The server enforces the
 * same figure, but a file over the request body limit is refused by the
 * framework before the action runs, and that refusal carries no message.
 */
export const MAX_FILE_BYTES = 25 * 1024 * 1024;

export function tooLarge(file: File | null): boolean {
  return Boolean(file && file.size > MAX_FILE_BYTES);
}
