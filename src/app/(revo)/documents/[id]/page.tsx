import { notFound } from 'next/navigation';

import { Reader } from '@/components/Reader';
import { TranslateDocument } from '@/components/TranslateDocument';
import { describeOutline, outlineOf, WORDS_PER_MINUTE } from '@/lib/books/structure';
import { describeWarning } from '@/lib/i18n/describe';
import { getMessages } from '@/lib/i18n/server';
import { documentStore } from '@/lib/store';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Params) {
  const { id } = await params;
  const [store, { m }] = await Promise.all([documentStore(), getMessages()]);
  const document = await store.get(id);
  return { title: document?.title ?? m.titles.notFound };
}

export default async function DocumentPage({ params }: Params) {
  const { id } = await params;
  const [store, { m }] = await Promise.all([documentStore(), getMessages()]);
  const document = await store.get(id);
  if (!document) notFound();

  // Computed on the server so the reader can offer to skip past a title page,
  // a contents listing and a translator's preface -- which on a book can be an
  // hour of audio before the first line of the story.
  const outline = outlineOf(document.blocks, WORDS_PER_MINUTE, m);
  const summary = describeOutline(outline, document.title, m);

  return (
    <>
      <h1 className="text-3xl font-bold" lang={document.language ?? undefined}>
        {document.title}
      </h1>
      <p className="mt-2 text-[var(--ink-soft)]">
        {m.reader.pagesAndPassages(document.pageCount, document.spokenCount)}
      </p>

      {document.warnings.length > 0 && (
        <section
          aria-labelledby="warnings-heading"
          className="mt-6 rounded border-2 border-[var(--current-edge)] p-4"
        >
          <h2 id="warnings-heading" className="font-bold">
            {m.reader.notes}
          </h2>
          <ul className="mt-2 flex list-disc flex-col gap-1 pl-6">
            {document.warnings.map((warning, i) => (
              <li key={i}>{describeWarning(warning, m)}</li>
            ))}
          </ul>
        </section>
      )}

      {outline.sections.length > 0 && (
        <p className="mt-4">{summary}</p>
      )}

      <div className="mt-8">
        <Reader document={document} outline={outline} summary={summary} />
      </div>

      <TranslateDocument id={document.id} language={document.language} />

      {/*
        Build spec section 6: log which providers receive content and state it
        plainly in the interface. Placed after the reader, since it is reference
        rather than something to step over on the way to the controls.
      */}
      <section aria-labelledby="privacy-heading" className="mt-12 border-t border-[var(--line)] pt-6">
        <h2 id="privacy-heading" className="text-xl font-bold">
          {m.reader.howRead}
        </h2>
        <ul className="mt-3 flex list-none flex-col gap-2 p-0">
          {document.provenance.map((provider) => (
            <li key={provider.id}>
              <strong>{provider.displayName}</strong>
              {provider.processingLocation === 'third-party'
                ? m.reader.sentTo(provider.operator ?? m.reader.aThirdParty)
                : provider.processingLocation === 'our-server'
                  ? m.reader.onServer
                  : m.reader.onDevice}
            </li>
          ))}
          <li>{m.reader.speechLocal}</li>
        </ul>
        <p className="mt-3 text-[var(--ink-soft)]">
          {/* Said of how this document reached Revo: a library book was never
              uploaded. Judged by provenance, so a translated copy of a book
              still counts as one. */}
          {document.provenance.some((p) => p.id === 'project-gutenberg')
            ? m.reader.libraryBookNote
            : document.source === 'photo'
              ? m.reader.photosNotKept
              : m.reader.fileNotKept}
        </p>
      </section>
    </>
  );
}
