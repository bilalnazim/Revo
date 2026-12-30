import { test } from 'node:test';
import assert from 'node:assert/strict';

import { RateLimit } from './rate-limit.ts';

test('the limit is per key and per window', () => {
  let now = 0;
  const limit = new RateLimit(3, 1000, () => now);

  assert.equal(limit.allow('a'), true);
  assert.equal(limit.allow('a'), true);
  assert.equal(limit.allow('a'), true);
  assert.equal(limit.allow('a'), false, 'the fourth in the window is refused');
  assert.equal(limit.allow('b'), true, 'another key is unaffected');

  now = 1000;
  assert.equal(limit.allow('a'), true, 'a new window starts');
});
