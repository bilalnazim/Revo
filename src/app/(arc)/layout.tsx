import type { Metadata } from 'next';

import '../globals.css';
import { AnnouncerProvider } from '@/components/a11y/Announcer';
import { LanguageSwitch } from '@/components/LanguageSwitch';
import { LocaleProvider } from '@/lib/i18n/client';
import { getMessages } from '@/lib/i18n/server';

/**
 * The survey's own root layout. It shares Revo's stylesheet, live regions and
 * focus rules, and nothing else: a teacher answering a survey should not see
 * a reading tool's sign-in, and a reader should not see a survey.
 */
export const metadata: Metadata = {
  title: { default: 'ARC teacher survey', template: '%s — ARC survey' },
  description: 'A short survey for teachers on AI in the classroom.',
};

export default async function ArcLayout({ children }: { children: React.ReactNode }) {
  const { locale, m } = await getMessages();

  return (
    <html lang={locale}>
      <body className="min-h-screen">
        <LocaleProvider locale={locale}>
          <AnnouncerProvider>
            <a
              href="#main"
              className="visually-hidden-focusable absolute left-4 top-4 z-50 rounded bg-[var(--accent)] px-4 py-3 font-semibold text-[var(--accent-ink)]"
            >
              {m.nav.skip}
            </a>

            <header className="border-b border-[var(--line)]">
              <nav aria-label="Main" className="mx-auto flex max-w-3xl items-center gap-6 px-4 py-4">
                <a href="/arc" className="font-bold underline-offset-4 hover:underline">
                  {m.nav.survey}
                </a>
                <LanguageSwitch />
              </nav>
            </header>

            <main id="main" tabIndex={-1} className="mx-auto max-w-3xl px-4 py-8">
              {children}
            </main>
          </AnnouncerProvider>
        </LocaleProvider>
      </body>
    </html>
  );
}
