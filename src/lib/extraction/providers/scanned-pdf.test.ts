import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';

import { GoogleVisionOcrExtractor } from './google-vision-ocr.ts';
import { ScannedPdfExtractor } from './scanned-pdf.ts';
import { ExtractionError, type SourceDocument } from '../types.ts';

/**
 * The scanned-PDF route, end to end apart from Google itself: a real PDF is
 * really rasterised, and recognition is stubbed. What this proves is that pages
 * are rendered, numbered and assembled correctly -- the parts that are ours.
 */

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

/** A multi-page PDF; content does not matter, since recognition is stubbed. */
function buildPdf(pageCount: number): Uint8Array {
  const objects: Record<number, string> = {
    1: '<</Type/Catalog/Pages 2 0 R>>',
    3: '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>',
  };
  const pageIds: number[] = [];
  let next = 4;

  for (let page = 1; page <= pageCount; page++) {
    const stream = `BT /F1 12 Tf 72 700 Td (Page ${page}) Tj ET`;
    const contentId = next++;
    const pageId = next++;
    pageIds.push(pageId);
    objects[contentId] = `<</Length ${stream.length}>>\nstream\n${stream}\nendstream`;
    objects[pageId] =
      `<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]` +
      `/Resources<</Font<</F1 3 0 R>>>>/Contents ${contentId} 0 R>>`;
  }

  objects[2] = `<</Type/Pages/Kids[${pageIds.map((id) => `${id} 0 R`).join(' ')}]/Count ${pageCount}>>`;

  const total = next - 1;
  let pdf = '%PDF-1.4\n';
  const offsets: Record<number, number> = {};
  for (let i = 1; i <= total; i++) {
    offsets[i] = pdf.length;
    pdf += `${i} 0 obj\n${objects[i]}\nendobj\n`;
  }

  const xref = pdf.length;
  pdf += `xref\n0 ${total + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= total; i++) pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<</Size ${total + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`;

  return new TextEncoder().encode(pdf);
}

function source(bytes: Uint8Array): SourceDocument {
  return { bytes, mimeType: 'application/pdf', filename: 'scanned.pdf' };
}

function word(text: string, x: number, y: number) {
  const width = text.length * 8;
  return {
    symbols: [...text].map((c) => ({ text: c })),
    boundingBox: {
      vertices: [
        { x, y },
        { x: x + width, y },
        { x: x + width, y: y + 14 },
        { x, y: y + 14 },
      ],
    },
  };
}

/**
 * Words laid out adjacently, as recognition actually reports them. Spacing them
 * far apart would be read as a column gutter, which is correct behaviour and
 * exactly what a naive fixture gets wrong.
 */
function line(text: string, x: number, y: number) {
  let cursor = x;
  return text.split(' ').map((token) => {
    const item = word(token, cursor, y);
    cursor += token.length * 8 + 5;
    return item;
  });
}

/**
 * Stub recognition so each call returns text naming the page it was asked
 * about, letting page numbering be checked. `emptyPages` return nothing found.
 */
function stubRecognition(emptyPages: number[] = []) {
  let call = 0;
  globalThis.fetch = (async () => {
    const page = ++call;
    if (emptyPages.includes(page)) {
      return { ok: true, status: 200, json: async () => ({ responses: [{}] }) };
    }
    const words = [
      ...line(`This is body text on sheet ${page} of the scan.`, 100, 200),
      ...line(`It continues onto a second line here on sheet ${page}.`, 100, 224),
    ];
    return {
      ok: true,
      status: 200,
      json: async () => ({
        responses: [
          { fullTextAnnotation: { pages: [{ width: 1000, height: 1400, blocks: [{ paragraphs: [{ words }] }] }] } },
        ],
      }),
    };
  }) as unknown as typeof fetch;
}

test('every page is rendered, recognised and numbered in order', async () => {
  stubRecognition();

  const result = await new ScannedPdfExtractor(new GoogleVisionOcrExtractor('k')).extract(
    source(buildPdf(3)),
    3,
  );

  assert.equal(result.pageCount, 3);
  assert.deepEqual([...new Set(result.blocks.map((b) => b.page))], [1, 2, 3]);
  assert.match(result.blocks[0].text, /sheet 1/);
  assert.ok(result.blocks.some((b) => /sheet 3/.test(b.text)));
});

test('the result declares that pages were sent to a third party', async () => {
  stubRecognition();

  const result = await new ScannedPdfExtractor(new GoogleVisionOcrExtractor('k')).extract(
    source(buildPdf(1)),
    1,
  );

  assert.equal(result.provenance[0].processingLocation, 'third-party');
  assert.equal(result.provenance[0].operator, 'Google');
});

test('a long document is truncated with a spoken account of how much was read', async () => {
  stubRecognition();

  const extractor = new ScannedPdfExtractor(new GoogleVisionOcrExtractor('k'), 2);
  const result = await extractor.extract(source(buildPdf(5)), 5);

  // Silently reading two pages of a five page document would be far worse.
  const warning = result.warnings.find((w) => /first 2 were read/i.test(w.message));
  assert.ok(warning, `expected a truncation warning, got ${JSON.stringify(result.warnings)}`);
  assert.match(warning!.message, /5 pages/);
  assert.match(warning!.message, /smaller files/i);
  assert.deepEqual([...new Set(result.blocks.map((b) => b.page))], [1, 2]);
});

test('one unreadable page does not lose the rest of the document', async () => {
  stubRecognition([2]);

  const result = await new ScannedPdfExtractor(new GoogleVisionOcrExtractor('k')).extract(
    source(buildPdf(3)),
    3,
  );

  assert.deepEqual([...new Set(result.blocks.map((b) => b.page))], [1, 3]);
  assert.ok(result.warnings.some((w) => w.code === 'no-text-layer' && w.page === 2));
});

test('a document where nothing can be read says so rather than saving nothing', async () => {
  stubRecognition([1, 2]);

  await assert.rejects(
    () =>
      new ScannedPdfExtractor(new GoogleVisionOcrExtractor('k')).extract(source(buildPdf(2)), 2),
    (error: ExtractionError) => {
      assert.equal(error.code, 'no-text-found');
      assert.match(error.message, /clearer scan/i);
      return true;
    },
  );
});
