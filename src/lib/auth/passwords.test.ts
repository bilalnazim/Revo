import { test } from 'node:test';
import assert from 'node:assert/strict';

import { hashPassword, passwordProblem, verifyPassword } from './passwords.ts';

test('a password verifies against its own hash', async () => {
  const hash = await hashPassword('a short phrase I will remember');
  assert.equal(await verifyPassword('a short phrase I will remember', hash), true);
});

test('a wrong password does not verify', async () => {
  const hash = await hashPassword('a short phrase I will remember');
  assert.equal(await verifyPassword('a short phrase I will remembe', hash), false);
  assert.equal(await verifyPassword('', hash), false);
});

test('the same password hashes differently every time', async () => {
  // Distinct salts, so identical passwords are not identifiable in the table.
  const [a, b] = await Promise.all([hashPassword('same password here'), hashPassword('same password here')]);
  assert.notEqual(a, b);
  assert.equal(await verifyPassword('same password here', a), true);
  assert.equal(await verifyPassword('same password here', b), true);
});

test('the stored hash records its cost parameters', async () => {
  // So they can be raised later without invalidating existing passwords.
  const hash = await hashPassword('a short phrase I will remember');
  const [scheme, n, r, p] = hash.split('$');
  assert.equal(scheme, 'scrypt');
  assert.equal(Number(n), 16384);
  assert.equal(Number(r), 8);
  assert.equal(Number(p), 1);
});

test('a malformed or empty stored hash is rejected rather than throwing', async () => {
  assert.equal(await verifyPassword('anything', ''), false);
  assert.equal(await verifyPassword('anything', 'not-a-hash'), false);
  assert.equal(await verifyPassword('anything', 'bcrypt$1$2$3$4$5'), false);
  assert.equal(await verifyPassword('anything', 'scrypt$x$y$z$!!!$!!!'), false);
});

test('passwords differing only in Unicode normalisation still match', async () => {
  // The same character can be typed as one code point or as a base plus a
  // combining mark, depending on the keyboard or input method. A Korean or
  // accented password should not depend on which one the device produced.
  const composed = 'café password here';
  const decomposed = 'café password here';
  assert.notEqual(composed, decomposed);

  const hash = await hashPassword(composed);
  assert.equal(await verifyPassword(decomposed, hash), true);
});

test('length is the only rule, and it is stated in plain language', () => {
  assert.equal(passwordProblem('short'), 'too-short');
  assert.equal(passwordProblem('a passphrase that is long enough'), null);
  assert.equal(passwordProblem('x'.repeat(201)), 'too-long');
});
