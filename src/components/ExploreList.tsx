'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { addBookToLibrary } from '@/app/library-actions';
import { useAnnouncer } from '@/components/a11y/Announcer';
import { useStillWorking } from '@/components/a11y/useStillWorking';
import { attempt } from '@/lib/client/attempt';
import { useMessages } from '@/lib/i18n/client';

export interface ExploreBook {
  gutenbergId: number;
  title: string;
  author: string;
  /** Already in the interface language. */
  note: string;
}

/**
 * The catalogue.
 *
 * Each book's note is read as part of the button's name, so someone moving
 * through the list by keyboard or screen reader hears why the book is here
 * without having to open it first. Adding a book downloads its text on the
 * server, which takes a moment on a long one, so that wait is narrated.
 */
export function ExploreList({ books }: { books: ExploreBook[] }) {
  const m = useMessages();
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { announce } = useAnnouncer();
  const router = useRouter();

  useStillWorking(busy !== null, m.explore.stillWorking);

  async function add(book: ExploreBook) {
    setBusy(book.gutenbergId);
    setError(null);
    announce(m.explore.gettingTitle(book.title));

    const result = await attempt(addBookToLibrary(book.gutenbergId), m.common.noAnswer);
    setBusy(null);

    if (!result.ok) {
      setError(result.message);
      announce(result.message, 'assertive');
      return;
    }

    announce(m.explore.added(book.title));
    router.push(`/documents/${result.id}`);
  }

  return (
    <>
      {error && (
        <div role="alert" className="mt-6 rounded border-2 border-[var(--danger)] p-4">
          <h2 className="font-bold text-[var(--danger)]">{m.explore.notAdded}</h2>
          <p className="mt-1">{error}</p>
        </div>
      )}

      <ul className="mt-6 flex list-none flex-col gap-4 p-0">
        {books.map((book) => (
          <li
            key={book.gutenbergId}
            className="rounded-lg border border-[var(--line)] bg-[var(--paper-sunk)] p-4"
          >
            <h3 className="text-xl font-semibold" lang="en">
              {book.title}
            </h3>
            <p className="mt-1" lang="en">
              {book.author}
            </p>
            <p className="mt-1 text-[var(--ink-soft)]">{book.note}</p>

            <p className="mt-3">
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void add(book)}
                className="rounded bg-[var(--accent)] px-5 py-3 font-semibold text-[var(--accent-ink)] disabled:opacity-70"
              >
                {busy === book.gutenbergId ? m.explore.getting : m.explore.add}
                <span className="visually-hidden">
                  {m.explore.byAuthor(book.title, book.author, book.note)}
                </span>
              </button>
            </p>
          </li>
        ))}
      </ul>
    </>
  );
}
