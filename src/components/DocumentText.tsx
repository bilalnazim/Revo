'use client';

import { useEffect, useRef } from 'react';

import type { Block } from '@/lib/documents/types';
import { useMessages } from '@/lib/i18n/client';

/**
 * The document, as semantic HTML.
 *
 * This is not decoration alongside the audio. It is the document, marked up so
 * that a screen reader user can navigate it with the commands they already know
 * -- jump by heading, read the next paragraph, search the text -- entirely
 * independently of Revo's own playback. Build spec section 5 rules out a canvas
 * or custom-rendered text view for exactly this reason.
 *
 * The current passage is marked with aria-current but never given focus.
 * Focusing it would make the screen reader read it aloud at the same moment the
 * speech provider does.
 */
export function DocumentText({
  blocks,
  currentIndex,
}: {
  blocks: Block[];
  currentIndex: number;
}) {
  const m = useMessages();
  const containerRef = useRef<HTMLElement>(null);
  const firstBlockIndex = blocks.find((b) => b.role !== 'pageHeader')?.index ?? 0;
  const settled = useRef(false);

  useEffect(() => {
    if (currentIndex < 0) return;

    const opening = !settled.current;
    settled.current = true;

    // Opening a document at its beginning should leave the page where it
    // loaded, at the title and controls. Only a resumed position is worth
    // scrolling to, and then instantly -- animating down the page on arrival
    // helps nobody and disorients anyone using magnification.
    if (opening && currentIndex <= firstBlockIndex) return;

    const element = containerRef.current?.querySelector<HTMLElement>(
      `[data-block="${currentIndex}"]`,
    );
    if (!element) return;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    element.scrollIntoView({
      block: 'center',
      behavior: opening || reduced ? 'auto' : 'smooth',
    });
  }, [currentIndex, firstBlockIndex]);

  return (
    <section aria-labelledby="text-heading">
      <h2 id="text-heading" className="text-xl font-bold">
        {m.reader.text}
      </h2>

      <article ref={containerRef} className="mt-4 flex flex-col gap-4">
        {blocks.map((block) => (
          <BlockView key={block.index} block={block} current={block.index === currentIndex} />
        ))}
      </article>
    </section>
  );
}

function BlockView({ block, current }: { block: Block; current: boolean }) {
  const shared = {
    'data-block': block.index,
    // Content language, so a screen reader switches voice for a Korean passage
    // in an otherwise English document.
    lang: block.lang,
    ...(current ? { 'aria-current': true as const } : {}),
    className: current
      ? 'border-l-4 border-[var(--current-edge)] bg-[var(--current)] pl-3'
      : '',
  };

  if (block.role === 'title' || block.role === 'heading') {
    // The page already owns h1, and this section owns h2, so the document's own
    // headings start at h3 to keep the hierarchy unbroken.
    const level = Math.min((block.level ?? 1) + 2, 6);
    const Heading = `h${level}` as 'h3' | 'h4' | 'h5' | 'h6';
    return (
      <Heading {...shared} className={`${shared.className} text-lg font-bold`}>
        {block.text}
      </Heading>
    );
  }

  if (block.role === 'pageHeader' || block.role === 'pageFooter') {
    // Kept, because it is genuinely on the page and someone reading with a
    // screen reader may want it, but never spoken during playback.
    return (
      <p {...shared} className={`${shared.className} text-sm text-[var(--ink-soft)]`}>
        {block.text}
      </p>
    );
  }

  return <p {...shared}>{block.text}</p>;
}
