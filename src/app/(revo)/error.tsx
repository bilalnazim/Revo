'use client';

import Link from 'next/link';
import { useEffect, useRef } from 'react';

import { useMessages } from '@/lib/i18n/client';

/**
 * Something went wrong while building a page.
 *
 * The one failure the forms cannot catch: the database unreachable while a
 * page renders, say. Next's default for this is a page with no live region
 * and nothing focused, which to a screen reader user is a page change with no
 * explanation. This one says what happened, takes focus, and offers the two
 * things that can help.
 */
export default function RevoError({ retry }: { error: Error; retry: () => void }) {
  const m = useMessages();
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    heading.current?.focus();
  }, []);

  return (
    <div role="alert" className="rounded border-2 border-[var(--danger)] p-4">
      <h1 ref={heading} tabIndex={-1} className="text-2xl font-bold text-[var(--danger)]">
        {m.errorPage.heading}
      </h1>
      <p className="mt-2">{m.errorPage.body}</p>
      <p className="mt-4 flex flex-wrap gap-4">
        <button
          type="button"
          onClick={retry}
          className="rounded bg-[var(--accent)] px-5 py-3 font-semibold text-[var(--accent-ink)]"
        >
          {m.errorPage.retry}
        </button>
        <Link href="/" className="rounded border border-[var(--line)] px-5 py-3 font-semibold">
          {m.errorPage.goHome}
        </Link>
      </p>
    </div>
  );
}
