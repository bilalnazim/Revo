/**
 * Check that each candidate book parses into a sound outline.
 *
 * The catalogue is curated, not crawled. A book earns its place by being
 * readable: a listener must be able to find where the story starts and move
 * through it by chapter. A book whose edition defeats the parser is left out
 * rather than shipped broken, because a blind reader has no way to see that the
 * navigation is wrong -- they would simply find themselves lost.
 *
 * Run when adding titles, or to catch a regression in the parser:
 *   node scripts/verify-catalogue.mjs            # the shipped catalogue
 *   node scripts/verify-catalogue.mjs 1727 84    # specific Gutenberg ids
 *
 * Project Gutenberg asks not to be crawled, so requests are spaced out and this
 * is run by hand, never at request time.
 */

import { pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const src = (file) => pathToFileURL(join(here, '..', 'src', file)).href;

const { parseGutenbergText, fetchGutenbergText } = await import(src('lib/books/gutenberg.ts'));
const { outlineOf, checkOutline } = await import(src('lib/books/structure.ts'));
const { CANDIDATE_BOOKS } = await import(src('lib/books/catalogue.ts'));

const PAUSE_MS = 1200;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const requested = process.argv.slice(2).map(Number).filter(Boolean);
const books = requested.length
  ? requested.map((gutenbergId) => ({ gutenbergId, title: `#${gutenbergId}` }))
  : CANDIDATE_BOOKS;

const passed = [];
const failed = [];

for (const [i, book] of books.entries()) {
  if (i > 0) await wait(PAUSE_MS);

  try {
    const parsed = parseGutenbergText(await fetchGutenbergText(book.gutenbergId));
    const outline = outlineOf(parsed.blocks);
    const check = checkOutline(outline);

    const chapters = outline.sections.filter((s) => s.kind === 'body').length;
    const hours = Math.round((outline.mainTextMinutes / 60) * 10) / 10;
    const label = `${parsed.metadata.title} — ${parsed.metadata.author}`.slice(0, 46);

    if (check.ok) {
      passed.push({ ...book, chapters, hours, title: parsed.metadata.title });
      console.log(`PASS  ${String(book.gutenbergId).padStart(6)}  ${label.padEnd(48)} ${String(chapters).padStart(3)} ch  ${hours}h`);
    } else {
      failed.push({ ...book, problems: check.problems });
      console.log(`FAIL  ${String(book.gutenbergId).padStart(6)}  ${label.padEnd(48)} ${check.problems.join('; ')}`);
    }
  } catch (error) {
    failed.push({ ...book, problems: [String(error.message).slice(0, 70)] });
    console.log(`ERROR ${String(book.gutenbergId).padStart(6)}  ${String(error.message).slice(0, 80)}`);
  }
}

console.log(`\n${passed.length} of ${books.length} usable.`);
if (failed.length > 0) {
  console.log('\nNot shipped:');
  for (const book of failed) {
    console.log(`  ${book.gutenbergId}  ${book.title ?? ''} — ${book.problems.join('; ')}`);
  }
}
