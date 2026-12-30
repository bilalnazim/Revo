'use client';

import { useEffect, useRef } from 'react';

/**
 * The last resort: the root layout itself failed. Rendered with its own
 * document, without the app's stylesheet or its language context, so the few
 * styles it needs are inline and it speaks both languages, Korean first. Kept
 * as plain as possible for the same reason error.tsx exists -- a failure that
 * cannot be heard is the worst kind.
 */
export default function GlobalError({ retry }: { error: Error; retry: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    heading.current?.focus();
  }, []);

  return (
    <html lang="ko">
      <body
        style={{
          fontFamily: 'system-ui, sans-serif',
          fontSize: '18px',
          lineHeight: 1.6,
          maxWidth: '40rem',
          margin: '0 auto',
          padding: '2rem 1rem',
        }}
      >
        <title>Revo를 불러오지 못했습니다 — Revo could not load</title>
        <main role="alert">
          <h1 ref={heading} tabIndex={-1}>
            Revo를 불러오지 못했습니다
          </h1>
          <p>서버에서 문제가 생겼습니다. 저장한 내용은 잃어버리지 않았습니다. 다시 시도하면 보통 됩니다.</p>
          <p>
            <button
              type="button"
              onClick={retry}
              style={{ fontSize: '1rem', padding: '0.75rem 1.25rem', fontWeight: 600 }}
            >
              다시 시도
            </button>
          </p>
          <section lang="en">
            <h2>Revo could not load</h2>
            <p>
              Something went wrong on the server. Nothing you saved has been lost. Trying again
              usually works.
            </p>
            <p>
              <button
                type="button"
                onClick={retry}
                style={{ fontSize: '1rem', padding: '0.75rem 1.25rem', fontWeight: 600 }}
              >
                Try again
              </button>
            </p>
          </section>
        </main>
      </body>
    </html>
  );
}
