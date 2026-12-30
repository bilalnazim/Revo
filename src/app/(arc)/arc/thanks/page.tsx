import type { Metadata } from 'next';

import { ForgetSurveyDraft } from '@/components/arc/SurveyForm';
import { getMessages } from '@/lib/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const { m } = await getMessages();
  return { title: m.titles.thanks };
}

export default async function ThanksPage() {
  const { m } = await getMessages();

  return (
    <>
      <h1 className="text-3xl font-bold">{m.titles.thanks}</h1>
      <p className="mt-3">{m.survey.thanksBody}</p>
      <ForgetSurveyDraft />
    </>
  );
}
