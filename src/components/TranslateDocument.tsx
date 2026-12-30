'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { translateExistingDocument } from '@/app/actions';
import { useAnnouncer } from '@/components/a11y/Announcer';
import { useStillWorking } from '@/components/a11y/useStillWorking';
import { attempt } from '@/lib/client/attempt';
import type { Language } from '@/lib/documents/language';
import { useMessages } from '@/lib/i18n/client';
import { targetsFor } from '@/lib/translation/types';

const ALL: Language[] = ['ko', 'en', 'es'];

/**
 * Translate this document into another language, as a new copy.
 *
 * The languages offered are the ones the document can actually be translated
 * into from what it is in; a Korean document is offered English, not Korean.
 * Translating a book takes a while, so the wait is narrated.
 */
export function TranslateDocument({ id, language }: { id: string; language: string | null }) {
  const m = useMessages();
  const { announce } = useAnnouncer();
  const router = useRouter();

  const from = (language ?? '').split('-')[0];
  const targets = ALL.includes(from as Language) ? targetsFor(from as Language) : ALL;

  const [target, setTarget] = useState<Language>(targets[0]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const errorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  useStillWorking(pending, m.translate.stillWorking);

  if (targets.length === 0) return null;

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    announce(m.translate.started);

    const result = await attempt(translateExistingDocument(id, target), m.common.noAnswer);
    setPending(false);

    if (!result.ok) {
      setError(result.message);
      announce(result.message, 'assertive');
      return;
    }

    announce(m.translate.done(result.title));
    router.push(`/documents/${result.id}`);
  }

  return (
    <section aria-labelledby="translate-heading" className="mt-12 border-t border-[var(--line)] pt-6">
      <h2 id="translate-heading" className="text-xl font-bold">
        {m.translate.heading}
      </h2>
      <p className="mt-2 text-[var(--ink-soft)]">{m.translate.intro}</p>

      {error && (
        <div ref={errorRef} tabIndex={-1} className="mt-4 rounded border-2 border-[var(--danger)] p-4">
          <h3 className="font-bold text-[var(--danger)]">{m.translate.failed}</h3>
          <p className="mt-1">{error}</p>
        </div>
      )}

      <form method="post" onSubmit={onSubmit} className="mt-4 flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor="translate-target" className="font-semibold">
            {m.translate.into}
          </label>
          <select
            id="translate-target"
            value={target}
            onChange={(event) => setTarget(event.target.value as Language)}
            disabled={pending}
            className="rounded border border-[var(--line)] bg-[var(--paper-sunk)] px-3 py-2"
          >
            {targets.map((code) => (
              <option key={code} value={code}>
                {m.languages[code]}
              </option>
            ))}
          </select>
        </div>
        <button
          type="submit"
          disabled={pending}
          className="rounded bg-[var(--accent)] px-5 py-3 font-semibold text-[var(--accent-ink)] disabled:opacity-70"
        >
          {pending ? m.translate.working : m.translate.button}
        </button>
      </form>
    </section>
  );
}
