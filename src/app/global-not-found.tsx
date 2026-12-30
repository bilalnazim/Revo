import type { Metadata } from 'next';

import './globals.css';

/**
 * A URL that matches nothing at all.
 *
 * With two root layouts -- Revo's and the survey's -- there is no single
 * layout for Next to compose a 404 from, so without this file an unmatched
 * URL gets Next's bare default: no skip link, no landmarks, and a heading
 * that reads "404". This one is a real page with a way out. It is rendered
 * outside any layout and so outside the language context; it speaks both
 * languages, Korean first, each section marked with its own lang.
 */
export const metadata: Metadata = {
  title: '페이지를 찾을 수 없음 — Page not found — Revo',
};

export default function GlobalNotFound() {
  return (
    <html lang="ko">
      <body className="min-h-screen">
        <main id="main" className="mx-auto flex max-w-3xl flex-col gap-10 px-4 py-8">
          <section>
            <h1 className="text-3xl font-bold">이 주소에는 페이지가 없습니다</h1>
            <p className="mt-3">링크가 오래되었거나 주소를 잘못 입력했을 수 있습니다. 사용자 쪽 문제는 아닙니다.</p>
            <p className="mt-6 flex flex-wrap gap-6">
              {/* Rendered outside any layout and router, so a plain link is the only kind that works. */}
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
              <a href="/" className="font-semibold text-[var(--accent)] underline">
                Revo로 가기
              </a>
              <a href="/arc" className="font-semibold text-[var(--accent)] underline">
                교사 설문으로 가기
              </a>
            </p>
          </section>
          <section lang="en">
            <h2 className="text-2xl font-bold">There is no page at this address</h2>
            <p className="mt-3">
              The link may be old, or the address mistyped. Nothing has gone wrong on your side.
            </p>
            <p className="mt-6 flex flex-wrap gap-6">
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
              <a href="/" className="font-semibold text-[var(--accent)] underline">
                Go to Revo
              </a>
              <a href="/arc" className="font-semibold text-[var(--accent)] underline">
                Go to the teacher survey
              </a>
            </p>
          </section>
        </main>
      </body>
    </html>
  );
}
