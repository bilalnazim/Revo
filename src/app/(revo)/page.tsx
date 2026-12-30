import type { Metadata } from 'next';
import Link from 'next/link';

import { DocumentList } from '@/components/DocumentList';
import { getMessages } from '@/lib/i18n/server';
import { documentStore } from '@/lib/store';

// Reflects uploads and reading positions, so it is never cached.
export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const { m } = await getMessages();
  // Absolute, because the layout's '%s — Revo' template only applies to child
  // segments, and this page is in the layout's own segment.
  return { title: { absolute: `${m.titles.reading} — Revo` } };
}

/**
 * Reading: books, articles and anything else you are working through.
 *
 * Deliberately one place rather than several. Whether something was uploaded,
 * photographed or taken from the catalogue is said on each item, and items can
 * be grouped into folders -- but origin is not a separate list. Having to
 * remember which of four places a document went is a real cost when you are
 * navigating by ear.
 */
export default async function ReadingPage({
  searchParams,
}: {
  searchParams: Promise<{ folder?: string }>;
}) {
  const { folder } = await searchParams;
  const [store, { m }] = await Promise.all([documentStore(), getMessages()]);

  const [documents, folders] = await Promise.all([
    store.list('reading', folder || undefined),
    store.listFolders('reading'),
  ]);

  return (
    <>
      <h1 className="text-3xl font-bold">{m.titles.reading}</h1>
      <p className="mt-2 text-[var(--ink-soft)]">
        {folder ? m.library.countIn(documents.length, folder) : m.library.count(documents.length)}
      </p>

      {folders.length > 0 && (
        <nav aria-labelledby="folders-heading" className="mt-6">
          <h2 id="folders-heading" className="text-lg font-bold">
            {m.library.folders}
          </h2>
          <ul className="mt-2 flex list-none flex-wrap gap-4 p-0">
            <li>
              <Link
                href="/"
                aria-current={folder ? undefined : 'page'}
                className="text-[var(--accent)] underline underline-offset-4"
              >
                {m.library.everything}
              </Link>
            </li>
            {folders.map((name) => (
              <li key={name}>
                <Link
                  href={`/?folder=${encodeURIComponent(name)}`}
                  aria-current={folder === name ? 'page' : undefined}
                  className="text-[var(--accent)] underline underline-offset-4"
                >
                  {name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}

      <h2 className="visually-hidden">{m.library.items}</h2>
      {/* Photographing pages is a phone feature (see CaptureView), so a computer's
          empty library does not offer it. CSS shows exactly one sentence; the
          computer one comes first in DOM order. */}
      <DocumentList
        documents={documents}
        folders={folders}
        emptyMessage={
          <>
            <span className="desktop-only">{m.library.emptyNoCapture}</span>
            <span className="handheld-only">{m.library.empty}</span>
          </>
        }
      />

      <p className="mt-10 flex flex-wrap gap-6">
        <Link href="/explore" className="font-semibold text-[var(--accent)] underline">
          {m.nav.explore}
        </Link>
        <Link href="/upload" className="font-semibold text-[var(--accent)] underline">
          {m.library.addDocument}
        </Link>
        <Link href="/capture" className="font-semibold text-[var(--accent)] underline">
          {m.library.photographPages}
        </Link>
      </p>
    </>
  );
}
