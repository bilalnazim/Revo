'use client';

import { useEffect } from 'react';

import { useAnnouncer } from './Announcer';

/** How long a silence is allowed to last while something is being done. */
const REMINDER_MS = 12_000;

/**
 * Say, now and then, that a slow job is still running.
 *
 * Recognising a twenty-page scan takes the better part of a minute. A sighted
 * user sees a disabled button and a "Reading document" label the whole time;
 * a screen reader user heard "this can take a moment" once, and then nothing.
 * After twenty seconds of silence the natural conclusion is that it failed --
 * the outcome spec section 2.1 calls the worst one -- and the natural response
 * is to submit again.
 *
 * So while `active` is true, the message is repeated politely every twelve
 * seconds. Politely, so it queues behind anything else rather than
 * interrupting, and stops the moment the job ends.
 */
export function useStillWorking(active: boolean, message: string): void {
  const { announce } = useAnnouncer();

  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => announce(message), REMINDER_MS);
    return () => clearInterval(timer);
  }, [active, announce, message]);
}
