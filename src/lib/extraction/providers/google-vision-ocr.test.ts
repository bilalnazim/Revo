import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';

import { GoogleVisionOcrExtractor } from './google-vision-ocr.ts';
import { ExtractionError } from '../types.ts';

/**
 * These verify Revo's half of the exchange -- the request we send, and what we
 * make of the reply -- against the response shape Google documents. They do not
 * verify Google's behaviour, which needs a real key and a real page.
 */

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

interface Captured {
  url?: string;
  body?: Record<string, unknown>;
}

function stubVision(payload: unknown, captured: Captured = {}, ok = true, status = 200) {
  globalThis.fetch = (async (url: string, init: { body: string }) => {
    captured.url = String(url);
    captured.body = JSON.parse(init.body);
    return { ok, status, json: async () => payload };
  }) as unknown as typeof fetch;
}

/** A recognised word with a box, as Vision returns it. */
function word(text: string, x: number, y: number, width: number, height = 12) {
  return {
    symbols: [...text].map((character) => ({ text: character })),
    boundingBox: {
      vertices: [
        { x, y },
        { x: x + width, y },
        { x: x + width, y: y + height },
        { x, y: y + height },
      ],
    },
  };
}

/** A line of words laid out left to right from `x`. */
function line(text: string, x: number, y: number, height = 12) {
  let cursor = x;
  return text.split(' ').map((token) => {
    const width = token.length * height * 0.55;
    const item = word(token, cursor, y, width, height);
    cursor += width + height * 0.3;
    return item;
  });
}

function visionPage(words: ReturnType<typeof word>[], width = 1000, height = 1400) {
  return {
    responses: [
      { fullTextAnnotation: { pages: [{ width, height, blocks: [{ paragraphs: [{ words }] }] }] } },
    ],
  };
}

const image = new Uint8Array([0xff, 0xd8, 0xff, 0x00]);

test('the request asks for document recognition and hints both languages', async () => {
  const captured: Captured = {};
  stubVision(visionPage(line('Some text here.', 100, 100)), captured);

  await new GoogleVisionOcrExtractor('test-key').recognisePage(image, 1);

  assert.match(captured.url ?? '', /vision\.googleapis\.com/);
  assert.match(captured.url ?? '', /key=test-key/);

  const request = (captured.body as { requests: Record<string, unknown>[] }).requests[0];
  assert.deepEqual(request.features, [{ type: 'DOCUMENT_TEXT_DETECTION' }]);
  // Both languages, so a mixed-script page is not forced into one alphabet.
  assert.deepEqual(request.imageContext, { languageHints: ['en', 'ko'] });
  assert.ok((request.image as { content: string }).content.length > 0);
});

test('recognised words become positioned items on the requested page', async () => {
  stubVision(visionPage(line('Hello there reader.', 100, 200)));

  const page = await new GoogleVisionOcrExtractor('k').recognisePage(image, 7);

  assert.equal(page.page, 7);
  assert.equal(page.width, 1000);
  assert.equal(page.height, 1400);
  assert.equal(page.items.length, 3);
  assert.deepEqual(
    page.items.map((i) => i.text),
    ['Hello', 'there', 'reader.'],
  );
  assert.equal(page.items[0].x, 100);
  assert.equal(page.items[0].y, 200);
});

test('a recognised two-column page is read down one column then the other', async () => {
  // The point of using a provider that reports word boxes: OCR output goes
  // through the same layout analysis as a PDF, so this is the same guarantee.
  const words = [
    ...line('An Academic Paper About Reading', 240, 80, 20),
    ...line('Left column line one.', 100, 200),
    ...line('Left column line two.', 100, 224),
    ...line('Right column line one.', 560, 200),
    ...line('Right column line two.', 560, 224),
  ];
  stubVision(visionPage(words));

  const result = await new GoogleVisionOcrExtractor('k').extract({
    bytes: image,
    mimeType: 'image/jpeg',
    filename: 'page.jpg',
  });

  assert.deepEqual(
    result.blocks.map((b) => b.text),
    [
      'An Academic Paper About Reading',
      'Left column line one. Left column line two.',
      'Right column line one. Right column line two.',
    ],
  );
});

test('the provider declares that content goes to a third party', async () => {
  const extractor = new GoogleVisionOcrExtractor('k');
  assert.equal(extractor.disclosure.processingLocation, 'third-party');
  assert.equal(extractor.disclosure.operator, 'Google');
  assert.equal(extractor.disclosure.receivesDocumentContent, true);
});

test('an HTTP failure is reported in words a listener can act on', async () => {
  stubVision({}, {}, false, 503);

  await assert.rejects(
    () => new GoogleVisionOcrExtractor('k').recognisePage(image, 1),
    (error: ExtractionError) => {
      assert.equal(error.code, 'provider-failed');
      assert.match(error.message, /could not be reached|try again/i);
      return true;
    },
  );
});

test('an error inside the response body is not mistaken for a result', async () => {
  stubVision({ responses: [{ error: { message: 'API key not valid' } }] });

  await assert.rejects(
    () => new GoogleVisionOcrExtractor('k').recognisePage(image, 1),
    (error: ExtractionError) => {
      assert.equal(error.code, 'provider-failed');
      // The user is not shown Google's wording, which means nothing to them.
      assert.doesNotMatch(error.message, /API key/);
      return true;
    },
  );
});

test('a page with no text found suggests what to try instead', async () => {
  stubVision({ responses: [{}] });

  await assert.rejects(
    () => new GoogleVisionOcrExtractor('k').recognisePage(image, 1),
    (error: ExtractionError) => {
      assert.equal(error.code, 'no-text-found');
      assert.match(error.message, /sharper or better lit/i);
      return true;
    },
  );
});

test('a word with no box or no text is skipped rather than placed at the origin', async () => {
  stubVision(
    visionPage([
      { symbols: [{ text: 'a' }], boundingBox: { vertices: [] } },
      { symbols: [], boundingBox: { vertices: [{ x: 5, y: 5 }] } },
      ...line('Real words here.', 100, 100),
    ]),
  );

  const page = await new GoogleVisionOcrExtractor('k').recognisePage(image, 1);
  assert.equal(page.items.length, 3);
  assert.ok(page.items.every((item) => item.text.length > 0));
});

test('Korean words survive the round trip intact', async () => {
  stubVision(visionPage(line('한국어 문장입니다', 100, 100)));

  const page = await new GoogleVisionOcrExtractor('k').recognisePage(image, 1);
  assert.deepEqual(
    page.items.map((i) => i.text),
    ['한국어', '문장입니다'],
  );
});

test("Vision's own word breaks are kept on a crooked page", async () => {
  // Regression: on a photographed page tilted a degree or two, each word's
  // upright box grows and overlaps the next, so the gap between boxes said
  // "no space" and the title read "Reading WhatHas NotBeen Read".
  const spaced = (text: string, x: number, width: number) => ({
    ...word(text, x, 80, width, 30),
    symbols: [...text].map((character, i) => ({
      text: character,
      ...(i === text.length - 1 ? { property: { detectedBreak: { type: 'SPACE' } } } : {}),
    })),
  });
  // Each box starts before the previous one ends.
  stubVision(visionPage([spaced('Reading', 100, 130), spaced('What', 225, 90), spaced('Has', 310, 70), word('Not', 375, 70, 30)]));

  const result = await new GoogleVisionOcrExtractor('k').extract({
    bytes: image,
    mimeType: 'image/jpeg',
    filename: 'page.jpg',
  });

  assert.equal(result.blocks[0].text, 'Reading What Has Not');
});

test('a photo taken a little crooked is still read line by line, in order', async () => {
  // Regression (live, 2026-12-21): a page photographed 1.6 degrees off
  // straight was read "Friday the twentieth of December. The school will be
  // closed on" -- each long line split in two, right half first, because its
  // right end sits higher on the image than its left end.
  const tilt = (-1.6 * Math.PI) / 180; // counter-clockwise, as in the photo
  const rotated = (text: string, x: number, y: number, width: number, height: number) => {
    const corners = [
      [x, y],
      [x + width, y],
      [x + width, y + height],
      [x, y + height],
    ].map(([px, py]) => ({
      x: Math.round(500 + (px - 500) * Math.cos(tilt) - (py - 700) * Math.sin(tilt)),
      y: Math.round(700 + (px - 500) * Math.sin(tilt) + (py - 700) * Math.cos(tilt)),
    }));
    return {
      symbols: [...text].map((character, i) => ({
        text: character,
        ...(i === text.length - 1 ? { property: { detectedBreak: { type: 'SPACE' } } } : {}),
      })),
      boundingBox: { vertices: corners },
    };
  };
  const lineOf = (text: string, y: number) => {
    let x = 60;
    return text.split(' ').map((token) => {
      const width = token.length * 14;
      const w = rotated(token, x, y, width, 24);
      x += width + 10;
      return w;
    });
  };
  stubVision(
    visionPage([
      ...lineOf('The school will be closed on Friday the twentieth of December for staff training.', 300),
      ...lineOf('Classes will start again at the usual time on Monday.', 336),
    ]),
  );

  const result = await new GoogleVisionOcrExtractor('k').extract({
    bytes: image,
    mimeType: 'image/jpeg',
    filename: 'page.jpg',
  });

  assert.equal(
    result.blocks.map((b) => b.text).join(' '),
    'The school will be closed on Friday the twentieth of December for staff training. Classes will start again at the usual time on Monday.',
  );
});
