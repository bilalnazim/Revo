'use client';

import { useTransition } from 'react';

import { signOut } from '@/lib/auth/actions';
import { useMessages } from '@/lib/i18n/client';

/**
 * A form-submitting button rather than a link, because signing out changes
 * state on the server. The signed-in address is part of the accessible name, so
 * a user can confirm which account they are in without it being read aloud on
 * every page visit.
 */
export function SignOutButton({ email }: { email: string }) {
  const m = useMessages();
  const [pending, startTransition] = useTransition();

  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => startTransition(() => void signOut())}
      className="underline-offset-4 hover:underline"
    >
      {pending ? m.nav.signingOut : m.nav.signOut}
      <span className="visually-hidden">{m.nav.signedInAs(email)}</span>
    </button>
  );
}
