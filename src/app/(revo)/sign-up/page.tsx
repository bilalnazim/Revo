import type { Metadata } from 'next';
import Link from 'next/link';

import { AuthForm } from '@/components/AuthForm';
import { getMessages } from '@/lib/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const { m } = await getMessages();
  return { title: m.titles.signUp };
}

export default async function SignUpPage() {
  const { m } = await getMessages();

  return (
    <>
      <h1 className="text-3xl font-bold">{m.titles.signUp}</h1>
      <p className="mt-3 text-[var(--ink-soft)]">{m.auth.signUpIntro}</p>
      <AuthForm mode="sign-up" />
      <p className="mt-8">
        {m.auth.haveAccount}{' '}
        <Link href="/sign-in" className="font-semibold text-[var(--accent)] underline">
          {m.auth.signIn}
        </Link>
        .
      </p>
    </>
  );
}
