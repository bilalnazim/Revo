import type { Metadata } from 'next';

import { SurveyForm } from '@/components/arc/SurveyForm';
import { SURVEY, text } from '@/lib/arc/questions';
import { getMessages } from '@/lib/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await getMessages();
  return { title: text(SURVEY.title, locale) };
}

export default async function SurveyPage() {
  const { locale } = await getMessages();

  return (
    <>
      <h1 className="text-3xl font-bold">{text(SURVEY.title, locale)}</h1>
      <p className="mt-3 text-[var(--ink-soft)]">{text(SURVEY.intro, locale)}</p>
      <SurveyForm survey={SURVEY} />
    </>
  );
}
