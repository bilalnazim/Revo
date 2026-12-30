import type { Metadata } from 'next';
import Link from 'next/link';

import { DocumentList } from '@/components/DocumentList';
import { LockPapersButton } from '@/components/LockPapersButton';
import { PaperForm } from '@/components/PaperForm';
import { requirePapersAccess } from '@/lib/auth/session';
import { getMessages } from '@/lib/i18n/server';
import { MySqlDocumentStore } from '@/lib/store/mysql-store';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const { m } = await getMessages();
  return { title: m.titles.papers };
}

/**
 * Papers: the file cabinet.
 *
 * Behind a second sign-in, and the only place Revo keeps the file itself.
 * requirePapersAccess redirects to the unlock page, so the gate is real rather
 * than a label on a link.
 */
export default async function PapersPage({
  searchParams,
}: {
  searchParams: Promise<{ folder?: string }>;
}) {
  const user = await requirePapersAccess();
  const { folder } = await searchParams;
  const { m } = await getMessages();
  const store = new MySqlDocumentStore(user.id);

  const [documents, folders] = await Promise.all([
    store.list('papers', folder || undefined),
    store.listFolders('papers'),
  ]);

  return (
    <>
      <h1 className="text-3xl font-bold">{m.titles.papers}</h1>
      <p className="mt-2 text-[var(--ink-soft)]">
        {m.papers.intro}
        {m.papers.count(documents.length, folder || null)}
      </p>

      <p className="mt-3">
        <LockPapersButton />
      </p>

      {folders.length > 0 && (
        <nav aria-labelledby="paper-folders-heading" className="mt-6">
          <h2 id="paper-folders-heading" className="text-lg font-bold">
            {m.library.folders}
          </h2>
          <ul className="mt-2 flex list-none flex-wrap gap-4 p-0">
            <li>
              <Link
                href="/papers"
                aria-current={folder ? undefined : 'page'}
                className="text-[var(--accent)] underline underline-offset-4"
              >
                {m.library.everything}
              </Link>
            </li>
            {folders.map((name) => (
              <li key={name}>
                <Link
                  href={`/papers?folder=${encodeURIComponent(name)}`}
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

      <h2 className="visually-hidden">{m.papers.yours}</h2>
      <DocumentList documents={documents} folders={folders} emptyMessage={m.papers.empty} />

      <section aria-labelledby="file-heading" className="mt-12 border-t border-[var(--line)] pt-6">
        <h2 id="file-heading" className="text-xl font-bold">
          {m.papers.fileNew}
        </h2>
        <PaperForm folders={folders} />
      </section>
    </>
  );
}
