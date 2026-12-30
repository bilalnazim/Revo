/**
 * Responses as a spreadsheet: one row per response, one column per question,
 * columns named by question id so they are stable however the wording is
 * edited later. Multiple choices are joined with "; ".
 *
 * Starts with a byte order mark, because Excel otherwise reads UTF-8 Korean
 * as mojibake, and that is exactly the spreadsheet most likely to be opened.
 */

import type { Question } from './questions.ts';
import type { Answers } from './validate.ts';

export interface StoredResponse {
  id: string;
  submittedAt: string;
  answers: Answers;
}

export function cell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export function toCsv(questions: Question[], responses: StoredResponse[]): string {
  const header = ['response', 'submitted_at', ...questions.map((q) => q.id)];

  const rows = responses.map((r) => [
    r.id,
    r.submittedAt,
    ...questions.map((q) => {
      const a = r.answers[q.id];
      return a === undefined ? '' : Array.isArray(a) ? a.join('; ') : a;
    }),
  ]);

  return '﻿' + [header, ...rows].map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n';
}
