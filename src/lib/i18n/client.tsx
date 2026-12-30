'use client';

import { createContext, useContext, type ReactNode } from 'react';

import { bcp47, type Locale } from './locale';
import { messages, type Messages } from './messages';

interface LocaleValue {
  locale: Locale;
  /** BCP 47, for the speech synthesiser and speech recognition. */
  tag: string;
  m: Messages;
}

const LocaleContext = createContext<LocaleValue | null>(null);

/** Rendered by each root layout with the locale the server resolved. */
export function LocaleProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  return (
    <LocaleContext.Provider value={{ locale, tag: bcp47(locale), m: messages(locale) }}>
      {children}
    </LocaleContext.Provider>
  );
}

export function useLocale(): LocaleValue {
  const value = useContext(LocaleContext);
  if (!value) throw new Error('useLocale must be used inside <LocaleProvider>');
  return value;
}

/** The strings, which is all most components need. */
export function useMessages(): Messages {
  return useLocale().m;
}
