'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { filePaper } from '@/app/library-actions';
import { attempt, tooLarge } from '@/lib/client/attempt';
import { useMessages } from '@/lib/i18n/client';
import { useAnnouncer } from '@/components/a11y/Announcer';
import { useStillWorking } from '@/components/a11y/useStillWorking';

/**
 * Filing a paper.
 *
 * The one form in Revo where the file itself is kept: a locker that discards
 * what you put in it is not a locker.
 *
 * Reading it aloud is opt-in, and the reason is stated on the form rather than
 * buried. A contract or a certificate carries names, addresses and account
 * numbers, and having it read means sending all of that to Google -- a very
 * different act from doing the same to a novel. Left off, the paper is stored
 * and nothing about it leaves this server.
 */
export function PaperForm({ folders }: { folders: string[] }) {
  const m = useMessages();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const { announce } = useAnnouncer();
  const router = useRouter();
  const errorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  useStillWorking(pending, m.papers.stillWorking);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);

    if (tooLarge(data.get('document') as File | null)) {
      setError(m.common.tooLarge);
      announce(m.common.tooLarge, 'assertive');
      return;
    }

    setPending(true);
    setError(null);
    announce(m.papers.started);

    const result = await attempt(filePaper(data), m.common.noAnswer);
    setPending(false);

    if (!result.ok) {
      setError(result.message);
      announce(result.message, 'assertive');
      return;
    }

    announce(m.papers.filed);
    form.reset();
    router.refresh();
  }

  return (
    <form method="post" onSubmit={onSubmit} className="mt-6 flex flex-col gap-6">
      {error && (
        <div ref={errorRef} tabIndex={-1} className="rounded border-2 border-[var(--danger)] p-4">
          <h2 className="font-bold text-[var(--danger)]">{m.papers.notFiled}</h2>
          <p className="mt-1">{error}</p>
        </div>
      )}

      <div className="flex flex-col gap-2">
        <label htmlFor="paper-title" className="text-lg font-semibold">
          {m.papers.whatIs}
        </label>
        <p id="title-help" className="text-[var(--ink-soft)]">
          {m.papers.whatIsHelp}
        </p>
        <input
          id="paper-title"
          name="title"
          type="text"
          required
          aria-describedby="title-help"
          disabled={pending}
          className="max-w-lg rounded border border-[var(--line)] bg-[var(--paper-sunk)] px-3 py-3"
        />
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor="paper-file" className="text-lg font-semibold">
          {m.papers.theFile}
        </label>
        <input
          id="paper-file"
          name="document"
          type="file"
          required
          disabled={pending}
          className="rounded border border-[var(--line)] bg-[var(--paper-sunk)] p-3"
        />
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor="paper-folder" className="text-lg font-semibold">
          {m.papers.folder}
        </label>
        <input
          id="paper-folder"
          name="folder"
          type="text"
          list="paper-folders"
          placeholder={m.library.folderPlaceholder}
          disabled={pending}
          className="max-w-sm rounded border border-[var(--line)] bg-[var(--paper-sunk)] px-3 py-3"
        />
        <datalist id="paper-folders">
          {folders.map((folder) => (
            <option key={folder} value={folder} />
          ))}
        </datalist>
      </div>

      <fieldset className="rounded border border-[var(--line)] p-4">
        <legend className="px-2 font-semibold">{m.papers.readAloud}</legend>
        <p id="read-help" className="text-[var(--ink-soft)]">
          {m.papers.readAloudHelp}
        </p>
        <label className="mt-3 flex items-center gap-3">
          <input
            type="checkbox"
            name="readAloud"
            value="yes"
            aria-describedby="read-help"
            disabled={pending}
            className="h-6 w-6"
          />
          <span>{m.papers.readAloudLabel}</span>
        </label>
      </fieldset>

      <div>
        <button
          type="submit"
          disabled={pending}
          className="rounded bg-[var(--accent)] px-5 py-3 text-lg font-semibold text-[var(--accent-ink)] disabled:opacity-70"
        >
          {pending ? m.papers.filing : m.papers.submit}
        </button>
      </div>
    </form>
  );
}
