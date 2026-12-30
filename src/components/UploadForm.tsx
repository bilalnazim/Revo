'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { uploadDocument } from '@/app/actions';
import { attempt, tooLarge } from '@/lib/client/attempt';
import { useMessages } from '@/lib/i18n/client';
import { useAnnouncer } from '@/components/a11y/Announcer';
import { useStillWorking } from '@/components/a11y/useStillWorking';

type Status =
  | { kind: 'idle' }
  | { kind: 'working' }
  | { kind: 'failed'; message: string };

/**
 * Upload.
 *
 * A plain file input, deliberately: it is keyboard operable, announced
 * correctly everywhere, and works with the file picker a user already knows.
 * Build spec section 2.5 rules out anything that depends on pointer position or
 * dragging, which is what a drop zone would be.
 *
 * Processing can take several seconds with nothing visible happening, so it is
 * narrated at each step. A failure moves focus to the message as well as
 * announcing it, so it cannot be missed by someone who has tabbed away.
 */
export function UploadForm() {
  const m = useMessages();
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const { announce } = useAnnouncer();
  const router = useRouter();
  const errorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (status.kind === 'failed') errorRef.current?.focus();
  }, [status]);

  useStillWorking(status.kind === 'working', m.upload.stillWorking);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);

    if (tooLarge(data.get('document') as File | null)) {
      setStatus({ kind: 'failed', message: m.common.tooLarge });
      announce(m.common.tooLarge, 'assertive');
      return;
    }

    setStatus({ kind: 'working' });
    announce(m.upload.started);

    const result = await attempt(uploadDocument(data), m.common.noAnswer);

    if (!result.ok) {
      setStatus({ kind: 'failed', message: result.message });
      announce(result.message, 'assertive');
      return;
    }

    // Warnings mean the document opened but something about it is worth
    // knowing -- a page that could not be read, or no headings to navigate by.
    const notes = result.warnings.length > 0 ? ` ${result.warnings.join(' ')}` : '';
    announce(m.upload.ready(result.title, result.blockCount, notes));
    router.push(`/documents/${result.id}`);
  }

  const working = status.kind === 'working';

  return (
    <form method="post" onSubmit={onSubmit} className="mt-8 flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <label htmlFor="document" className="text-lg font-semibold">
          {m.upload.fileLabel}
        </label>
        <p id="document-help" className="text-[var(--ink-soft)]">
          {m.upload.fileHelp}
        </p>
        <input
          id="document"
          name="document"
          type="file"
          required
          accept=".pdf,.png,.jpg,.jpeg,.heic,.heif,application/pdf,image/png,image/jpeg,image/heic,image/heif"
          aria-describedby="document-help"
          disabled={working}
          className="rounded border border-[var(--line)] bg-[var(--paper-sunk)] p-3"
        />
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor="targetLanguage" className="text-lg font-semibold">
          {m.upload.languageLabel}
        </label>
        <p id="language-help" className="text-[var(--ink-soft)]">
          {m.upload.languageHelp}
        </p>
        <select
          id="targetLanguage"
          name="targetLanguage"
          defaultValue=""
          aria-describedby="language-help"
          disabled={working}
          className="max-w-sm rounded border border-[var(--line)] bg-[var(--paper-sunk)] px-3 py-3"
        >
          <option value="">{m.upload.asWritten}</option>
          <option value="en">{m.languages.en}</option>
          <option value="ko">{m.languages.ko}</option>
          <option value="es">{m.languages.es}</option>
        </select>
      </div>

      <div>
        <button
          type="submit"
          disabled={working}
          className="rounded bg-[var(--accent)] px-5 py-3 text-lg font-semibold text-[var(--accent-ink)] disabled:opacity-70"
        >
          {working ? m.upload.working : m.upload.submit}
        </button>
      </div>

      {/*
        Visible status alongside the spoken announcement, for users who are
        working with magnification or residual vision rather than speech.
        aria-hidden because the Announcer has already said it -- rendering it
        into a second live region would say everything twice.
      */}
      {working && (
        <p aria-hidden="true" className="text-[var(--ink-soft)]">
          {m.upload.started}
        </p>
      )}

      {status.kind === 'failed' && (
        <div
          ref={errorRef}
          tabIndex={-1}
          className="rounded border-2 border-[var(--danger)] p-4"
        >
          <h2 className="font-bold text-[var(--danger)]">{m.upload.failed}</h2>
          <p className="mt-1">{status.message}</p>
        </div>
      )}
    </form>
  );
}
