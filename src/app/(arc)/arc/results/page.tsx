import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { closeResults } from '@/app/arc-actions';
import { hasResultsAccess } from '@/lib/arc/access';
import { summarise } from '@/lib/arc/aggregate';
import { ALL_QUESTIONS, SURVEY, text } from '@/lib/arc/questions';
import { listResponses } from '@/lib/arc/store';
import { getMessages } from '@/lib/i18n/server';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const { m } = await getMessages();
  return { title: m.titles.results };
}

/**
 * The simple aggregate view. Real tables with captions, so a screen reader
 * user can move through counts cell by cell; free text listed as written.
 */
export default async function ResultsPage() {
  if (!(await hasResultsAccess())) redirect('/arc/results/sign-in');
  const { locale, m } = await getMessages();

  const responses = await listResponses();
  const summaries = summarise(ALL_QUESTIONS, responses);
  const byId = new Map(summaries.map((s) => [s.id, s]));

  return (
    <>
      <h1 className="text-3xl font-bold">{m.survey.resultsHeading}</h1>
      <p className="mt-2 text-[var(--ink-soft)]">
        {m.survey.responsesTo(responses.length, text(SURVEY.title, locale))}
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-4">
        <a
          href="/arc/results/export"
          className="rounded bg-[var(--accent)] px-5 py-3 font-semibold text-[var(--accent-ink)]"
        >
          {m.survey.download}
        </a>
        <form action={closeResults}>
          <button
            type="submit"
            className="rounded border border-[var(--line)] px-5 py-3 font-semibold"
          >
            {m.survey.close}
          </button>
        </form>
      </div>

      {SURVEY.sections.map((section) => (
        <section key={section.title.en} className="mt-10">
          <h2 className="text-2xl font-bold">{text(section.title, locale)}</h2>

          {section.questions.map((q) => {
            const s = byId.get(q.id);
            if (!s) return null;
            const label = text(q.text, locale);

            if (s.kind === 'text') {
              return (
                <div key={q.id} className="mt-6">
                  <h3 className="text-lg font-semibold">{label}</h3>
                  <p className="text-[var(--ink-soft)]">{m.survey.answers(s.answered)}</p>
                  {s.texts.length > 0 && (
                    <ul className="mt-2 flex list-disc flex-col gap-2 pl-6">
                      {s.texts.map((t, i) => (
                        <li key={i} className="whitespace-pre-wrap">
                          {t}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            }

            const low = q.kind === 'scale' ? text(q.low, locale) : '';
            const high = q.kind === 'scale' ? text(q.high, locale) : '';
            const options = q.kind === 'choice' || q.kind === 'multi' ? q.options : [];
            const labelFor = (value: string) =>
              q.kind === 'scale'
                ? value === '1'
                  ? `1, ${low}`
                  : value === '5'
                    ? `5, ${high}`
                    : value
                : text(options.find((o) => o.value === value)?.label ?? { en: value, ko: value }, locale);

            return (
              <table key={q.id} className="mt-6 w-full border-collapse text-left">
                <caption className="text-left text-lg font-semibold">
                  {label}
                  <span className="block text-base font-normal text-[var(--ink-soft)]">
                    {m.survey.answered(s.answered)}
                    {s.kind === 'scale' && s.mean !== null ? m.survey.average(s.mean, low, high) : ''}.
                  </span>
                </caption>
                <thead>
                  <tr>
                    <th scope="col" className="border-b border-[var(--line)] py-2 pr-4">
                      {m.survey.colAnswer}
                    </th>
                    <th scope="col" className="border-b border-[var(--line)] py-2 pr-4">
                      {m.survey.colCount}
                    </th>
                    <th scope="col" className="border-b border-[var(--line)] py-2">
                      {m.survey.colShare}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {s.counts.map((c) => (
                    <tr key={c.option}>
                      <th scope="row" className="py-2 pr-4 font-normal">
                        {labelFor(c.option)}
                      </th>
                      <td className="py-2 pr-4">{c.count}</td>
                      <td className="py-2">
                        {s.answered === 0 ? '–' : `${Math.round((c.count / s.answered) * 100)}%`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            );
          })}
        </section>
      ))}
    </>
  );
}
