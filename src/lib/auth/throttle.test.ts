import { test } from 'node:test';
import assert from 'node:assert/strict';

import { Throttle } from './throttle.ts';

function clock(start = 1_000_000) {
  let now = start;
  return {
    now: () => now,
    advance(ms: number) {
      now += ms;
    },
  };
}

test('a fresh account may attempt', () => {
  const t = new Throttle();
  assert.equal(t.refusal('a@example.org', '10.0.0.1'), null);
});

test('ten failures against one account lock it, and say for how long', () => {
  const c = clock();
  const t = new Throttle(c.now);
  for (let i = 0; i < 9; i++) t.failed('a@example.org', '10.0.0.1');
  assert.equal(t.refusal('a@example.org', '10.0.0.1'), null, 'nine is still allowed');

  t.failed('a@example.org', '10.0.0.1');
  assert.equal(t.refusal('a@example.org', '10.0.0.1'), 15, 'fifteen minutes to wait');
});

test('the wait counts down and the lock expires', () => {
  const c = clock();
  const t = new Throttle(c.now);
  for (let i = 0; i < 10; i++) t.failed('a@example.org', '10.0.0.1');

  c.advance(14 * 60 * 1000);
  assert.equal(t.refusal('a@example.org', '10.0.0.1'), 1);

  c.advance(60 * 1000);
  assert.equal(t.refusal('a@example.org', '10.0.0.1'), null);
});

test('a success clears the account count', () => {
  const t = new Throttle();
  for (let i = 0; i < 9; i++) t.failed('a@example.org', '10.0.0.1');
  t.succeeded('a@example.org');
  for (let i = 0; i < 9; i++) t.failed('a@example.org', '10.0.0.1');
  assert.equal(t.refusal('a@example.org', '10.0.0.1'), null);
});

test('locking one account does not touch another', () => {
  const t = new Throttle();
  for (let i = 0; i < 10; i++) t.failed('a@example.org', '10.0.0.1');
  assert.equal(t.refusal('b@example.org', '10.0.0.2'), null);
});

test('one address guessing across many accounts is stopped too', () => {
  const t = new Throttle();
  for (let i = 0; i < 50; i++) t.failed(`user${i}@example.org`, '10.0.0.1');
  assert.notEqual(t.refusal('fresh@example.org', '10.0.0.1'), null);
  assert.equal(t.refusal('fresh@example.org', '10.0.0.2'), null, 'a different address is fine');
});

test('a success does not clear the address count', () => {
  // Otherwise one valid account would launder an address's guesses.
  const t = new Throttle();
  for (let i = 0; i < 50; i++) t.failed(`user${i}@example.org`, '10.0.0.1');
  t.succeeded('user0@example.org');
  assert.notEqual(t.refusal('fresh@example.org', '10.0.0.1'), null);
});
