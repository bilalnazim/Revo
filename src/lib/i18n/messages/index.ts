import type { Locale } from '../locale.ts';
import { en, type Messages } from './en.ts';
import { ko } from './ko.ts';

export type { Messages };

const ALL: Record<Locale, Messages> = { en, ko };

export function messages(locale: Locale): Messages {
  return ALL[locale];
}
