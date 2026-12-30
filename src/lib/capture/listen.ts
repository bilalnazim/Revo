/**
 * Listening for spoken answers.
 *
 * Two things to be clear about, because both bear on whether this is
 * acceptable for these users:
 *
 * 1. It is never the only way through. Every question the capture session asks
 *    has buttons beside it. Speech recognition does not exist in Firefox, fails
 *    in a noisy room, and copes poorly with many accents; a feature that
 *    depended on it would simply not work for some people.
 *
 * 2. It sends audio to a third party. In Chrome the microphone stream goes to
 *    Google for recognition. That is a different act from anything else Revo
 *    does, so the interface says plainly where the audio goes (build spec
 *    section 6). It comes on with the camera -- at the client's request, since
 *    a capture session run entirely by voice is the point for these users --
 *    is announced as on, and has its own off switch.
 */

export interface Listener {
  start(): void;
  stop(): void;
}

type RecognitionEvent = { results: ArrayLike<ArrayLike<{ transcript: string }>> };
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
};

type RecognitionCtor = new () => Recognition;

function constructor(): RecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function isListeningSupported(): boolean {
  return constructor() !== null;
}

/**
 * Recognition that restarts itself.
 *
 * Browsers end a recognition session after a pause, which for a user thinking
 * about how many pages a chapter has would mean the microphone quietly closing
 * mid-thought. Restarting on `onend` keeps it open until stop() is called.
 */
export function createListener(
  onHeard: (text: string) => void,
  options: { lang?: string; onError?: (error: string) => void } = {},
): Listener | null {
  const Ctor = constructor();
  if (!Ctor) return null;

  let recognition: Recognition | null = null;
  let wanted = false;

  const build = (): Recognition => {
    const instance = new Ctor();
    instance.lang = options.lang ?? 'en-US';
    instance.continuous = false;
    instance.interimResults = false;
    instance.maxAlternatives = 1;

    instance.onresult = (event) => {
      const results = Array.from(event.results, (result) => result[0]?.transcript ?? '');
      const heard = results.join(' ').trim();
      if (heard) onHeard(heard);
    };

    instance.onerror = (event) => {
      // A silent pause is normal, not a failure worth reporting to the user.
      if (event.error !== 'no-speech' && event.error !== 'aborted') {
        options.onError?.(event.error);
      }
    };

    instance.onend = () => {
      if (wanted) {
        try {
          instance.start();
        } catch {
          // Already restarting; the next onend will try again.
        }
      }
    };

    return instance;
  };

  return {
    start() {
      if (wanted) return;
      wanted = true;
      recognition = build();
      try {
        recognition.start();
      } catch {
        // Some browsers throw if start() races a previous session ending.
      }
    },
    stop() {
      wanted = false;
      recognition?.abort();
      recognition = null;
    },
  };
}

/** After speech ends, the microphone can still be catching its tail. */
const ECHO_WINDOW_MS = 4000;

/**
 * Whether what was heard is Revo's own voice coming back through the
 * microphone rather than the user.
 *
 * With voice commands on, the phone's speaker and microphone are inches apart.
 * The prompt "Next page, or done?" picked up by recognition would otherwise be
 * taken as the user saying done. An echo repeats most of what was just said;
 * a real answer is short. So a transcript of three or more words made mostly of
 * the words just spoken is dropped, and a short command always gets through --
 * which is what matters, since "next" and "done" are the words people use.
 */
export function isEcho(heard: string, spoken: string, msSinceSpoken: number): boolean {
  if (msSinceSpoken > ECHO_WINDOW_MS) return false;
  const words = (text: string) =>
    text.toLowerCase().split(/[^\p{L}\p{N}']+/u).filter(Boolean);

  const said = words(heard);
  if (said.length < 3) return false;

  // Only words that carry meaning count. "Snap it to the corner", said right
  // after "Move it down to reach the page corner", shares "it", "to", "the"
  // and "corner" with it and was dropped as an echo; its one meaningful new
  // word, "snap", is what shows it came from a person.
  const meaningful = said.filter((word) => !FILLER.has(word));
  if (meaningful.length === 0) return false;

  const recent = new Set(words(spoken));
  const repeated = meaningful.filter((word) => recent.has(word)).length;
  return repeated / meaningful.length >= 0.7;
}

/** Short English words that say nothing on their own about where a sentence came from. */
const FILLER = new Set([
  'a', 'an', 'the', 'it', 'is', 'to', 'of', 'on', 'in', 'at', 'and', 'or', 'so', 'please', 'now', 'i', 'me', 'my', 'this', 'that',
]);
