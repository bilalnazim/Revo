import { test } from 'node:test';
import assert from 'node:assert/strict';

import { isEcho } from './listen.ts';

const prompt = 'Good, page 1 is saved. Next page, or done?';

test("Revo's own prompt coming back through the microphone is ignored", () => {
  assert.equal(isEcho('good page 1 is saved next page or done', prompt, 800), true);
});

test('a short command always gets through, even straight after a prompt', () => {
  assert.equal(isEcho('done', prompt, 300), false);
  assert.equal(isEcho('next page', prompt, 300), false);
});

test('a real answer that only shares a word or two is kept', () => {
  assert.equal(isEcho('I think that was the last one so done', prompt, 500), false);
});

test('long after speaking, nothing is treated as an echo', () => {
  assert.equal(isEcho('good page 1 is saved next page or done', prompt, 9000), false);
});

test('Korean echoes are caught too', () => {
  const ko = '좋습니다. 1페이지를 저장했습니다. 다음 페이지로 갈까요, 끝낼까요?';
  assert.equal(isEcho('좋습니다 1페이지를 저장했습니다 다음 페이지로 갈까요', ko, 600), true);
  assert.equal(isEcho('다음', ko, 600), false);
});

test('a command that shares only little words with what Revo just said is not an echo', () => {
  const spoken = 'Bottom-right corner. Move it down to reach the page corner. 69% from the left, 85% from the top.';
  // Regression (live voice test, 2026-12-21): dropped as an echo.
  assert.equal(isEcho('snap it to the corner', spoken, 500), false);
  // Revo's own sentence coming back is still caught.
  assert.equal(isEcho('move it down to reach the page corner', spoken, 500), true);
});
