import type { Metadata } from 'next';
import Link from 'next/link';

import { AuthForm } from '@/components/AuthForm';
import { getMessages } from '@/lib/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const { m } = await getMessages();
  return { title: m.titles.signIn };
}

export default async function SignInPage() {
  const { m } = await getMessages();

  return (
    <>
      <h1 className="text-3xl font-bold">{m.titles.signIn}</h1>
      <AuthForm mode="sign-in" />
      <p className="mt-8">
        {m.auth.noAccount}{' '}
        <Link href="/sign-up" className="font-semibold text-[var(--accent)] underline">
          {m.auth.createOne}
        </Link>
        .
      </p>
    </>
  );
}
