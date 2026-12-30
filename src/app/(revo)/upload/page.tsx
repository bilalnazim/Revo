import type { Metadata } from 'next';

import { UploadForm } from '@/components/UploadForm';
import { requireUser } from '@/lib/auth/session';
import { getMessages } from '@/lib/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const { m } = await getMessages();
  return { title: m.titles.upload };
}

export default async function UploadPage() {
  // Signed out, there is nowhere to put the document: ask for sign-in first
  // rather than let someone choose a file that can only be refused.
  await requireUser();
  const { m } = await getMessages();

  return (
    <>
      <h1 className="text-3xl font-bold">{m.titles.upload}</h1>
      <p className="mt-3 text-[var(--ink-soft)]">{m.upload.intro}</p>
      <UploadForm />
    </>
  );
}
