'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

/**
 * The application's voice to a screen reader.
 *
 * One rule governs everything here, and breaking it breaks the product:
 * announcements carry STATE, never document content. A user running NVDA or
 * VoiceOver while Revo speaks would otherwise hear every paragraph twice, in
 * two voices, fractionally out of step -- unusable, and hard to diagnose from
 * the outside because each half works correctly on its own.
 *
 * So: "Playing", "Paragraph 4 of 52", "Bookmark added" belong here. The text of
 * the document goes to the speech provider and nowhere else.
 *
 * Build spec section 2.5 requires every state change to be announced -- upload
 * progress, processing complete, playback state, errors -- which is what this
 * exists to make easy enough that it actually happens.
 */

type Urgency = 'polite' | 'assertive';

interface AnnouncerValue {
  /** Say something. 'assertive' interrupts and is reserved for failures. */
  announce: (message: string, urgency?: Urgency) => void;
}

const AnnouncerContext = createContext<AnnouncerValue | null>(null);

export function useAnnouncer(): AnnouncerValue {
  const value = useContext(AnnouncerContext);
  if (!value) {
    throw new Error('useAnnouncer must be used inside <AnnouncerProvider>');
  }
  return value;
}

/** Two polite announcements closer together than this would overwrite each other. */
const SPACING_MS = 700;

export function AnnouncerProvider({ children }: { children: ReactNode }) {
  const [polite, setPolite] = useState('');
  const [assertive, setAssertive] = useState('');
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  /** When the polite region is next free to change. */
  const politeFreeAt = useRef(0);

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  const announce = useCallback((message: string, urgency: Urgency = 'polite') => {
    const set = urgency === 'assertive' ? setAssertive : setPolite;

    // Screen readers announce a live region when its content *changes*. Setting
    // the same string twice -- "Paused" after "Paused" -- is not a change and
    // would be silently dropped, so clear first and set on a later tick.
    //
    // Polite messages are also spaced out. "Playing" followed a few
    // milliseconds later by a warning about a missing voice would otherwise
    // replace the first before assistive technology had read it; a queue with
    // a little room between entries lets both land. Assertive messages are
    // failures and interrupt regardless.
    const now = Date.now();
    const at = urgency === 'assertive' ? now + 80 : Math.max(now + 80, politeFreeAt.current);
    if (urgency === 'polite') politeFreeAt.current = at + SPACING_MS;

    const clearFirst = setTimeout(() => set(''), Math.max(0, at - now - 80));
    const speak = setTimeout(() => set(message), at - now);

    // Then empty it again. The announcement has already been queued by this
    // point, so nothing is lost; what this prevents is a stale message -- a
    // failed sign-in, say -- sitting in the region and being read by someone
    // browsing the page long after it stopped being true.
    const clear = setTimeout(() => set((current) => (current === message ? '' : current)), at - now + 5000);

    timers.current.push(clearFirst, speak, clear);
  }, []);

  const value = useMemo(() => ({ announce }), [announce]);

  return (
    <AnnouncerContext.Provider value={value}>
      {children}
      {/*
        Both regions are rendered from first paint and never unmounted. A live
        region added to the page at the same moment as its text is frequently
        missed, because assistive technology has not yet begun observing it.
      */}
      <div role="status" aria-live="polite" aria-atomic="true" className="visually-hidden">
        {polite}
      </div>
      <div role="alert" aria-live="assertive" aria-atomic="true" className="visually-hidden">
        {assertive}
      </div>
    </AnnouncerContext.Provider>
  );
}
