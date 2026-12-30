import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';

import { batchBlocks, decodeEntities, GoogleTranslator } from './google-translate.ts';
import { TranslationError } from './types.ts';
import type { Block } from '../documents/types.ts';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

interface Captured {
  bodies: Record<string, unknown>[];
  url?: string;
}

/** Echoes each segment back with a marker, so mapping can be checked exactly. */
function stubTranslate(captured: Captured, transform = (text: string) => `[ko] ${text}`) {
  globalThis.fetch = (async (url: string, init: { body: string }) => {
    captured.url = String(url);
    const body = JSON.parse(init.body);
    captured.bodies.push(body);
    return {
      ok: true,
      status: 200,
      json: async () => ({
        data: { translations: (body.q as string[]).map((q) => ({ translatedText: transform(q) })) },
      }),
    };
  }) as unknown as typeof fetch;
}

function blocks(texts: string[]): Block[] {
  return texts.map((text, index) => ({
    index,
    role: 'paragraph' as const,
    text,
    page: 1,
    lang: 'en',
  }));
}

test('blocks come back translated with their index and role intact', async () => {
  const captured: Captured = { bodies: [] };
  stubTranslate(captured);

  const input = blocks(['First paragraph.', 'Second paragraph.']);
  const output = await new GoogleTranslator('k').translate(input, { from: 'en', to: 'ko' });

  assert.equal(output.length, 2);
  assert.deepEqual(
    output.map((b) => b.text),
    ['[ko] First paragraph.', '[ko] Second paragraph.'],
  );
  // Indices are what every bookmark and the saved position point at.
  assert.deepEqual(
    output.map((b) => b.index),
    [0, 1],
  );
  assert.ok(output.every((b) => b.lang === 'ko'));
  assert.ok(output.every((b) => b.role === 'paragraph'));
  assert.ok(output.every((b) => b.page === 1));
});

test('the request names the direction and asks for plain text', async () => {
  const captured: Captured = { bodies: [] };
  stubTranslate(captured);

  await new GoogleTranslator('secret').translate(blocks(['Hello.']), { from: 'ko', to: 'en' });

  assert.match(captured.url ?? '', /translation\.googleapis\.com/);
  assert.match(captured.url ?? '', /key=secret/);
  assert.equal(captured.bodies[0].source, 'ko');
  assert.equal(captured.bodies[0].target, 'en');
  // Not HTML: asking for HTML has punctuation come back as entities, which then
  // get read aloud as "ampersand".
  assert.equal(captured.bodies[0].format, 'text');
});

test('all four supported directions are carried through', async () => {
  for (const [from, to] of [
    ['en', 'ko'],
    ['ko', 'en'],
    ['en', 'es'],
    ['es', 'en'],
  ] as const) {
    const captured: Captured = { bodies: [] };
    stubTranslate(captured, (text) => `${to}:${text}`);

    const output = await new GoogleTranslator('k').translate(blocks(['A line.']), { from, to });
    assert.equal(output[0].lang, to);
    assert.equal(output[0].text, `${to}:A line.`);
    assert.equal(captured.bodies[0].source, from);
  }
});

test('a long document is split into several requests, losing nothing', async () => {
  const captured: Captured = { bodies: [] };
  stubTranslate(captured);

  const many = blocks(Array.from({ length: 250 }, (_, i) => `Paragraph number ${i}.`));
  const output = await new GoogleTranslator('k').translate(many, { from: 'en', to: 'ko' });

  assert.ok(captured.bodies.length > 1, 'expected more than one request');
  assert.equal(output.length, 250);
  // Order is preserved across the batch boundaries.
  assert.equal(output[0].text, '[ko] Paragraph number 0.');
  assert.equal(output[249].text, '[ko] Paragraph number 249.');
  output.forEach((block, i) => assert.equal(block.index, i));
});

test('a short reply is refused rather than silently shifting every bookmark', async () => {
  // The failure that matters: dropping one block renumbers everything after it,
  // so a saved position and every bookmark would quietly point somewhere else.
  globalThis.fetch = (async () => ({
    ok: true,
    status: 200,
    json: async () => ({ data: { translations: [{ translatedText: 'only one' }] } }),
  })) as unknown as typeof fetch;

  await assert.rejects(
    () => new GoogleTranslator('k').translate(blocks(['One.', 'Two.', 'Three.']), { from: 'en', to: 'ko' }),
    (error: TranslationError) => {
      assert.equal(error.code, 'provider-failed');
      assert.match(error.message, /incomplete/i);
      return true;
    },
  );
});

test('an unreachable service is explained, not swallowed', async () => {
  globalThis.fetch = (async () => {
    throw new Error('network down');
  }) as unknown as typeof fetch;

  await assert.rejects(
    () => new GoogleTranslator('k').translate(blocks(['One.']), { from: 'en', to: 'ko' }),
    (error: TranslationError) => {
      assert.equal(error.code, 'provider-failed');
      assert.match(error.message, /could not be reached/i);
      return true;
    },
  );
});

test('an error in the response body is treated as a failure', async () => {
  globalThis.fetch = (async () => ({
    ok: true,
    status: 200,
    json: async () => ({ error: { message: 'API key not valid' } }),
  })) as unknown as typeof fetch;

  await assert.rejects(
    () => new GoogleTranslator('k').translate(blocks(['One.']), { from: 'en', to: 'ko' }),
    (error: TranslationError) => {
      assert.doesNotMatch(error.message, /API key/);
      return true;
    },
  );
});

test('entities that arrive despite text mode are decoded before they are spoken', () => {
  assert.equal(decodeEntities('It&#39;s here'), "It's here");
  assert.equal(decodeEntities('&quot;quoted&quot;'), '"quoted"');
  assert.equal(decodeEntities('a &amp; b'), 'a & b');
  assert.equal(decodeEntities('&lt;tag&gt;'), '<tag>');
});

test('batching respects both the segment and character limits', () => {
  const bySegments = batchBlocks(blocks(Array.from({ length: 25 }, () => 'short')), 10, 100000);
  assert.equal(bySegments.length, 3);
  assert.ok(bySegments.every((batch) => batch.length <= 10));

  const long = blocks(Array.from({ length: 6 }, () => 'x'.repeat(400)));
  const byChars = batchBlocks(long, 100, 1000);
  assert.ok(byChars.length > 1);
  // Nothing is dropped, whichever limit does the splitting.
  assert.equal(byChars.flat().length, 6);
});

test('a block longer than the character limit is still sent rather than dropped', () => {
  const huge = blocks(['y'.repeat(5000)]);
  const batches = batchBlocks(huge, 100, 1000);
  assert.equal(batches.flat().length, 1);
});

test('an empty document does not call the service at all', async () => {
  let called = false;
  globalThis.fetch = (async () => {
    called = true;
    return { ok: true, status: 200, json: async () => ({}) };
  }) as unknown as typeof fetch;

  const output = await new GoogleTranslator('k').translate([], { from: 'en', to: 'ko' });
  assert.deepEqual(output, []);
  assert.equal(called, false);
});
