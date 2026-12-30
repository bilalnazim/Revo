/**
 * Which language a passage is in.
 *
 * Two jobs: pick a speech voice, and decide whether a translation is needed and
 * in which direction.
 *
 * Korean is settled by script. English and Spanish share an alphabet, so they
 * are separated by how often the most common function words of each appear --
 * short, closed-class words that occur in any real prose and almost nowhere
 * else. Accented characters and inverted punctuation count for Spanish too, but
 * only as a hint: plenty of Spanish is written without accents, and English
 * borrows words that carry them.
 *
 * This is a heuristic. It is accurate on a paragraph and unreliable on three
 * words, which is why callers decide a document's language from its whole text
 * rather than block by block.
 */

export type Language = 'en' | 'ko' | 'es';

const HANGUL = /[가-힯ᄀ-ᇿ㄰-㆏]/;

/** Function words that carry almost all the signal, and overlap very little. */
const ENGLISH_MARKERS = new Set([
  'the', 'of', 'and', 'to', 'in', 'is', 'that', 'for', 'it', 'with', 'as', 'was',
  'on', 'are', 'be', 'this', 'have', 'from', 'or', 'has', 'they', 'not', 'but',
  'which', 'were', 'been', 'their', 'would', 'there', 'what', 'about', 'when',
]);

const SPANISH_MARKERS = new Set([
  'de', 'la', 'que', 'el', 'en', 'los', 'del', 'se', 'las', 'por', 'un', 'para',
  'con', 'una', 'su', 'al', 'lo', 'como', 'más', 'pero', 'sus', 'le', 'ya', 'o',
  'este', 'sí', 'porque', 'esta', 'entre', 'cuando', 'muy', 'sobre', 'también',
  'hasta', 'hay', 'donde', 'quien', 'desde', 'todo', 'nos', 'durante',
]);

/** Characters that occur in Spanish and essentially never in English. */
const SPANISH_CHARACTERS = /[ñ¿¡]/i;

export function detectLanguage(text: string): Language {
  if (HANGUL.test(text)) return 'ko';

  const words = text
    .toLowerCase()
    .split(/[^\p{L}\p{M}]+/u)
    .filter(Boolean);

  let english = 0;
  let spanish = 0;
  for (const word of words) {
    if (ENGLISH_MARKERS.has(word)) english++;
    if (SPANISH_MARKERS.has(word)) spanish++;
  }

  // Worth about two function words: enough to break a tie on a short line,
  // not enough to override a paragraph that is plainly English.
  if (SPANISH_CHARACTERS.test(text)) spanish += 2;

  if (spanish > english) return 'es';
  return 'en';
}

/**
 * A document's language, decided over its whole text rather than one block.
 * A single heading is far too little to judge; a page of prose is plenty.
 */
export function detectDocumentLanguage(texts: string[]): Language {
  return detectLanguage(texts.join(' '));
}
