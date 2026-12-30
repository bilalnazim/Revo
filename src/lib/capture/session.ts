/**
 * The capture conversation.
 *
 * Photographing a page you cannot see is a dialogue, not a form. The session
 * asks what is being made, how long it will be, and then talks the user through
 * each page. This module is that dialogue as a pure state machine: given a
 * state and something the user said or pressed, what is the next state and what
 * should be spoken.
 *
 * Keeping it pure is what makes it testable, and it needs testing more than
 * most things here -- a wrong turn in a spoken dialogue leaves someone holding a
 * phone over a page with no idea what the system is waiting for.
 *
 * Every spoken step has an equivalent button (see CameraCapture.tsx). Speech
 * recognition does not exist in Firefox, is unreliable in a noisy room, and
 * sends audio to a third party; it is an accelerator here, never the only way
 * through.
 *
 * The state carries its language, so the prompts and the words it listens for
 * agree: a session started in Korean asks in Korean and understands "끝".
 */

import { type Locale } from '../i18n/locale.ts';
import { messages, type Messages } from '../i18n/messages/index.ts';

export type CaptureMode = 'single' | 'document';

export type Phase =
  | 'choosing-mode'
  | 'choosing-count'
  | 'framing'
  /**
   * A page has just been saved and the camera is still over it. Nothing is
   * photographed until the user says next (or presses it): carrying straight on
   * photographed the same page again before it could be turned.
   */
  | 'between-pages'
  | 'reviewing'
  | 'finished'
  | 'cancelled';

export interface SessionState {
  locale: Locale;
  phase: Phase;
  mode: CaptureMode | null;
  /** Null means open-ended: the user will say when they are done. */
  expectedPages: number | null;
  pagesCaptured: number;
  /** What to say now. Empty when there is nothing new to announce. */
  prompt: string;
}

export type SessionEvent =
  | { type: 'said'; text: string }
  | { type: 'chooseMode'; mode: CaptureMode }
  | { type: 'setCount'; count: number | null }
  /** `unclear`: saved although the text still did not look sharp enough. */
  | { type: 'pageCaptured'; unclear?: boolean }
  | { type: 'next' }
  | { type: 'finish' }
  | { type: 'cancel' }
  | { type: 'repeat' };

/** Beyond this, a capture session is almost certainly a misheard number. */
export const MAX_PAGES = 60;

export function initialState(locale: Locale = 'en'): SessionState {
  return {
    locale,
    phase: 'choosing-mode',
    mode: null,
    expectedPages: null,
    pagesCaptured: 0,
    prompt: messages(locale).capture.askMode,
  };
}

export function reduce(state: SessionState, event: SessionEvent): SessionState {
  const words = messages(state.locale).capture;

  if (event.type === 'cancel') {
    return { ...state, phase: 'cancelled', prompt: words.cancelled };
  }

  if (event.type === 'repeat') {
    return { ...state, prompt: promptFor(state) };
  }

  // Anything spoken is turned into a concrete event first, so the rules below
  // never have to know whether the user talked or pressed a button.
  if (event.type === 'said') {
    const understood = interpret(event.text, state.phase, state.locale);
    if (!understood) {
      return { ...state, prompt: words.notCaught(promptFor(state)) };
    }
    return reduce(state, understood);
  }

  switch (state.phase) {
    case 'choosing-mode': {
      if (event.type !== 'chooseMode') return state;

      if (event.mode === 'single') {
        return {
          ...state,
          phase: 'framing',
          mode: 'single',
          expectedPages: 1,
          prompt: words.singleChosen,
        };
      }

      return { ...state, phase: 'choosing-count', mode: 'document', prompt: words.documentChosen };
    }

    case 'choosing-count': {
      if (event.type !== 'setCount') return state;

      if (event.count === null) {
        return { ...state, phase: 'framing', expectedPages: null, prompt: words.openEnded };
      }

      const count = Math.min(Math.max(Math.round(event.count), 1), MAX_PAGES);
      return { ...state, phase: 'framing', expectedPages: count, prompt: words.countChosen(count) };
    }

    case 'framing': {
      if (event.type === 'finish') return finish(state, words);

      if (event.type !== 'pageCaptured') return state;

      const pagesCaptured = state.pagesCaptured + 1;
      const next = { ...state, pagesCaptured };
      const caveat = event.unclear ? `${words.mayBeUnclear} ` : '';

      // A known-length document ends itself; there is no reason to make someone
      // say done when they already said how many pages there were.
      if (state.expectedPages !== null && pagesCaptured >= state.expectedPages) {
        const finished = finish(next, words);
        return { ...finished, prompt: caveat + finished.prompt };
      }

      const prompt =
        state.expectedPages !== null
          ? words.pageSavedToGo(pagesCaptured, state.expectedPages - pagesCaptured)
          : words.pageSavedOpen(pagesCaptured);

      return { ...next, phase: 'between-pages', prompt: caveat + prompt };
    }

    case 'between-pages': {
      if (event.type === 'finish') return finish(state, words);
      if (event.type === 'next') return { ...state, phase: 'framing', prompt: words.nextPage };
      return state;
    }

    default:
      return state;
  }
}

function finish(state: SessionState, words: Messages['capture']): SessionState {
  if (state.pagesCaptured === 0) {
    return { ...state, phase: 'cancelled', prompt: words.nothingSaved };
  }
  return { ...state, phase: 'finished', prompt: words.finished(state.pagesCaptured) };
}

/** What the session is currently waiting for, for repeats and misunderstandings. */
export function promptFor(state: SessionState): string {
  const words = messages(state.locale).capture;
  switch (state.phase) {
    case 'choosing-mode':
      return words.repeatMode;
    case 'choosing-count':
      return words.repeatCount;
    case 'framing':
      if (state.expectedPages !== null) {
        return words.repeatFramingToGo(state.expectedPages - state.pagesCaptured);
      }
      return words.repeatFramingOpen;
    case 'between-pages':
      if (state.expectedPages !== null) {
        return words.repeatBetweenToGo(state.expectedPages - state.pagesCaptured);
      }
      return words.repeatBetweenOpen;
    default:
      return '';
  }
}

interface Vocabulary {
  single: string[];
  document: string[];
  next: string[];
  done: string[];
  cancel: string[];
  repeat: string[];
  numbers: Record<string, number>;
}

const ENGLISH: Vocabulary = {
  single: ['page', 'single', 'one page', 'just one', 'standalone', 'alone', 'one'],
  document: ['document', 'multiple', 'many', 'several', 'book', 'chapter', 'pages', 'lots'],
  next: ['next', 'continue', 'go on', 'ready', 'another', 'turned'],
  done: ['done', 'finished', 'finish', 'stop', 'end', 'complete', "that's all", 'thats all', 'no more'],
  cancel: ['cancel', 'never mind', 'nevermind', 'quit', 'abandon'],
  repeat: ['repeat', 'again', 'what', 'pardon', 'say again'],
  numbers: {
    one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
    ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15,
    sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
    thirty: 30, forty: 40, fifty: 50, sixty: 60,
  },
};

/**
 * Korean, as speech recognition returns it: usually with digits for numbers
 * ("5 페이지"), sometimes native number words ("다섯 장"). "한 장" and "하나"
 * mean a single page when choosing a mode and one page when counting.
 */
const KOREAN: Vocabulary = {
  single: ['한 페이지', '한 장', '한장', '낱장', '페이지', '하나', '한 개'],
  document: ['문서', '여러', '책', '챕터', '장들', '많이', '전체', '여러 장'],
  next: ['다음', '계속', '넘겼', '준비'],
  done: ['끝', '다 됐', '됐어', '완료', '그만', '마지막', '끝났', '다 했'],
  cancel: ['취소', '그만둘', '그만해', '안 할'],
  repeat: ['다시', '뭐라고', '한 번 더', '못 들었'],
  numbers: {
    하나: 1, 한: 1, 둘: 2, 두: 2, 셋: 3, 세: 3, 넷: 4, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7,
    여덟: 8, 아홉: 9, 열: 10, 스무: 20, 스물: 20, 서른: 30, 마흔: 40, 쉰: 50, 예순: 60,
    일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 칠: 7, 팔: 8, 구: 9, 십: 10,
  },
};

const VOCABULARY: Record<Locale, Vocabulary> = { en: ENGLISH, ko: KOREAN };

/**
 * Turn what someone said into an event, or null if it made no sense here.
 *
 * Recognition returns loose, unpunctuated text, and people answer questions
 * with more words than the question needs -- "um, about five pages I think".
 * Matching is therefore on contained words rather than whole utterances, and
 * what counts depends on what was asked: "one" means single-page when choosing
 * a mode and means one page when choosing a count.
 */
export function interpret(text: string, phase: Phase, locale: Locale = 'en'): SessionEvent | null {
  const said = text.toLowerCase().trim();
  if (said.length === 0) return null;
  const v = VOCABULARY[locale];

  if (contains(said, v.cancel, locale)) return { type: 'cancel' };
  if (contains(said, v.repeat, locale) && !contains(said, v.done, locale)) return { type: 'repeat' };

  switch (phase) {
    case 'choosing-mode': {
      // Checked first: "several pages" contains "page", and the longer,
      // more specific reading is the one the speaker meant.
      if (contains(said, v.document, locale)) return { type: 'chooseMode', mode: 'document' };
      if (contains(said, v.single, locale)) return { type: 'chooseMode', mode: 'single' };
      return null;
    }

    case 'choosing-count': {
      // "Done" here means "do not ask me for a number", not "stop".
      if (contains(said, v.done, locale)) return { type: 'setCount', count: null };
      const count = parseCount(said, locale);
      return count === null ? null : { type: 'setCount', count };
    }

    case 'framing': {
      if (contains(said, v.done, locale)) return { type: 'finish' };
      return null;
    }

    case 'between-pages': {
      // Done first: "no more, next time" means done.
      if (contains(said, v.done, locale)) return { type: 'finish' };
      if (contains(said, v.next, locale)) return { type: 'next' };
      return null;
    }

    default:
      return null;
  }
}

/**
 * English words are matched on word boundaries; Korean has no spaces between
 * a word and its particle ("문서로"), so it is matched as a substring.
 */
function contains(said: string, words: string[], locale: Locale): boolean {
  return words.some((word) =>
    locale === 'ko' || word.includes(' ')
      ? said.includes(word)
      : new RegExp(`\\b${word}\\b`).test(said),
  );
}

/** A page count from digits or number words, including "twenty five" and "스물다섯". */
export function parseCount(said: string, locale: Locale = 'en'): number | null {
  const digits = said.match(/(\d{1,3})/);
  if (digits) {
    const value = Number(digits[1]);
    return value >= 1 && value <= MAX_PAGES ? value : null;
  }

  const numbers = VOCABULARY[locale].numbers;

  if (locale === 'ko') {
    // The number is whatever comes before the counter ("다섯 페이지", "열두 장"),
    // and it must be made of number words and nothing else: "페이지" itself
    // contains "이", which is also "two", so scanning loosely would turn every
    // sentence about pages into a count of two.
    const stripped = said.replace(/\s+/g, '');
    const numberText = stripped.match(/^(.*?)(페이지|장|쪽|개)/)?.[1] ?? stripped;
    const known = Object.keys(numbers).sort((a, b) => b.length - a.length);
    let total: number | null = null;
    let rest = numberText;
    while (rest.length > 0) {
      const word = known.find((w) => rest.startsWith(w));
      if (!word) return null;
      const value = numbers[word];
      total = total !== null && total % 10 === 0 && total >= 10 && value < 10 ? total + value : value;
      rest = rest.slice(word.length);
    }
    return total !== null && total >= 1 && total <= MAX_PAGES ? total : null;
  }

  const words = said.split(/[^a-z]+/).filter(Boolean);
  let total: number | null = null;

  for (const word of words) {
    const value = numbers[word];
    if (value === undefined) continue;
    // "twenty five" is two words that add; "five" alone is just five.
    total = total !== null && total % 10 === 0 && total >= 20 && value < 10 ? total + value : value;
  }

  return total !== null && total >= 1 && total <= MAX_PAGES ? total : null;
}
