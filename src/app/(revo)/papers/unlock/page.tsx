import type { Metadata } from 'next';

import { UnlockPapersForm } from '@/components/UnlockPapersForm';
import { requireUser } from '@/lib/auth/session';
import { getMessages } from '@/lib/i18n/server';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const { m } = await getMessages();
  return { title: m.titles.unlock };
}

export default async function UnlockPage() {
  await requireUser();
  const { m } = await getMessages();

  return (
    <>
      <h1 className="text-3xl font-bold">{m.titles.unlock}</h1>
      <p className="mt-3 text-[var(--ink-soft)]">{m.papers.unlockIntro}</p>
      <UnlockPapersForm />
    </>
  );
}
