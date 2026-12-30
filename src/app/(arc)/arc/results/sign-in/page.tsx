import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { ResultsSignInForm } from '@/components/arc/ResultsSignInForm';
import { hasResultsAccess, resultsConfigured } from '@/lib/arc/access';
import { getMessages } from '@/lib/i18n/server';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const { m } = await getMessages();
  return { title: m.titles.results };
}

export default async function ResultsSignInPage() {
  if (await hasResultsAccess()) redirect('/arc/results');
  const { m } = await getMessages();

  return (
    <>
      <h1 className="text-3xl font-bold">{m.survey.resultsHeading}</h1>
      {resultsConfigured() ? (
        <>
          <p className="mt-3 text-[var(--ink-soft)]">{m.survey.resultsIntro}</p>
          <ResultsSignInForm />
        </>
      ) : (
        <p className="mt-3">{m.survey.resultsOff}</p>
      )}
    </>
  );
}
