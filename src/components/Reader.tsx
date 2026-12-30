'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { createBookmark, deleteBookmark, savePosition } from '@/app/actions';
import { attempt } from '@/lib/client/attempt';
import { useAnnouncer } from '@/components/a11y/Announcer';
import { useLocale } from '@/lib/i18n/client';
import { BookmarkList } from '@/components/BookmarkList';
import { DocumentText } from '@/components/DocumentText';
import type { Outline } from '@/lib/books/structure';
import { headingBlocks, speakableBlocks, type Block } from '@/lib/documents/types';
import type { Bookmark, StoredDocument } from '@/lib/store/types';
import { WebSpeechProvider } from '@/lib/tts/web-speech';

type Mode = 'stopped' | 'playing' | 'paused';

const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];

/** Save the reading position at most this often while playing. */
const POSITION_SAVE_MS = 5000;

export function Reader({
  document: doc,
  outline,
  summary,
}: {
  document: StoredDocument;
  outline?: Outline;
  summary?: string;
}) {
  const { announce } = useAnnouncer();
  const { m } = useLocale();

  // Only speakable blocks take part in playback; running heads and page
  // numbers stay in the page but are never read aloud.
  const spoken = useMemo(() => speakableBlocks(doc.blocks), [doc.blocks]);
  const headings = useMemo(() => headingBlocks(doc.blocks), [doc.blocks]);

  const cursorOf = useCallback(
    (blockIndex: number) => {
      const found = spoken.findIndex((b) => b.index >= blockIndex);
      return found === -1 ? 0 : found;
    },
    [spoken],
  );

  const [cursor, setCursor] = useState(() => cursorOf(doc.positionBlockIndex));
  const [mode, setMode] = useState<Mode>('stopped');
  const [rate, setRate] = useState(1);
  const [bookmarks, setBookmarks] = useState<Bookmark[]>(doc.bookmarks);
  const [speechError, setSpeechError] = useState<string | null>(null);

  const speech = useRef<WebSpeechProvider | null>(null);
  const rateRef = useRef(rate);
  const cursorRef = useRef(cursor);
  /** Bumped whenever playback should abandon whatever it was doing. */
  const run = useRef(0);
  const lastSaved = useRef(doc.positionBlockIndex);
  /** Said once per document: a language in it that this device has no voice for. */
  const voicesChecked = useRef(false);

  /**
   * Created on first use rather than during render: a render pass must not
   * touch a ref, and the provider reaches for `window` besides, so it cannot
   * exist during server rendering.
   */
  const getSpeech = useCallback(() => {
    speech.current ??= new WebSpeechProvider();
    return speech.current;
  }, []);

  useEffect(() => {
    rateRef.current = rate;
  }, [rate]);

  useEffect(() => {
    cursorRef.current = cursor;
  }, [cursor]);

  const persist = useCallback(
    (blockIndex: number) => {
      if (blockIndex === lastSaved.current) return;
      lastSaved.current = blockIndex;
      void savePosition(doc.id, blockIndex).catch(() => {
        // A failed save must not interrupt reading; the position is still
        // correct in this session and will be retried on the next change.
      });
    },
    [doc.id],
  );

  // Stop speaking when the reader is left, and keep the position that was
  // reached. Without this, the browser keeps talking after navigation.
  useEffect(() => {
    return () => {
      // Reading these refs during cleanup is the point: the run token has to be
      // invalidated, and the position saved, as they stand at the moment the
      // reader is left. The lint rule assumes a ref holds a DOM node.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      run.current++;
      speech.current?.cancel();
      persist(spoken[cursorRef.current]?.index ?? 0);
    };
  }, [persist, spoken]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (mode === 'playing') persist(spoken[cursorRef.current]?.index ?? 0);
    }, POSITION_SAVE_MS);
    return () => clearInterval(timer);
  }, [mode, persist, spoken]);

  /**
   * Speak from `start` onwards, advancing until the end or until something
   * supersedes this run. The run token is what makes navigation mid-sentence
   * safe: an older loop notices it is stale and returns without touching state.
   */
  const playFrom = useCallback(
    async (start: number) => {
      const provider = getSpeech();
      if (!provider.isAvailable()) {
        const message = m.reader.cannotSpeak;
        setSpeechError(message);
        announce(message, 'assertive');
        return;
      }

      const token = ++run.current;
      setMode('playing');
      setSpeechError(null);

      // A Korean passage read by an English-only device is sounded out letter
      // by letter, with nothing to say why. Said once, politely, so it queues
      // behind "Playing" rather than interrupting it.
      if (!voicesChecked.current) {
        voicesChecked.current = true;
        const missing = await provider.missingVoices([...new Set(spoken.map((b) => b.lang))]);
        for (const lang of missing) {
          const name = lang in m.languages ? m.languages[lang as keyof typeof m.languages] : lang;
          announce(m.reader.noVoice(name));
        }
        if (token !== run.current) return;
      }

      for (let i = start; i < spoken.length; i++) {
        if (token !== run.current) return;
        setCursor(i);
        cursorRef.current = i;

        try {
          const outcome = await provider.speak({
            text: spoken[i].text,
            lang: spoken[i].lang,
            rate: rateRef.current,
          });
          if (outcome === 'cancelled' || token !== run.current) return;
        } catch (error) {
          if (token !== run.current) return;
          // The engine's own reason ("Speech failed: synthesis-failed") is English
          // jargon in any interface language; the reader hears the interface's own
          // sentence, and the detail stays in the console.
          console.warn(error);
          const message = m.reader.speechStopped;
          setMode('stopped');
          setSpeechError(message);
          announce(message, 'assertive');
          return;
        }
      }

      if (token === run.current) {
        setMode('stopped');
        persist(spoken[spoken.length - 1]?.index ?? 0);
        announce(m.reader.endOfDocument);
      }
    },
    [announce, getSpeech, m, persist, spoken],
  );

  const togglePlay = useCallback(() => {
    const provider = getSpeech();
    if (mode === 'playing') {
      provider.pause();
      setMode('paused');
      persist(spoken[cursorRef.current]?.index ?? 0);
      announce(m.reader.paused);
    } else if (mode === 'paused') {
      provider.resume();
      setMode('playing');
      announce(m.reader.playing);
    } else {
      announce(m.reader.playing);
      void playFrom(cursorRef.current);
    }
  }, [announce, getSpeech, m, mode, persist, playFrom, spoken]);

  /**
   * Move to a passage. Playback follows if it was already running; otherwise
   * the position moves quietly and the user decides when to start.
   *
   * Position is announced here because the user asked to move. It is
   * deliberately NOT announced when playback advances on its own -- a live
   * region firing between every paragraph would talk over the reading voice.
   */
  const goTo = useCallback(
    (nextCursor: number, spokenLabel?: string) => {
      const clamped = Math.min(Math.max(nextCursor, 0), spoken.length - 1);
      if (spoken.length === 0) return;

      const label = spokenLabel ?? m.reader.passageOf(clamped + 1, spoken.length);

      if (mode === 'playing') {
        announce(label);
        void playFrom(clamped);
        return;
      }

      run.current++;
      getSpeech().cancel();
      setMode('stopped');
      setCursor(clamped);
      cursorRef.current = clamped;
      persist(spoken[clamped].index);
      announce(label);
    },
    [announce, getSpeech, m, mode, persist, playFrom, spoken],
  );

  const goToBlock = useCallback(
    (blockIndex: number, label?: string) => goTo(cursorOf(blockIndex), label),
    [cursorOf, goTo],
  );

  const changeRate = useCallback(
    (next: number) => {
      setRate(next);
      rateRef.current = next;
      announce(m.reader.speedAnnounce(next));
      // The rate of an utterance is fixed once it starts, so restart the
      // current passage for the change to be audible immediately.
      if (mode === 'playing') void playFrom(cursorRef.current);
    },
    [announce, m, mode, playFrom],
  );

  const onAddBookmark = useCallback(
    async (name: string) => {
      const blockIndex = spoken[cursorRef.current]?.index ?? 0;
      const bookmark = await attempt(createBookmark(doc.id, name, blockIndex), m.common.noAnswer);
      if ('ok' in bookmark) {
        announce(bookmark.message, 'assertive');
        return;
      }
      setBookmarks((current) =>
        [...current, bookmark].sort((a, b) => a.blockIndex - b.blockIndex),
      );
      announce(m.bookmarks.added(bookmark.name));
    },
    [announce, doc.id, m, spoken],
  );

  const onDeleteBookmark = useCallback(
    async (bookmark: Bookmark) => {
      const result = await attempt(deleteBookmark(doc.id, bookmark.id), m.common.noAnswer);
      if (result && !result.ok) {
        announce(result.message, 'assertive');
        return;
      }
      setBookmarks((current) => current.filter((b) => b.id !== bookmark.id));
      announce(m.bookmarks.removed(bookmark.name));
    },
    [announce, doc.id, m],
  );

  /**
   * The list to jump around by. An outline carries what each part is and how
   * long it lasts; without one, the headings alone still give somewhere to go.
   */
  const parts = useMemo(
    () =>
      outline && outline.sections.length > 0
        ? outline.sections.map((section) => ({
            title: section.title,
            startBlockIndex: section.startBlockIndex,
            description: section.description,
            minutes: section.estimatedMinutes,
          }))
        : headings.map((heading) => ({
            title: heading.text,
            startBlockIndex: heading.index,
            description: '',
            minutes: 0,
          })),
    [headings, outline],
  );

  const currentBlock: Block | undefined = spoken[cursor];
  const currentHeading = useMemo(() => {
    if (!currentBlock) return null;
    let latest: Block | null = null;
    for (const heading of headings) {
      if (heading.index <= currentBlock.index) latest = heading;
      else break;
    }
    return latest;
  }, [currentBlock, headings]);

  return (
    <>
      {speechError && (
        <div className="mb-6 rounded border-2 border-[var(--danger)] p-4">
          <h2 className="font-bold text-[var(--danger)]">{m.reader.speechNotWorking}</h2>
          <p className="mt-1">{speechError}</p>
        </div>
      )}

      <section aria-labelledby="controls-heading" className="mb-8">
        <h2 id="controls-heading" className="visually-hidden">
          {m.reader.controls}
        </h2>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={togglePlay}
            className="rounded bg-[var(--accent)] px-5 py-3 text-lg font-semibold text-[var(--accent-ink)]"
          >
            {mode === 'playing' ? m.reader.pause : m.reader.play}
          </button>

          <button type="button" onClick={() => goTo(cursor - 1)} className={secondary}>
            {m.reader.previousPassage}
          </button>
          <button type="button" onClick={() => goTo(cursor + 1)} className={secondary}>
            {m.reader.nextPassage}
          </button>

          {headings.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => jumpSection(-1)}
                className={secondary}
              >
                {m.reader.previousSection}
              </button>
              <button type="button" onClick={() => jumpSection(1)} className={secondary}>
                {m.reader.nextSection}
              </button>
            </>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <label htmlFor="speed" className="font-semibold">
            {m.reader.speed}
          </label>
          <select
            id="speed"
            value={rate}
            onChange={(event) => changeRate(Number(event.target.value))}
            className="rounded border border-[var(--line)] bg-[var(--paper-sunk)] px-3 py-2"
          >
            {SPEEDS.map((speed) => (
              <option key={speed} value={speed}>
                {m.reader.times(speed)}
              </option>
            ))}
          </select>
        </div>

        {/*
          Reading position, visible and available on demand to a screen reader.
          Not a live region: during playback this changes every few seconds, and
          announcing each change would talk over the document being read.
        */}
        <p className="mt-4 text-[var(--ink-soft)]">
          {m.reader.position(
            cursor + 1,
            spoken.length,
            currentBlock ? currentBlock.page : null,
            currentHeading ? currentHeading.text : null,
          )}
        </p>
      </section>

      <BookmarkList
        bookmarks={bookmarks}
        blocks={doc.blocks}
        currentPassage={cursor + 1}
        onAdd={onAddBookmark}
        onDelete={onDeleteBookmark}
        onJump={(bookmark) => goToBlock(bookmark.blockIndex, m.bookmarks.jumped(bookmark.name))}
      />

      {headings.length > 0 && (
        <nav aria-labelledby="sections-heading" className="mb-8">
          <h2 id="sections-heading" className="text-xl font-bold">
            {m.reader.parts}
          </h2>

          <div className="mt-3 flex flex-wrap gap-3">
            {/*
              The one control that matters most on a book. A listener cannot
              flick past a title page, a contents listing and a preface the way
              a sighted reader does in two seconds -- on a Gutenberg text that
              can be an hour before the first line of the story.
            */}
            {outline?.mainTextStart != null &&
              outline.mainTextStart > (spoken[0]?.index ?? 0) && (
                <button
                  type="button"
                  onClick={() => goToBlock(outline.mainTextStart as number, m.reader.startingBook)}
                  className="rounded bg-[var(--accent)] px-5 py-3 font-semibold text-[var(--accent-ink)]"
                >
                  {m.reader.startBook}
                </button>
              )}

            {summary && (
              <button type="button" onClick={() => announce(summary)} className={secondary}>
                {m.reader.whatIsIn}
              </button>
            )}
          </div>

          <ul className="mt-4 flex list-none flex-col gap-2 p-0">
            {parts.map((part) => (
              <li key={part.startBlockIndex}>
                <button
                  type="button"
                  onClick={() => goToBlock(part.startBlockIndex, m.reader.jumpedTo(part.title))}
                  className="text-left text-[var(--accent)] underline underline-offset-4"
                >
                  {/* The heading is document text, in the document's language. */}
                  <span lang={doc.blocks[part.startBlockIndex]?.lang}>{part.title}</span>
                  {/*
                    Spoken only: what this part is, and how long it lasts. A
                    listener plans in minutes, and needs to know whether a part
                    is the book or writing about the book.
                  */}
                  {part.description && (
                    <span className="visually-hidden">
                      {m.reader.partDescription(part.description, part.minutes)}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </nav>
      )}

      <DocumentText blocks={doc.blocks} currentIndex={currentBlock?.index ?? -1} />
    </>
  );

  function jumpSection(direction: 1 | -1) {
    const here = currentBlock?.index ?? 0;
    const target =
      direction === 1
        ? headings.find((h) => h.index > here)
        : [...headings].reverse().find((h) => h.index < here);

    if (!target) {
      announce(direction === 1 ? m.reader.noFurther : m.reader.noEarlier);
      return;
    }
    goToBlock(target.index, `${target.text}.`);
  }
}

const secondary =
  'rounded border border-[var(--line)] bg-[var(--paper-sunk)] px-4 py-3 font-semibold';
