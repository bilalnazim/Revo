/**
 * Run one file through the extraction pipeline and print what came out, in
 * reading order, with each passage's role and page.
 *
 *   node --env-file=.env.local scripts/extract.mjs some.pdf
 *   node --env-file=.env.local scripts/extract.mjs scan-page-1.jpg
 *
 * With GOOGLE_VISION_API_KEY set this makes real recognition calls, so it is
 * the quickest way to see what Vision returns for a page and whether the
 * column order survived. Without the key, scans fail with the same spoken
 * message a user would hear.
 */

import { readFileSync } from 'node:fs';
import { basename } from 'node:path';

import { deriveTitle, extractDocument } from '../src/lib/extraction/index.ts';
import { ExtractionError } from '../src/lib/extraction/types.ts';

const file = process.argv[2];
if (!file) {
  console.error('Usage: node --env-file=.env.local scripts/extract.mjs <file>');
  process.exit(1);
}

const bytes = new Uint8Array(readFileSync(file));
const started = Date.now();

try {
  const result = await extractDocument({ bytes, mimeType: '', filename: basename(file) });

  console.log(`${file}: ${bytes.length} bytes, ${Date.now() - started} ms`);
  console.log(`title:      ${deriveTitle(result, file)}`);
  console.log(`pages:      ${result.pageCount}`);
  console.log(`blocks:     ${result.blocks.length}`);
  console.log(
    `read by:    ${result.provenance.map((p) => `${p.displayName} (${p.processingLocation})`).join(', ')}`,
  );
  if (result.warnings.length > 0) {
    console.log('warnings:');
    for (const w of result.warnings) console.log(`  - ${w.message}`);
  }
  console.log('');
  for (const b of result.blocks) {
    console.log(`[${String(b.index).padStart(3)}] p${b.page} ${b.role.padEnd(10)} ${b.text}`);
  }
} catch (error) {
  if (error instanceof ExtractionError) {
    console.log(`${file}: refused after ${Date.now() - started} ms (${error.code})`);
    console.log(`spoken:     ${error.message}`);
    if (error.cause) console.log('cause:', error.cause);
    process.exit(2);
  }
  throw error;
}
