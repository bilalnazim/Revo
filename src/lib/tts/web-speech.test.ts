import { test } from 'node:test';
import assert from 'node:assert/strict';

import { chunkForSpeech } from './web-speech.ts';

test('a short passage is spoken as one utterance', () => {
  assert.deepEqual(chunkForSpeech('A short paragraph.'), ['A short paragraph.']);
});

test('an empty passage produces nothing to speak', () => {
  assert.deepEqual(chunkForSpeech('   '), []);
});

test('a long passage is split at sentence boundaries, keeping terminators', () => {
  const text =
    'The first sentence runs on for a while. The second sentence also runs on for a while. ' +
    'The third sentence is here too. And a fourth to push past the limit.';

  const chunks = chunkForSpeech(text, 80);

  assert.ok(chunks.length > 1);
  assert.ok(chunks.every((c) => c.length <= 80));
  // Nothing is lost or duplicated in the split.
  assert.equal(chunks.join(' ').replace(/\s+/g, ' '), text.replace(/\s+/g, ' ').trim());
});

test('a sentence longer than the limit is broken at word gaps', () => {
  const text = 'word '.repeat(60).trim();
  const chunks = chunkForSpeech(text, 50);

  assert.ok(chunks.every((c) => c.length <= 50));
  assert.equal(chunks.join(' ').replace(/\s+/g, ' '), text);
});

test('Korean full-width stops are treated as sentence boundaries', () => {
  const text = '첫 번째 문장입니다。두 번째 문장입니다。세 번째 문장입니다。네 번째 문장입니다。';
  const chunks = chunkForSpeech(text, 20);

  assert.ok(chunks.length > 1);
  assert.ok(chunks.every((c) => c.length <= 20));
});

test('a single unbroken run longer than the limit is still split', () => {
  const chunks = chunkForSpeech('x'.repeat(200), 50);

  assert.ok(chunks.every((c) => c.length <= 50));
  assert.equal(chunks.join(''), 'x'.repeat(200));
});
