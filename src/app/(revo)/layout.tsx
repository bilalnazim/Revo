import type { Metadata } from 'next';
import Link from 'next/link';

import '../globals.css';
import { AnnouncerProvider } from '@/components/a11y/Announcer';
import { LanguageSwitch } from '@/components/LanguageSwitch';
import { SignOutButton } from '@/components/SignOutButton';
import { getCurrentUser } from '@/lib/auth/session';
import { LocaleProvider } from '@/lib/i18n/client';
import { getMessages } from '@/lib/i18n/server';

/**
 * Next announces the page title on client-side navigation, so a distinct title
 * per page is what tells a screen reader user the route changed.
 */
export const metadata: Metadata = {
  title: { default: 'Revo', template: '%s — Revo' },
  description: 'Upload a document and listen to it, with navigation you control.',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [user, { locale, m }] = await Promise.all([getCurrentUser(), getMessages()]);

  return (
    // The document language follows the interface language, so a screen
    // reader picks a Korean voice for a Korean interface. Document *content*
    // carries its own lang on each block, whatever the interface is in.
    <html lang={locale}>
      <body className="min-h-screen">
        <LocaleProvider locale={locale}>
          <AnnouncerProvider>
            {/* First thing in the tab order: a way past the navigation. */}
            <a
              href="#main"
              className="visually-hidden-focusable absolute left-4 top-4 z-50 rounded bg-[var(--accent)] px-4 py-3 font-semibold text-[var(--accent-ink)]"
            >
              {m.nav.skip}
            </a>

            <header className="border-b border-[var(--line)]">
              <nav
                aria-label="Main"
                className="mx-auto flex max-w-3xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-4"
              >
                <Link href="/" className="font-bold underline-offset-4 hover:underline">
                  {m.nav.brand}
                </Link>

                {user ? (
                  <>
                    {/*
                      Three places, split by purpose rather than by how a document
                      arrived. Adding a document and photographing pages are
                      actions rather than places, and live inside Reading.
                    */}
                    <Link href="/" className="underline-offset-4 hover:underline">
                      {m.nav.reading}
                    </Link>
                    <Link href="/papers" className="underline-offset-4 hover:underline">
                      {m.nav.papers}
                    </Link>
                    <Link href="/explore" className="underline-offset-4 hover:underline">
                      {m.nav.explore}
                    </Link>
                    {/*
                      The address is announced as part of the sign-out control's
                      name rather than sitting loose in the navigation, so it is
                      available on demand instead of being read on every visit.
                    */}
                    <SignOutButton email={user.email} />
                  </>
                ) : (
                  <>
                    <Link href="/sign-in" className="underline-offset-4 hover:underline">
                      {m.nav.signIn}
                    </Link>
                    <Link href="/sign-up" className="underline-offset-4 hover:underline">
                      {m.nav.createAccount}
                    </Link>
                  </>
                )}

                <LanguageSwitch />
              </nav>
            </header>

            {/*
              tabIndex -1 makes the region focusable by script but keeps it out of
              the tab order, so the skip link lands here and focus has somewhere
              to return to after an element is removed from the page.
            */}
            <main id="main" tabIndex={-1} className="mx-auto max-w-3xl px-4 py-8">
              {children}
            </main>
          </AnnouncerProvider>
        </LocaleProvider>
      </body>
    </html>
  );
}
