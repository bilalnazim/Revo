'use client';

import { useEffect, useRef, useState } from 'react';

import { unlockPapersWithPassword } from '@/app/library-actions';
import { useAnnouncer } from '@/components/a11y/Announcer';
import { PasswordField } from '@/components/PasswordField';
import { attempt } from '@/lib/client/attempt';
import { useMessages } from '@/lib/i18n/client';

/**
 * The second sign-in that opens the file cabinet.
 *
 * Only a failure ever reaches this component; success redirects on the server.
 * The failure is announced assertively and given focus, because someone who has
 * tabbed to the button and is waiting for the page to change would otherwise
 * hear nothing at all.
 */
export function UnlockPapersForm() {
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

    const result = await attempt(unlockPapersWithPassword(data), m.common.noAnswer);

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
          <h2 className="font-bold text-[var(--danger)]">{m.papers.stillLocked}</h2>
          <p className="mt-1">{error}</p>
        </div>
      )}

      <PasswordField label={m.auth.yourPassword} autoComplete="current-password" disabled={pending} />

      <div>
        <button
          type="submit"
          disabled={pending}
          className="rounded bg-[var(--accent)] px-5 py-3 text-lg font-semibold text-[var(--accent-ink)] disabled:opacity-70"
        >
          {pending ? m.papers.unlocking : m.papers.unlock}
        </button>
      </div>
    </form>
  );
}
