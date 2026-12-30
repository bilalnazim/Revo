'use client';

import { useEffect, useRef, useState } from 'react';

import { openResults } from '@/app/arc-actions';
import { useAnnouncer } from '@/components/a11y/Announcer';
import { PasswordField } from '@/components/PasswordField';
import { attempt } from '@/lib/client/attempt';
import { useMessages } from '@/lib/i18n/client';

export function ResultsSignInForm() {
  const m = useMessages();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const { announce } = useAnnouncer();
  const errorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);

    setPending(true);
    setError(null);

    const result = await attempt(openResults(data), m.common.noAnswer);

    setPending(false);
    if (result && !result.ok) {
      setError(result.message);
      announce(result.message, 'assertive');
    }
  }

  return (
    <form method="post" onSubmit={onSubmit} className="mt-8 flex max-w-md flex-col gap-6">
      {error && (
        <div ref={errorRef} tabIndex={-1} className="rounded border-2 border-[var(--danger)] p-4">
          <h2 className="font-bold text-[var(--danger)]">{m.survey.stayClosed}</h2>
          <p className="mt-1">{error}</p>
        </div>
      )}

      <PasswordField label={m.survey.resultsPassword} autoComplete="current-password" disabled={pending} />

      <div>
        <button
          type="submit"
          disabled={pending}
          className="rounded bg-[var(--accent)] px-5 py-3 text-lg font-semibold text-[var(--accent-ink)] disabled:opacity-70"
        >
          {pending ? m.survey.opening : m.survey.openResults}
        </button>
      </div>
    </form>
  );
}
