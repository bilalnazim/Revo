/**
 * Which language the interface speaks.
 *
 * Revo's readers are Korean; English is available for partners, testers and
 * anyone who prefers it. The choice is per browser: a cookie set by the switch
 * in the header, and before that, whatever the browser asks for. The document
 * language and the speech synthesiser follow it, so a Korean interface is
 * announced in a Korean voice.
 *
 * This is the interface only. The language a document is read in is a
 * property of the document (see lib/translation), not of the interface.
 */

export type Locale = 'en' | 'ko';

export const LOCALES: Locale[] = ['ko', 'en'];

export const LOCALE_COOKIE = 'revo_lang';

/** The BCP 47 tag the speech synthesiser and speech recognition want. */
export function bcp47(locale: Locale): string {
  return locale === 'ko' ? 'ko-KR' : 'en-US';
}

export function isLocale(value: unknown): value is Locale {
  return value === 'en' || value === 'ko';
}

/**
 * An explicit choice wins; otherwise the first language the browser lists
 * that we have. With no signal at all, Korean: that is who this is for.
 */
export function resolveLocale(cookie: string | undefined, acceptLanguage: string | null): Locale {
  if (isLocale(cookie)) return cookie;

  for (const entry of (acceptLanguage ?? '').split(',')) {
    const tag = entry.trim().split(';')[0].toLowerCase();
    if (tag.startsWith('ko')) return 'ko';
    if (tag.startsWith('en')) return 'en';
  }

  return 'ko';
}
