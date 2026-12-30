'use client';

import { useTransition } from 'react';

import { lockPapersNow } from '@/app/library-actions';
import { useMessages } from '@/lib/i18n/client';

/** Closes the file cabinet without waiting for the fifteen minutes to run out. */
export function LockPapersButton() {
  const m = useMessages();
  const [pending, startTransition] = useTransition();

  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => startTransition(() => void lockPapersNow())}
      className="rounded border border-[var(--line)] bg-[var(--paper-sunk)] px-4 py-3 font-semibold"
    >
      {pending ? m.papers.locking : m.papers.lockNow}
    </button>
  );
}
