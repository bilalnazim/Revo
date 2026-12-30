import { test } from 'node:test';
import assert from 'node:assert/strict';

import { ko } from '../i18n/messages/ko.ts';
import type { Question } from './questions.ts';
import { parseResponse } from './validate.ts';

const t = (en: string, k = en) => ({ en, ko: k });
const o = (value: string) => ({ value, label: t(value) });

const QUESTIONS: Question[] = [
  { id: 'level', kind: 'choice', text: t('Level', '학교급'), options: [o('primary'), o('secondary')], required: true },
  { id: 'uses', kind: 'multi', text: t('Uses'), options: [o('planning'), o('marking'), o('other')] },
  { id: 'concern', kind: 'scale', text: t('Concern'), low: t('None'), high: t('Lots'), required: true },
  { id: 'comments', kind: 'text', text: t('Comments'), maxLength: 20 },
];

function form(values: Record<string, string | string[]>) {
  return {
    getAll: (name: string) => {
      const v = values[name];
      return v === undefined ? [] : Array.isArray(v) ? v : [v];
    },
  };
}

test('a complete response comes back as answers keyed by question id', () => {
  const parsed = parseResponse(
    form({ level: 'primary', uses: ['marking', 'planning'], concern: '4', comments: ' fine ' }),
    QUESTIONS,
  );
  assert.deepEqual(parsed, {
    ok: true,
    answers: { level: 'primary', uses: ['planning', 'marking'], concern: '4', comments: 'fine' },
  });
});

test('required questions left blank are reported, each by id, with the question named', () => {
  const parsed = parseResponse(form({ uses: ['other'] }), QUESTIONS);
  assert.equal(parsed.ok, false);
  if (parsed.ok) return;
  assert.deepEqual(
    parsed.problems.map((p) => p.id),
    ['level', 'concern'],
  );
  assert.match(parsed.problems[0].message, /"Level"/);
});

test('problems are worded in the language the teacher is answering in', () => {
  const parsed = parseResponse(form({}), QUESTIONS, ko, 'ko');
  assert.equal(parsed.ok, false);
  if (parsed.ok) return;
  assert.match(parsed.problems[0].message, /"학교급"/);
  assert.match(parsed.problems[0].message, /골라 주세요/);
});

test('optional questions may be left blank and are then absent', () => {
  const parsed = parseResponse(form({ level: 'primary', concern: '1' }), QUESTIONS);
  assert.deepEqual(parsed, { ok: true, answers: { level: 'primary', concern: '1' } });
});

test('an answer that is not one of the choices is refused rather than stored', () => {
  const parsed = parseResponse(
    form({ level: 'tertiary', uses: ['marking', 'sabotage'], concern: '9' }),
    QUESTIONS,
  );
  assert.equal(parsed.ok, false);
  if (parsed.ok) return;
  assert.deepEqual(
    parsed.problems.map((p) => p.id),
    ['level', 'uses', 'concern'],
  );
});

test('free text over the limit is refused with the limit stated', () => {
  const parsed = parseResponse(
    form({ level: 'primary', concern: '3', comments: 'x'.repeat(21) }),
    QUESTIONS,
  );
  assert.equal(parsed.ok, false);
  if (parsed.ok) return;
  assert.match(parsed.problems[0].message, /20 characters/);
});

test('nothing but the listed questions is kept', () => {
  const parsed = parseResponse(
    form({ level: 'primary', concern: '3', name: 'Someone', school: 'Somewhere' }),
    QUESTIONS,
  );
  assert.deepEqual(parsed, { ok: true, answers: { level: 'primary', concern: '3' } });
});
