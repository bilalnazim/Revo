/**
 * The translation step, sitting between extraction and speech.
 *
 * Build spec section 4 left this open on purpose. Now that it is being built,
 * the shape it was reserved for turns out to be the shape it needs: blocks in,
 * blocks out, indices untouched.
 */

import { detectDocumentLanguage, type Language } from '../documents/language.ts';
import type { Block, ExtractionWarning, ProviderDisclosure } from '../documents/types.ts';
import { GoogleTranslator } from './google-translate.ts';
import {
  isSupportedPair,
  LANGUAGE_NAMES,
  TranslationError,
  type Translator,
} from './types.ts';

/** Null when no credential is configured, which callers must handle aloud. */
export function getTranslator(): Translator | null {
  const key = process.env.GOOGLE_TRANSLATE_API_KEY ?? process.env.GOOGLE_VISION_API_KEY;
  return key ? new GoogleTranslator(key) : null;
}

export interface TranslationOutcome {
  blocks: Block[];
  /** Empty when nothing was translated. */
  provenance: ProviderDisclosure[];
  warnings: ExtractionWarning[];
  sourceLanguage: Language;
  translatedTo: Language | null;
}

/**
 * Translate a document into `target`, or explain why it was left alone.
 *
 * Every refusal returns the original blocks with a spoken explanation rather
 * than throwing, because a document the user can still hear in its original
 * language is far better than no document at all. Only an outright provider
 * failure propagates.
 */
export async function translateDocument(
  blocks: Block[],
  target: Language | null,
): Promise<TranslationOutcome> {
  const sourceLanguage = detectDocumentLanguage(blocks.map((b) => b.text));

  const unchanged = (warnings: ExtractionWarning[] = []): TranslationOutcome => ({
    blocks,
    provenance: [],
    warnings,
    sourceLanguage,
    translatedTo: null,
  });

  if (!target || target === sourceLanguage) return unchanged();

  if (!isSupportedPair(sourceLanguage, target)) {
    return unchanged([
      {
        code: 'reading-order-uncertain',
        message: `This document appears to be in ${LANGUAGE_NAMES[sourceLanguage]}, and translating from ${LANGUAGE_NAMES[sourceLanguage]} into ${LANGUAGE_NAMES[target]} is not available. It has been kept in ${LANGUAGE_NAMES[sourceLanguage]}.`,
        key: 'translation-unsupported',
        params: { from: sourceLanguage, to: target },
      },
    ]);
  }

  const translator = getTranslator();
  if (!translator) {
    return unchanged([
      {
        code: 'reading-order-uncertain',
        message: `Translation is not switched on, so this document has been kept in ${LANGUAGE_NAMES[sourceLanguage]}.`,
        key: 'translation-off',
        params: { from: sourceLanguage },
      },
    ]);
  }

  const translated = await translator.translate(blocks, { from: sourceLanguage, to: target });

  if (translated.length !== blocks.length) {
    throw new TranslationError(
      'The translation came back incomplete, so this document was not translated.',
      'provider-failed',
      { key: 'incomplete' },
    );
  }

  return {
    blocks: translated,
    provenance: [translator.disclosure],
    warnings: [
      {
        code: 'reading-order-uncertain',
        message: `This document was translated from ${LANGUAGE_NAMES[sourceLanguage]} into ${LANGUAGE_NAMES[target]} by machine. Translation is not perfect, and the original wording is not kept.`,
        key: 'translated',
        params: { from: sourceLanguage, to: target },
      },
    ],
    sourceLanguage,
    translatedTo: target,
  };
}
