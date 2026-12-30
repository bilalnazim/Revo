import { cookies, headers } from 'next/headers';

import { messages, type Messages } from './messages/index.ts';
import { LOCALE_COOKIE, resolveLocale, type Locale } from './locale.ts';

/** The interface language for this request. Usable in pages and actions. */
export async function getLocale(): Promise<Locale> {
  const [store, list] = await Promise.all([cookies(), headers()]);
  return resolveLocale(store.get(LOCALE_COOKIE)?.value, list.get('accept-language'));
}

/** The locale and its strings together, since nearly every caller wants both. */
export async function getMessages(): Promise<{ locale: Locale; m: Messages }> {
  const locale = await getLocale();
  return { locale, m: messages(locale) };
}
