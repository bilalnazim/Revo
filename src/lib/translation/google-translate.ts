/**
 * Translation via Google Cloud Translation.
 *
 * Chosen for the same reason as Vision, and it is the same credential family:
 * strong Korean and Spanish against English, priced per character rather than
 * per request, and a plain REST call with no SDK to keep current.
 *
 * This sends document text to Google. That is a third party receiving personal
 * reading material, so it is declared in `disclosure`, shown in the interface,
 * and only ever happens because the user asked for a translation.
 */

import type { Block, ProviderDisclosure } from '../documents/types.ts';
import { TranslationError, type TranslationPair, type Translator } from './types.ts';

const ENDPOINT = 'https://translation.googleapis.com/language/translate/v2';

/**
 * The API caps a request by segment count and total size. Well inside both,
 * because a failed large batch costs more than an extra round trip.
 */
const MAX_SEGMENTS = 100;
const MAX_CHARS = 20000;

interface TranslateResponse {
  data?: { translations?: { translatedText?: string }[] };
  error?: { message?: string };
}

export class GoogleTranslator implements Translator {
  readonly id = 'google-translate';

  readonly disclosure: ProviderDisclosure = {
    id: 'google-translate',
    displayName: 'Google Cloud Translation',
    receivesDocumentContent: true,
    processingLocation: 'third-party',
    operator: 'Google',
  };

  private readonly apiKey: string;

  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  async translate(blocks: Block[], pair: TranslationPair): Promise<Block[]> {
    if (blocks.length === 0) return [];

    const translated: Block[] = [];

    for (const batch of batchBlocks(blocks)) {
      const texts = batch.map((b) => b.text);
      const results = await this.translateTexts(texts, pair);

      // A short response would silently shift every following block, and with
      // it every bookmark in the document. Refuse rather than guess.
      if (results.length !== batch.length) {
        throw new TranslationError(
          'The translation service returned an incomplete result, so this document was not translated.',
          'provider-failed',
          { key: 'incomplete' },
        );
      }

      batch.forEach((block, i) => {
        translated.push({ ...block, text: results[i], lang: pair.to });
      });
    }

    return translated;
  }

  private async translateTexts(texts: string[], pair: TranslationPair): Promise<string[]> {
    let payload: TranslateResponse;

    try {
      const response = await fetch(`${ENDPOINT}?key=${encodeURIComponent(this.apiKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          q: texts,
          source: pair.from,
          target: pair.to,
          // Plain text, not HTML: the blocks hold prose, and asking for HTML
          // would have the service escape punctuation into entities that then
          // get read aloud as "ampersand".
          format: 'text',
        }),
      });

      if (!response.ok) throw new Error(`Translation API returned ${response.status}`);
      payload = (await response.json()) as TranslateResponse;
    } catch (cause) {
      throw new TranslationError(
        'The translation service could not be reached, so this document was not translated.',
        'provider-failed',
        { cause, key: 'unreachable' },
      );
    }

    if (payload.error?.message) {
      throw new TranslationError(
        'The translation service could not translate this document.',
        'provider-failed',
        { key: 'refused' },
      );
    }

    return (payload.data?.translations ?? []).map((t) => decodeEntities(t.translatedText ?? ''));
  }
}

/** Split into requests that stay under both the segment and character caps. */
export function batchBlocks(blocks: Block[], maxSegments = MAX_SEGMENTS, maxChars = MAX_CHARS): Block[][] {
  const batches: Block[][] = [];
  let current: Block[] = [];
  let chars = 0;

  for (const block of blocks) {
    const size = block.text.length;
    const wouldOverflow = current.length >= maxSegments || (chars + size > maxChars && current.length > 0);

    if (wouldOverflow) {
      batches.push(current);
      current = [];
      chars = 0;
    }

    current.push(block);
    chars += size;
  }

  if (current.length > 0) batches.push(current);
  return batches;
}

/**
 * The API returns a handful of HTML entities even in text mode. Left as they
 * are, a screen reader and our own speech both read "&amp;#39;" aloud
 * character by character.
 */
export function decodeEntities(text: string): string {
  return text
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}
