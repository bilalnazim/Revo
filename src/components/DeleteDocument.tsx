'use client';

import { useEffect, useRef, useState, useTransition } from 'react';

import { deleteDocument } from '@/app/actions';
import { attempt } from '@/lib/client/attempt';
import { useAnnouncer } from '@/components/a11y/Announcer';
import { useMessages } from '@/lib/i18n/client';

/**
 * Deletion, in two steps.
 *
 * Destructive and irreversible, so it asks first. The confirmation is inline
 * rather than a dialog: focus moves to the confirm button, which both tells a
 * screen reader user what is being asked and puts the answer under their hands.
 * When it completes, focus returns to the main region -- the element it was on
 * has just been removed, and focus left on a detached node silently falls back
 * to the top of the page.
 */
export function DeleteDocument({ id, title }: { id: string; title: string }) {
  const m = useMessages();
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  const { announce } = useAnnouncer();
  const confirmRef = useRef<HTMLButtonElement>(null);
  const deleteRef = useRef<HTMLButtonElement>(null);
  // Set when the user backs out, so focus goes back to where they started
  // rather than to the top of the page: the Cancel button they pressed has
  // just been removed.
  const cancelled = useRef(false);

  useEffect(() => {
    if (confirming) {
      confirmRef.current?.focus();
    } else if (cancelled.current) {
      cancelled.current = false;
      deleteRef.current?.focus();
    }
  }, [confirming]);

  if (!confirming) {
    return (
      <button
        ref={deleteRef}
        type="button"
        onClick={() => setConfirming(true)}
        className="rounded border border-[var(--line)] px-3 py-2 font-semibold"
      >
        {m.library.delete}
        <span className="visually-hidden"> {title}</span>
      </button>
    );
  }

  return (
    <span className="flex flex-wrap items-center gap-3">
      <span aria-hidden="true">{m.library.deletePermanently}</span>
      <button
        ref={confirmRef}
        type="button"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await attempt(deleteDocument(id), m.common.noAnswer);
            if (result && !result.ok) {
              announce(result.message, 'assertive');
              return;
            }
            announce(m.library.deleted(title));
            document.getElementById('main')?.focus();
          })
        }
        className="rounded bg-[var(--danger)] px-3 py-2 font-semibold text-white"
      >
        {pending ? m.library.deleting : m.library.yesDelete}
        <span className="visually-hidden">{m.library.yesDeleteHint(title)}</span>
      </button>
      <button
        type="button"
        onClick={() => {
          cancelled.current = true;
          setConfirming(false);
        }}
        className="rounded border border-[var(--line)] px-3 py-2 font-semibold"
      >
        {m.common.cancel}
        <span className="visually-hidden">{m.library.cancelDeleting(title)}</span>
      </button>
    </span>
  );
}
