/**
 * Turning a submitted form into a response, or into a list of what is wrong.
 *
 * Every problem carries the question it belongs to, so the form can list them
 * with links and mark the fields, and a message written to be read aloud in
 * the language the teacher is answering in. Nothing is stored unless every
 * answer is one the question actually offers.
 */

import { en } from '../i18n/messages/en.ts';
import type { Messages } from '../i18n/messages/index.ts';
import type { Locale } from '../i18n/locale.ts';
import { SCALE_POINTS, text, type Question } from './questions.ts';

export type Answer = string | string[];
export type Answers = Record<string, Answer>;

export interface Problem {
  id: string;
  message: string;
}

export type Parsed = { ok: true; answers: Answers } | { ok: false; problems: Problem[] };

const DEFAULT_TEXT_LIMIT = 2000;

/** What `FormData.getAll` gives us, without depending on the DOM type here. */
export interface FormValues {
  getAll(name: string): (string | { name?: string })[];
}

export function parseResponse(
  form: FormValues,
  questions: Question[],
  m: Messages = en,
  locale: Locale = 'en',
): Parsed {
  const answers: Answers = {};
  const problems: Problem[] = [];

  for (const q of questions) {
    const label = text(q.text, locale);
    const raw = form
      .getAll(q.id)
      .filter((v): v is string => typeof v === 'string')
      .map((v) => v.trim())
      .filter((v) => v.length > 0);

    switch (q.kind) {
      case 'choice': {
        const value = raw[0];
        if (!value) {
          if (q.required) problems.push({ id: q.id, message: m.survey.chooseOne(label) });
          break;
        }
        if (!q.options.some((o) => o.value === value)) {
          problems.push({ id: q.id, message: m.survey.notAChoice(label) });
          break;
        }
        answers[q.id] = value;
        break;
      }

      case 'multi': {
        const values = q.options.map((o) => o.value);
        if (raw.some((v) => !values.includes(v))) {
          problems.push({ id: q.id, message: m.survey.notAChoice(label) });
          break;
        }
        if (raw.length === 0) {
          if (q.required) problems.push({ id: q.id, message: m.survey.chooseAtLeastOne(label) });
          break;
        }
        // In the order the question lists them, not the order they were ticked.
        answers[q.id] = values.filter((v) => raw.includes(v));
        break;
      }

      case 'scale': {
        const value = raw[0];
        if (!value) {
          if (q.required) problems.push({ id: q.id, message: m.survey.choosePoint(label) });
          break;
        }
        const point = Number(value);
        if (!(SCALE_POINTS as readonly number[]).includes(point)) {
          problems.push({ id: q.id, message: m.survey.notOnScale(label) });
          break;
        }
        answers[q.id] = String(point);
        break;
      }

      case 'text': {
        const value = raw.join('\n');
        if (value.length === 0) {
          if (q.required) problems.push({ id: q.id, message: m.survey.writeSomething(label) });
          break;
        }
        const limit = q.maxLength ?? DEFAULT_TEXT_LIMIT;
        if (value.length > limit) {
          problems.push({ id: q.id, message: m.survey.tooLong(label, limit) });
          break;
        }
        answers[q.id] = value;
        break;
      }
    }
  }

  return problems.length > 0 ? { ok: false, problems } : { ok: true, answers };
}
