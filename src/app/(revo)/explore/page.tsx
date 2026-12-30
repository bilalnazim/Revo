import type { Metadata } from 'next';

import { ExploreList } from '@/components/ExploreList';
import { requireUser } from '@/lib/auth/session';
import { CANDIDATE_BOOKS } from '@/lib/books/catalogue';
import { listCatalogue, seedCatalogue } from '@/lib/books/catalogue-store';
import { getMessages } from '@/lib/i18n/server';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const { m } = await getMessages();
  return { title: m.titles.explore };
}

export default async function ExplorePage() {
  await requireUser();
  const { locale, m } = await getMessages();

  // Idempotent, and cheap: it keeps the shipped list and the database in step
  // without needing a separate deploy step anyone can forget.
  await seedCatalogue();
  const books = await listCatalogue();

  // The note is read aloud when browsing, so it is in the interface language.
  const korean = new Map(CANDIDATE_BOOKS.map((b) => [b.gutenbergId, b.noteKo]));
  const listed = books.map((b) => ({
    ...b,
    note: locale === 'ko' ? (korean.get(b.gutenbergId) ?? b.note) : b.note,
  }));

  return (
    <>
      <h1 className="text-3xl font-bold">{m.titles.explore}</h1>
      <p className="mt-3 text-[var(--ink-soft)]">{m.explore.intro(books.length)}</p>

      <h2 className="visually-hidden">{m.explore.theBooks}</h2>
      <ExploreList books={listed} />
    </>
  );
}
