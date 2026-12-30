/**
 * Translation -- build spec section 4.
 *
 * The step the whole pipeline was shaped around: `Block[]` in, `Block[]` out,
 * with `index` preserved and `text` / `lang` replaced. Nothing downstream --
 * playback, paragraph navigation, bookmarks, resume -- can tell a translated
 * block from an original one, so inserting this changed no consumer.
 *
 * Supported directions are English and Korean both ways, and English and
 * Spanish both ways. Korean to Spanish is deliberately not offered: it would
 * have to pivot through English, and two machine translations in series
 * compound their errors in ways a listener has no way to detect.
 */

import type { Block, ProviderDisclosure } from '../documents/types.ts';
import type { Language } from '../documents/language.ts';

export interface TranslationPair {
  from: Language;
  to: Language;
}

export const SUPPORTED_PAIRS: readonly TranslationPair[] = [
  { from: 'en', to: 'ko' },
  { from: 'ko', to: 'en' },
  { from: 'en', to: 'es' },
  { from: 'es', to: 'en' },
] as const;

export function isSupportedPair(from: Language, to: Language): boolean {
  return SUPPORTED_PAIRS.some((pair) => pair.from === from && pair.to === to);
}

export function targetsFor(from: Language): Language[] {
  return SUPPORTED_PAIRS.filter((pair) => pair.from === from).map((pair) => pair.to);
}

export const LANGUAGE_NAMES: Record<Language, string> = {
  en: 'English',
  ko: 'Korean',
  es: 'Spanish',
};

export interface Translator {
  readonly id: string;
  readonly disclosure: ProviderDisclosure;
  /**
   * Translate whole blocks, preserving order and index. Implementations must
   * return exactly as many blocks as they were given: a dropped block would
   * silently shift every bookmark in the document.
   */
  translate(blocks: Block[], pair: TranslationPair): Promise<Block[]>;
}

/** Which sentence to speak, in the user's language; see lib/i18n/messages. */
export type TranslationMessageKey = 'incomplete' | 'unreachable' | 'refused';

export class TranslationError extends Error {
  readonly code: 'unsupported-pair' | 'provider-failed' | 'unavailable';
  readonly key: TranslationMessageKey;

  constructor(
    message: string,
    code: TranslationError['code'],
    options?: { cause?: unknown; key?: TranslationMessageKey },
  ) {
    super(message, { cause: options?.cause });
    this.name = 'TranslationError';
    this.code = code;
    this.key = options?.key ?? 'refused';
  }
}
