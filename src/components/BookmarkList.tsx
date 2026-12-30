'use client';

import { useEffect, useRef, useState } from 'react';

import type { Block } from '@/lib/documents/types';
import { useMessages } from '@/lib/i18n/client';
import type { Bookmark } from '@/lib/store/types';

/**
 * Bookmarks.
 *
 * Naming happens in an inline form rather than a browser prompt: focus moves to
 * a labelled text field, and returns to the button that opened it once the work
 * is done, so a keyboard or screen reader user never loses their place.
 */
export function BookmarkList({
  bookmarks,
  blocks,
  currentPassage,
  onAdd,
  onDelete,
  onJump,
}: {
  bookmarks: Bookmark[];
  blocks: Block[];
  currentPassage: number;
  onAdd: (name: string) => Promise<void>;
  onDelete: (bookmark: Bookmark) => Promise<void>;
  onJump: (bookmark: Bookmark) => void;
}) {
  const m = useMessages();
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);

  // Focus has to move after the render that swaps the form for the button, not
  // during the handler that asks for the swap: at that moment the button is
  // still unmounted, the ref is null, and focus silently falls back to the top
  // of the page -- leaving a keyboard or screen reader user to tab all the way
  // back to where they were.
  const restoreFocus = useRef(false);

  useEffect(() => {
    if (naming) {
      inputRef.current?.focus();
    } else if (restoreFocus.current) {
      restoreFocus.current = false;
      addRef.current?.focus();
    }
  }, [naming]);

  function open() {
    setName(m.bookmarks.defaultName(currentPassage));
    setNaming(true);
  }

  function close() {
    restoreFocus.current = true;
    setNaming(false);
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    await onAdd(name);
    setSaving(false);
    close();
  }

  return (
    <section aria-labelledby="bookmarks-heading" className="mb-8">
      <h2 id="bookmarks-heading" className="text-xl font-bold">
        {m.bookmarks.heading}
      </h2>

      {naming ? (
        <form method="post" onSubmit={save} className="mt-3 flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="bookmark-name" className="font-semibold">
              {m.bookmarks.name}
            </label>
            <input
              ref={inputRef}
              id="bookmark-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="rounded border border-[var(--line)] bg-[var(--paper-sunk)] px-3 py-2"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="rounded bg-[var(--accent)] px-4 py-3 font-semibold text-[var(--accent-ink)]"
          >
            {saving ? m.bookmarks.saving : m.bookmarks.save}
          </button>
          <button
            type="button"
            onClick={close}
            className="rounded border border-[var(--line)] px-4 py-3 font-semibold"
          >
            {m.common.cancel}
          </button>
        </form>
      ) : (
        <button
          ref={addRef}
          type="button"
          onClick={open}
          className="mt-3 rounded border border-[var(--line)] bg-[var(--paper-sunk)] px-4 py-3 font-semibold"
        >
          {m.bookmarks.add}
        </button>
      )}

      {bookmarks.length === 0 ? (
        <p className="mt-3 text-[var(--ink-soft)]">{m.bookmarks.none}</p>
      ) : (
        <ul className="mt-4 flex list-none flex-col gap-3 p-0">
          {bookmarks.map((bookmark) => {
            const block = blocks[bookmark.blockIndex];
            const preview = block?.text.slice(0, 80) ?? '';
            return (
              <li key={bookmark.id} className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onJump(bookmark)}
                  className="text-left font-semibold text-[var(--accent)] underline underline-offset-4"
                >
                  {bookmark.name}
                  {/* Enough of the passage to recognise it, for speech only, in its own language. */}
                  <span className="visually-hidden" lang={block?.lang}>
                    {m.bookmarks.begins(preview)}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void onDelete(bookmark)}
                  className="rounded border border-[var(--line)] px-3 py-2"
                >
                  {m.bookmarks.remove}
                  <span className="visually-hidden">{m.bookmarks.removeHint(bookmark.name)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
