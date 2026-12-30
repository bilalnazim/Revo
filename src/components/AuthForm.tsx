'use client';

import { useEffect, useRef, useState } from 'react';

import { signIn, signUp } from '@/lib/auth/actions';
import { attempt } from '@/lib/client/attempt';
import { useMessages } from '@/lib/i18n/client';
import { useAnnouncer } from '@/components/a11y/Announcer';
import { PasswordField } from '@/components/PasswordField';

/**
 * Sign in and create account.
 *
 * On success the server action redirects, so the only result that ever reaches
 * this component is a failure. That failure is both announced assertively and
 * given focus: someone who has tabbed to the submit button and is listening for
 * a page change would otherwise hear nothing at all.
 *
 * `autoComplete` is set precisely because it matters more here than usual --
 * it lets a password manager fill the form, which for a user typing without
 * seeing the screen removes the most error-prone step.
 */
export function AuthForm({ mode }: { mode: 'sign-in' | 'sign-up' }) {
  const m = useMessages();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const { announce } = useAnnouncer();
  const errorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  const creating = mode === 'sign-up';

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);

    setPending(true);
    setError(null);

    const result = await attempt(creating ? signUp(data) : signIn(data), m.common.noAnswer);

    // Reached only on failure; success redirects before returning.
    setPending(false);
    if (result && !result.ok) {
      setError(result.message);
      announce(result.message, 'assertive');
    }
  }

  // method="post" matters only before the page has finished loading: a form
  // with no method submits natively as GET, which put the email and password
  // into the address bar and the browser history.
  return (
    <form method="post" onSubmit={onSubmit} className="mt-8 flex max-w-md flex-col gap-6">
      {error && (
        <div
          ref={errorRef}
          tabIndex={-1}
          className="rounded border-2 border-[var(--danger)] p-4"
        >
          <h2 className="font-bold text-[var(--danger)]">
            {creating ? m.auth.notCreated : m.auth.couldNotSignIn}
          </h2>
          <p className="mt-1">{error}</p>
        </div>
      )}

      <div className="flex flex-col gap-2">
        <label htmlFor="email" className="text-lg font-semibold">
          {m.auth.email}
        </label>
        <input
          id="email"
          name="email"
          type="email"
          required
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          disabled={pending}
          className="rounded border border-[var(--line)] bg-[var(--paper-sunk)] px-3 py-3"
        />
      </div>

      <PasswordField
        autoComplete={creating ? 'new-password' : 'current-password'}
        disabled={pending}
        hint={creating ? m.auth.passwordHint : undefined}
      />

      <div>
        <button
          type="submit"
          disabled={pending}
          className="rounded bg-[var(--accent)] px-5 py-3 text-lg font-semibold text-[var(--accent-ink)] disabled:opacity-70"
        >
          {pending
            ? creating
              ? m.auth.creatingAccount
              : m.auth.signingIn
            : creating
              ? m.auth.createAccount
              : m.auth.signIn}
        </button>
      </div>
    </form>
  );
}
