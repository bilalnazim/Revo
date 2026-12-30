import { test } from 'node:test';
import assert from 'node:assert/strict';

import { guide } from '../capture/guidance.ts';
import { initialState, interpret, parseCount, reduce } from '../capture/session.ts';
import { bcp47, resolveLocale } from './locale.ts';
import { en } from './messages/en.ts';
import { ko } from './messages/ko.ts';

test('an explicit choice wins over the browser, and Korean is the default', () => {
  assert.equal(resolveLocale('en', 'ko-KR,ko;q=0.9'), 'en');
  assert.equal(resolveLocale('ko', 'en-US'), 'ko');
  assert.equal(resolveLocale(undefined, 'en-GB,en;q=0.8'), 'en');
  assert.equal(resolveLocale(undefined, 'ko-KR,ko;q=0.9,en;q=0.5'), 'ko');
  assert.equal(resolveLocale(undefined, 'fr-FR'), 'ko');
  assert.equal(resolveLocale(undefined, null), 'ko');
  assert.equal(resolveLocale('xx', null), 'ko', 'an unknown cookie is ignored');
  assert.equal(bcp47('ko'), 'ko-KR');
});

test('both dictionaries have the same keys, so no string can be missing in one language', () => {
  const keys = (value: unknown, path = ''): string[] =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.entries(value).flatMap(([k, v]) => keys(v, `${path}${k}.`))
      : [path.slice(0, -1)];
  assert.deepEqual(keys(ko).sort(), keys(en).sort());
});

test('a Korean capture session prompts and listens in Korean', () => {
  const start = initialState('ko');
  assert.match(start.prompt, /페이지.*문서/);

  const chose = reduce(start, { type: 'said', text: '문서로 할게요' });
  assert.equal(chose.phase, 'choosing-count');
  assert.match(chose.prompt, /끝/);

  const counted = reduce(chose, { type: 'said', text: '다섯 페이지요' });
  assert.equal(counted.expectedPages, 5);

  const done = reduce({ ...counted, expectedPages: null }, { type: 'said', text: '다 됐어요' });
  assert.equal(done.phase, 'cancelled', 'done with nothing captured cancels, in Korean too');
  assert.match(done.prompt, /저장하지 않았습니다/);

  assert.deepEqual(interpret('취소', 'framing', 'ko'), { type: 'cancel' });
  assert.deepEqual(interpret('다시 말해 주세요', 'framing', 'ko'), { type: 'repeat' });
  assert.deepEqual(interpret('한 장이요', 'choosing-mode', 'ko'), { type: 'chooseMode', mode: 'single' });
});

test('Korean page counts are read from digits and from number words', () => {
  assert.equal(parseCount('12 페이지', 'ko'), 12);
  assert.equal(parseCount('세 장', 'ko'), 3);
  assert.equal(parseCount('스물다섯 페이지', 'ko'), 25);
  assert.equal(parseCount('열두 장', 'ko'), 12);
  assert.equal(parseCount('많이요', 'ko'), null);
});

test('Korean directions take the right particle: 으로 after a consonant, 로 after a vowel', () => {
  assert.equal(ko.capture.moveDirection('left', true), '휴대전화를 왼쪽으로 조금 옮겨 주세요.');
  assert.equal(ko.capture.moveDirection('right', false), '휴대전화를 오른쪽으로 옮겨 주세요.');
  assert.equal(ko.capture.moveDirection('up', true), '휴대전화를 위로 조금 옮겨 주세요.');
  assert.equal(ko.capture.moveDirection('down', false), '휴대전화를 아래로 옮겨 주세요.');
});

test('framing guidance is spoken in the interface language', () => {
  const frame = { width: 160, height: 120 };
  assert.match(guide(null, frame, ko).message, /페이지가 보이지 않습니다/);
  assert.match(guide(null, frame, en).message, /cannot see the page yet/);
});
