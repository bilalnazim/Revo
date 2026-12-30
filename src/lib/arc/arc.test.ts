import { test } from 'node:test';
import assert from 'node:assert/strict';

import { summarise } from './aggregate.ts';
import { cell, toCsv, type StoredResponse } from './csv.ts';
import { ALL_QUESTIONS, SURVEY, type Question } from './questions.ts';

const t = (en: string) => ({ en, ko: en });
const o = (value: string) => ({ value, label: t(value) });

const QUESTIONS: Question[] = [
  { id: 'level', kind: 'choice', text: t('Level'), options: [o('primary'), o('secondary')], required: true },
  { id: 'uses', kind: 'multi', text: t('Uses'), options: [o('planning'), o('marking')] },
  { id: 'concern', kind: 'scale', text: t('Concern'), low: t('None'), high: t('Lots'), required: true },
  { id: 'comments', kind: 'text', text: t('Comments') },
];

const RESPONSES: StoredResponse[] = [
  {
    id: 'r1',
    submittedAt: '2026-09-11 10:00:00',
    answers: { level: 'primary', uses: ['planning', 'marking'], concern: '5', comments: 'Fine, "mostly"\nreally' },
  },
  { id: 'r2', submittedAt: '2026-09-11 10:05:00', answers: { level: 'primary', concern: '3' } },
  { id: 'r3', submittedAt: '2026-09-11 10:10:00', answers: { level: 'secondary', uses: ['marking'], concern: '4', comments: '괜찮아요' } },
];

test('CSV has one column per question, named by id, and one row per response', () => {
  const csv = toCsv(QUESTIONS, RESPONSES);
  const lines = csv.split('\r\n').filter(Boolean);
  assert.equal(lines[0], '﻿response,submitted_at,level,uses,concern,comments');
  assert.equal(lines.length, 4);
  assert.equal(lines[2], 'r2,2026-09-11 10:05:00,primary,,3,');
  assert.equal(lines[3], 'r3,2026-09-11 10:10:00,secondary,marking,4,괜찮아요');
});

test('cells with commas, quotes or line breaks are quoted and quotes doubled', () => {
  assert.equal(cell('plain'), 'plain');
  assert.equal(cell('a, b'), '"a, b"');
  assert.equal(cell('say "hi"'), '"say ""hi"""');
  assert.equal(cell('two\nlines'), '"two\nlines"');
  const csv = toCsv(QUESTIONS, RESPONSES.slice(0, 1));
  assert.ok(csv.includes('"planning; marking"') === false, 'joined choices need no quoting');
  assert.ok(csv.includes('"Fine, ""mostly""\nreally"'));
});

test('choices are counted per option value, including options nobody chose', () => {
  const [level, uses] = summarise(QUESTIONS, RESPONSES);
  assert.deepEqual(level, {
    id: 'level',
    kind: 'choice',
    answered: 3,
    counts: [
      { option: 'primary', count: 2 },
      { option: 'secondary', count: 1 },
    ],
  });
  assert.equal(uses.kind, 'multi');
  if (uses.kind !== 'multi') return;
  assert.equal(uses.answered, 2);
  assert.deepEqual(uses.counts, [
    { option: 'planning', count: 1 },
    { option: 'marking', count: 2 },
  ]);
});

test('scales report a distribution and a mean, and an empty scale has no mean', () => {
  const concern = summarise(QUESTIONS, RESPONSES)[2];
  assert.equal(concern.kind, 'scale');
  if (concern.kind !== 'scale') return;
  assert.equal(concern.mean, 4);
  assert.deepEqual(
    concern.counts.map((c) => c.count),
    [0, 0, 1, 1, 1],
  );

  const empty = summarise(QUESTIONS, [])[2];
  assert.equal(empty.kind === 'scale' && empty.mean, null);
});

test('free text is listed as written', () => {
  const comments = summarise(QUESTIONS, RESPONSES)[3];
  assert.equal(comments.kind, 'text');
  if (comments.kind !== 'text') return;
  assert.deepEqual(comments.texts, ['Fine, "mostly"\nreally', '괜찮아요']);
});

test('the shipped survey has unique ids and values, both languages, and asks for neither a name nor a school', () => {
  const ids = ALL_QUESTIONS.map((q) => q.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const q of ALL_QUESTIONS) {
    assert.doesNotMatch(q.text.en, /\b(your name|school name|which school)\b/i, q.id);
    assert.ok(q.text.ko.length > 0, `${q.id} has Korean`);
    if (q.kind === 'choice' || q.kind === 'multi') {
      const values = q.options.map((x) => x.value);
      assert.equal(new Set(values).size, values.length, `${q.id} option values are unique`);
      for (const x of q.options) assert.ok(x.label.ko.length > 0 && x.label.en.length > 0);
    }
  }
  assert.ok(SURVEY.sections.length > 0);
});
