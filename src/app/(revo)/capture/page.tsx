import type { Metadata } from 'next';

import { CaptureView } from '@/components/CaptureView';
import { requireUser } from '@/lib/auth/session';
import { getMessages } from '@/lib/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const { m } = await getMessages();
  return { title: m.titles.capture };
}

export default async function CapturePage() {
  await requireUser();
  return <CaptureView />;
}
