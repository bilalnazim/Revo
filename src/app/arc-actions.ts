'use server';

import { redirect } from 'next/navigation';

import {
  grantResultsAccess,
  passwordMatches,
  resultsConfigured,
  revokeResultsAccess,
} from '@/lib/arc/access';
import { ALL_QUESTIONS } from '@/lib/arc/questions';
import { submissionLimit } from '@/lib/arc/rate-limit';
import { saveResponse } from '@/lib/arc/store';
import { parseResponse, type Problem } from '@/lib/arc/validate';
import { requestAddress } from '@/lib/auth/request-address';
import { loginThrottle } from '@/lib/auth/throttle';
import { getMessages } from '@/lib/i18n/server';

export type SubmitResult = { ok: false; problems: Problem[] } | { ok: false; message: string };

/** Store a response, or say exactly which answers need attention. */
export async function submitSurvey(formData: FormData): Promise<SubmitResult> {
  const { locale, m } = await getMessages();
  const parsed = parseResponse(formData, ALL_QUESTIONS, m, locale);
  if (!parsed.ok) return { ok: false, problems: parsed.problems };

  // Counted only for complete responses, so a teacher fixing three missed
  // questions in a row is not counted three times.
  if (!submissionLimit().allow(await requestAddress())) {
    return { ok: false, message: m.survey.tooMany };
  }

  await saveResponse(parsed.answers);
  redirect('/arc/thanks');
}

export type ResultsResult = { ok: false; message: string };

/** Counted against the same guess limits as sign-in; it is a password too. */
export async function openResults(formData: FormData): Promise<ResultsResult> {
  const { m } = await getMessages();
  if (!resultsConfigured()) {
    return { ok: false, message: m.survey.resultsOff };
  }

  const throttle = loginThrottle();
  const address = await requestAddress();
  const wait = throttle.refusal('arc-results', address);
  if (wait !== null) return { ok: false, message: m.auth.tooManyAttempts(wait) };

  const password = String(formData.get('password') ?? '');
  if (!passwordMatches(password)) {
    throttle.failed('arc-results', address);
    return { ok: false, message: m.survey.wrongPassword };
  }

  throttle.succeeded('arc-results');
  await grantResultsAccess();
  redirect('/arc/results');
}

export async function closeResults(): Promise<void> {
  await revokeResultsAccess();
  redirect('/arc');
}
