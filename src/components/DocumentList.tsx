'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, useTransition, type ReactNode } from 'react';

import { setFolder } from '@/app/library-actions';
import { attempt } from '@/lib/client/attempt';
import { useAnnouncer } from '@/components/a11y/Announcer';
import { DeleteDocument } from '@/components/DeleteDocument';
import { useMessages } from '@/lib/i18n/client';
import type { Messages } from '@/lib/i18n/messages';
import type { DocumentSummary } from '@/lib/store/types';

/**
 * One list, used by both Reading and Papers.
 *
 * Folders are flat and named by the user. Nesting was deliberately left out:
 * a tree is hard to hold in your head when you cannot see it, and a folder
 * inside a folder means remembering a path rather than a name.
 */
export function DocumentList({
  documents,
  folders,
  emptyMessage,
}: {
  documents: DocumentSummary[];
  folders: string[];
  emptyMessage: ReactNode;
}) {
  const m = useMessages();

  if (documents.length === 0) {
    return <p className="mt-6">{emptyMessage}</p>;
  }

  return (
    <ul className="mt-6 flex list-none flex-col gap-4 p-0">
      {documents.map((doc) => (
        <li
          key={doc.id}
          className="rounded-lg border border-[var(--line)] bg-[var(--paper-sunk)] p-4"
        >
          <h3 className="text-xl font-semibold" lang={doc.language ?? undefined}>
            {doc.readable ? (
              <Link
                href={`/documents/${doc.id}`}
                className="text-[var(--accent)] underline underline-offset-4"
              >
                {doc.title}
              </Link>
            ) : (
              doc.title
            )}
          </h3>

          <p className="mt-1 text-[var(--ink-soft)]">{describe(doc, m)}</p>

          <p className="mt-3 flex flex-wrap items-center gap-4">
            {doc.readable ? (
              <Link
                href={`/documents/${doc.id}`}
                className="font-semibold text-[var(--accent)] underline underline-offset-4"
              >
                {doc.spokenPosition > 0 ? m.library.resume : m.library.open}
                <span className="visually-hidden" lang={doc.language ?? undefined}>
                  {' '}
                  {doc.title}
                </span>
              </Link>
            ) : (
              <a
                href={`/papers/${doc.id}/file`}
                className="font-semibold text-[var(--accent)] underline underline-offset-4"
              >
                {m.library.download}
                <span className="visually-hidden"> {doc.title}</span>
              </a>
            )}

            <FolderControl document={doc} folders={folders} />
            <DeleteDocument id={doc.id} title={doc.title} />
          </p>
        </li>
      ))}
    </ul>
  );
}

/**
 * Written out rather than shown as "12/340", which a screen reader reads as a
 * date or a fraction depending on the engine.
 */
function describe(doc: DocumentSummary, m: Messages): string {
  const parts: string[] = [];

  if (doc.source === 'catalogue') parts.push(m.library.fromCatalogue);
  else if (doc.source === 'photo') parts.push(m.library.photographed);

  if (doc.area === 'papers') {
    parts.push(doc.readable ? m.library.keptReadable : m.library.keptNotRead);
  } else if (doc.readable) {
    parts.push(m.library.passages(doc.spokenCount));
    parts.push(
      doc.spokenPosition > 0
        ? m.library.stoppedAt(doc.spokenPosition, doc.spokenCount)
        : m.library.notStarted,
    );
  }

  if (doc.folder) parts.push(m.library.inFolder(doc.folder));

  // Trailing stops trimmed before joining: a part that already ends in one
  // would otherwise produce "cannot be spoken.. In Housing", which a screen
  // reader renders as an audible stumble.
  return `${parts.map((part) => part.replace(/\.+$/, '')).join('. ')}.`;
}

/** Move a document between folders, or out of one. */
function FolderControl({
  document: doc,
  folders,
}: {
  document: DocumentSummary;
  folders: string[];
}) {
  const m = useMessages();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(doc.folder ?? '');
  const [pending, startTransition] = useTransition();
  const { announce } = useAnnouncer();

  const inputRef = useRef<HTMLInputElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);

  // Focus moves after the render that swaps the form for the button; doing it
  // in the handler would find the button still unmounted and drop focus to the
  // top of the page.
  useEffect(() => {
    if (editing) inputRef.current?.focus();
    else if (restoreFocus.current) {
      restoreFocus.current = false;
      buttonRef.current?.focus();
    }
  }, [editing]);

  if (!editing) {
    return (
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setEditing(true)}
        className="rounded border border-[var(--line)] px-3 py-2 font-semibold"
      >
        {doc.folder ? m.library.changeFolder : m.library.putInFolder}
        <span className="visually-hidden">{m.library.forTitle(doc.title)}</span>
      </button>
    );
  }

  return (
    <span className="flex flex-wrap items-end gap-3">
      <span className="flex flex-col gap-1">
        <label htmlFor={`folder-${doc.id}`} className="font-semibold">
          {m.library.folderFor(doc.title)}
        </label>
        <input
          ref={inputRef}
          id={`folder-${doc.id}`}
          list={`folders-${doc.id}`}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder={m.library.folderPlaceholder}
          className="rounded border border-[var(--line)] bg-[var(--paper)] px-3 py-2"
        />
        {/* Existing names offered, so folders do not multiply by typo. */}
        <datalist id={`folders-${doc.id}`}>
          {folders.map((folder) => (
            <option key={folder} value={folder} />
          ))}
        </datalist>
      </span>

      <button
        type="button"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const folder = value.trim() || null;
            const result = await attempt(setFolder(doc.id, folder), m.common.noAnswer);
            if (result && !result.ok) {
              announce(result.message, 'assertive');
              return;
            }
            announce(folder ? m.library.movedTo(doc.title, folder) : m.library.takenOut(doc.title));
            restoreFocus.current = true;
            setEditing(false);
          })
        }
        className="rounded bg-[var(--accent)] px-4 py-2 font-semibold text-[var(--accent-ink)]"
      >
        {pending ? m.library.saving : m.library.saveFolder}
      </button>
      <button
        type="button"
        onClick={() => {
          restoreFocus.current = true;
          setEditing(false);
        }}
        className="rounded border border-[var(--line)] px-3 py-2 font-semibold"
      >
        {m.common.cancel}
      </button>
    </span>
  );
}
