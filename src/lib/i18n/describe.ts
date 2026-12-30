/**
 * Turning errors and warnings from the pipeline into sentences in the user's
 * language. The pipeline itself speaks English into `message` for logs; the
 * interface speaks from `key` and `params`, falling back to `message` for a
 * warning stored before keys existed.
 */

import type { ExtractionWarning } from '../documents/types.ts';
import type { ExtractionError } from '../extraction/types.ts';
import type { TranslationError } from '../translation/types.ts';
import type { Messages } from './messages/index.ts';

type LanguageCode = keyof Messages['languages'];

function languageName(m: Messages, code: string | undefined): string {
  return code && code in m.languages ? m.languages[code as LanguageCode] : (code ?? '');
}

export function describeExtractionError(error: ExtractionError, m: Messages): string {
  const entry = m.extraction[error.key];
  return typeof entry === 'function' ? entry(error.params.page ?? 0) : entry;
}

export function describeTranslationError(error: TranslationError, m: Messages): string {
  return m.translation[error.key];
}

export function describeWarning(warning: ExtractionWarning, m: Messages): string {
  const p = warning.params ?? {};
  switch (warning.key) {
    case 'page-no-text':
      return m.warnings['page-no-text'](p.page ?? warning.page ?? 0);
    case 'no-text':
      return m.warnings['no-text'];
    case 'no-headings':
      return m.warnings['no-headings'];
    case 'pages-truncated':
      return m.warnings['pages-truncated'](p.total ?? 0, p.limit ?? 0);
    case 'photo-page-no-text':
      return m.warnings['photo-page-no-text'](p.page ?? warning.page ?? 0);
    case 'translation-unsupported':
      return m.warnings['translation-unsupported'](languageName(m, p.from), languageName(m, p.to));
    case 'translation-off':
      return m.warnings['translation-off'](languageName(m, p.from));
    case 'translated':
      return m.warnings.translated(languageName(m, p.from), languageName(m, p.to));
    default:
      return warning.message;
  }
}
