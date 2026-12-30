import { test } from 'node:test';
import assert from 'node:assert/strict';

import { PdfTextExtractor, looksScanned } from './pdf-text.ts';
import type { SourceDocument } from '../types.ts';

/**
 * Build a single-page PDF containing the given text-drawing operators, so the
 * pipeline can be exercised against a file pdf.js actually parses rather than
 * against hand-made coordinates. ASCII only, so string length equals byte
 * length and the cross-reference offsets stay correct.
 */
function buildPdf(operators: string[]): Uint8Array {
  const stream = operators.join('\n');
  const objects: Record<number, string> = {
    1: '<</Type/Catalog/Pages 2 0 R>>',
    2: '<</Type/Pages/Kids[3 0 R]/Count 1>>',
    3: '<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Resources<</Font<</F1 5 0 R>>>>/Contents 4 0 R>>',
    4: `<</Length ${stream.length}>>\nstream\n${stream}\nendstream`,
    5: '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>',
  };

  let pdf = '%PDF-1.4\n';
  const offsets: Record<number, number> = {};
  for (let i = 1; i <= 5; i++) {
    offsets[i] = pdf.length;
    pdf += `${i} 0 obj\n${objects[i]}\nendobj\n`;
  }

  const xref = pdf.length;
  pdf += 'xref\n0 6\n0000000000 65535 f \n';
  for (let i = 1; i <= 5; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<</Size 6/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`;

  return new TextEncoder().encode(pdf);
}

/** `y` is measured from the bottom of the page, as PDF text operators expect. */
function text(content: string, x: number, y: number, size = 12): string {
  return `BT /F1 ${size} Tf ${x} ${y} Td (${content}) Tj ET`;
}

function source(bytes: Uint8Array): SourceDocument {
  return { bytes, mimeType: 'application/pdf', filename: 'test.pdf' };
}

test('a two-column PDF is read down one column then the other', async () => {
  const pdf = buildPdf([
    // Title set wide enough to span both columns, as a real paper's would be.
    text('An Academic Paper About Accessible Reading', 100, 720, 16),
    text('Left column line one.', 72, 660),
    text('Left column line two.', 72, 645),
    text('Right column line one.', 322, 660),
    text('Right column line two.', 322, 645),
  ]);

  const result = await new PdfTextExtractor().extract(source(pdf));
  const spoken = result.blocks.map((b) => b.text);

  assert.equal(result.pageCount, 1);
  assert.deepEqual(spoken, [
    'An Academic Paper About Accessible Reading',
    'Left column line one. Left column line two.',
    'Right column line one. Right column line two.',
  ]);
});

test('the largest opening line is exposed as the document title', async () => {
  const pdf = buildPdf([
    text('An Academic Paper About Accessible Reading', 100, 720, 16),
    text('Body copy line one goes here.', 72, 660),
    text('Body copy line two goes here.', 72, 645),
  ]);

  const result = await new PdfTextExtractor().extract(source(pdf));
  assert.equal(result.blocks[0].role, 'title');
});

test('the provider declares that content stays on our own server', async () => {
  const extractor = new PdfTextExtractor();
  assert.equal(extractor.disclosure.processingLocation, 'our-server');

  const pdf = buildPdf([text('Some text.', 72, 700)]);
  const result = await extractor.extract(source(pdf));
  assert.deepEqual(result.provenance, [extractor.disclosure]);
});

test('a PDF with a real text layer is not mistaken for a scan', async () => {
  const pdf = buildPdf(
    Array.from({ length: 30 }, (_, i) =>
      text(`Line ${i} of a page carrying a genuine text layer.`, 72, 720 - i * 15),
    ),
  );

  const result = await new PdfTextExtractor().extract(source(pdf));
  assert.equal(looksScanned(result), false);
});

test('a page carrying only a stray label is treated as a scan needing OCR', async () => {
  // What an image-only PDF looks like: a picture of a page, plus almost no text.
  const pdf = buildPdf([text('Fig 1', 72, 700)]);

  const result = await new PdfTextExtractor().extract(source(pdf));
  assert.equal(looksScanned(result), true);
});

test('a file that is not a PDF is refused with a spoken explanation', async () => {
  const extractor = new PdfTextExtractor();
  const notPdf = source(new TextEncoder().encode('this is not a pdf at all'));

  assert.equal(extractor.canHandle(notPdf), false);
  await assert.rejects(
    () => extractor.extract(notPdf),
    (error: Error) => {
      assert.match(error.message, /damaged|incomplete|could not be opened/i);
      return true;
    },
  );
});
