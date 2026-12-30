'use client';

import { useEffect, useRef } from 'react';

import { useMessages } from '@/lib/i18n/client';

/** See (revo)/error.tsx: a failure that can be heard, with a way forward. */
export default function ArcError({ retry }: { error: Error; retry: () => void }) {
  const m = useMessages();
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    heading.current?.focus();
  }, []);

  return (
    <div role="alert" className="rounded border-2 border-[var(--danger)] p-4">
      <h1 ref={heading} tabIndex={-1} className="text-2xl font-bold text-[var(--danger)]">
        {m.errorPage.surveyHeading}
      </h1>
      <p className="mt-2">{m.errorPage.surveyBody}</p>
      <p className="mt-4">
        <button
          type="button"
          onClick={retry}
          className="rounded bg-[var(--accent)] px-5 py-3 font-semibold text-[var(--accent-ink)]"
        >
          {m.errorPage.retry}
        </button>
      </p>
    </div>
  );
}
