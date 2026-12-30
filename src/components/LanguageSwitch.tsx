'use client';

import { usePathname } from 'next/navigation';

import { setLocale } from '@/app/locale-actions';
import { useLocale } from '@/lib/i18n/client';
import { LOCALES } from '@/lib/i18n/locale';
import { messages } from '@/lib/i18n/messages';

/**
 * The language switch, in every header.
 *
 * One button per language, each named in its own language, so a Korean
 * speaker faced with an English screen still finds "한국어". The current
 * language is marked pressed rather than hidden: knowing what is on is as
 * useful as knowing what else there is.
 */
export function LanguageSwitch() {
  const { locale, m } = useLocale();
  const pathname = usePathname();

  return (
    <form action={setLocale} className="ml-auto flex items-center gap-2">
      <input type="hidden" name="back" value={pathname} />
      <span className="visually-hidden">{m.language.chooser}</span>
      {LOCALES.map((option) => (
        <button
          key={option}
          type="submit"
          name="locale"
          value={option}
          lang={option}
          aria-pressed={option === locale}
          className="rounded border border-[var(--line)] px-3 py-1 text-sm font-semibold aria-pressed:bg-[var(--paper-sunk)]"
        >
          {messages(option).language.name}
        </button>
      ))}
    </form>
  );
}
