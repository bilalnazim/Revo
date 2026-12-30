'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { isLocale, LOCALE_COOKIE } from '@/lib/i18n/locale';

/**
 * Remember the interface language and come back to the same page.
 *
 * A cookie rather than an account setting: it works before signing in, which
 * is when it matters most, and it is a property of the device someone is
 * holding rather than of who they are.
 */
export async function setLocale(formData: FormData): Promise<void> {
  const locale = formData.get('locale');
  const back = String(formData.get('back') ?? '/');

  if (isLocale(locale)) {
    const store = await cookies();
    store.set(LOCALE_COOKIE, locale, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 24 * 365,
    });
  }

  // Only ever a path on this site; anything else goes home.
  redirect(back.startsWith('/') && !back.startsWith('//') ? back : '/');
}
