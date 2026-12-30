import { test } from 'node:test';
import assert from 'node:assert/strict';

import { buildBlocks, type PageLayout } from './blocks.ts';
import { isSpoken, speakableBlocks } from '../documents/types.ts';
import type { PositionedItem } from './layout.ts';

function item(text: string, x: number, y: number, width: number, height = 10): PositionedItem {
  return { text, x, y, width, height };
}

function page(n: number, items: PositionedItem[]): PageLayout {
  return { page: n, width: 612, height: 792, items };
}

/** Two lines of ordinary body copy starting at `y`. */
function bodyParagraph(y: number, label: string): PositionedItem[] {
  return [
    item(`${label} first line of body copy here.`, 72, y, 468),
    item(`${label} second line of body copy here.`, 72, y + 14, 468),
  ];
}

test('a large opening line becomes the title and body copy becomes paragraphs', () => {
  const { blocks } = buildBlocks([
    page(1, [
      item('Reading Without Sight', 100, 60, 300, 20),
      ...bodyParagraph(120, 'Intro'),
      item('Background', 72, 200, 120, 14),
      ...bodyParagraph(230, 'Background'),
    ]),
  ]);

  assert.deepEqual(
    blocks.map((b) => [b.role, b.level]),
    [
      ['title', 1],
      ['paragraph', undefined],
      ['heading', 2],
      ['paragraph', undefined],
    ],
  );
  assert.equal(blocks[0].text, 'Reading Without Sight');
});

test('block indices are sequential and match array position', () => {
  const { blocks } = buildBlocks([
    page(1, [...bodyParagraph(120, 'One'), ...bodyParagraph(200, 'Two')]),
  ]);

  blocks.forEach((block, i) => assert.equal(block.index, i));
});

test('a running head repeated across pages is marked and never spoken', () => {
  const pages = [1, 2, 3, 4].map((n) =>
    page(n, [
      item('The Human AI Initiative', 72, 20, 200),
      ...bodyParagraph(120, `Page ${n}`),
    ]),
  );

  const { blocks } = buildBlocks(pages);
  const heads = blocks.filter((b) => b.text === 'The Human AI Initiative');

  assert.equal(heads.length, 4);
  assert.ok(heads.every((b) => b.role === 'pageHeader'));
  assert.ok(heads.every((b) => !isSpoken(b)));
  assert.equal(speakableBlocks(blocks).length, 4);
});

test('a bare page number in the bottom margin is treated as furniture', () => {
  const { blocks } = buildBlocks([
    page(1, [...bodyParagraph(120, 'Body'), item('12', 300, 750, 12)]),
  ]);

  const number = blocks.find((b) => b.text === '12');
  assert.equal(number?.role, 'pageFooter');
  assert.equal(isSpoken(number!), false);
});

test('a short phrase near the margin on one page only stays as content', () => {
  // Only repetition or being a bare number makes something furniture; a single
  // appearance is far more likely to be real text sitting near the edge.
  const { blocks } = buildBlocks([
    page(1, [item('A note in the margin', 72, 20, 200), ...bodyParagraph(120, 'Body')]),
  ]);

  const note = blocks.find((b) => b.text === 'A note in the margin');
  assert.notEqual(note?.role, 'pageHeader');
  assert.equal(isSpoken(note!), true);
});

test('a two-column page yields blocks in column order', () => {
  const { blocks } = buildBlocks([
    page(1, [
      item('Section Title', 100, 60, 300, 18),
      item('Left column first line.', 72, 120, 218),
      item('Left column second line.', 72, 134, 218),
      item('Right column first line.', 322, 120, 218),
      item('Right column second line.', 322, 134, 218),
    ]),
  ]);

  assert.deepEqual(
    blocks.map((b) => b.text),
    [
      'Section Title',
      'Left column first line. Left column second line.',
      'Right column first line. Right column second line.',
    ],
  );
});

test('a document with no detectable headings warns that section navigation is unavailable', () => {
  const { blocks, warnings } = buildBlocks([
    page(1, [...bodyParagraph(120, 'One'), ...bodyParagraph(200, 'Two')]),
  ]);

  assert.ok(blocks.length > 0);
  assert.ok(warnings.some((w) => w.code === 'reading-order-uncertain'));
});

test('a page with no text layer is reported rather than silently skipped', () => {
  const { warnings } = buildBlocks([page(1, []), page(2, bodyParagraph(120, 'Body'))]);

  const warning = warnings.find((w) => w.code === 'no-text-layer');
  assert.equal(warning?.page, 1);
});

test('a document with no readable text at all reports an empty result', () => {
  const { blocks, warnings } = buildBlocks([page(1, [])]);

  assert.equal(blocks.length, 0);
  assert.ok(warnings.some((w) => w.code === 'empty-result'));
});

test('Korean text is tagged so a Korean voice can be selected', () => {
  const { blocks } = buildBlocks([
    page(1, [
      item('한국어 문서의 첫 번째 줄입니다.', 72, 120, 300),
      item('두 번째 줄이 이어집니다.', 72, 134, 300),
    ]),
  ]);

  assert.equal(blocks[0].lang, 'ko');
});

test('a section heading at the top of a page is not mistaken for a running head', () => {
  // The trap: "Section 2" and "Section 3" sit in the top margin band and
  // normalise to the same string, so position and repetition alone say running
  // head. Type size is what tells them apart.
  const pages = [1, 2, 3, 4].map((n) =>
    page(n, [
      item('The Human AI Initiative', 72, 20, 200, 9),
      item(`Section ${n}`, 72, 44, 100, 14),
      ...bodyParagraph(120, `Page ${n}`),
    ]),
  );

  const { blocks } = buildBlocks(pages);

  const sections = blocks.filter((b) => b.text.startsWith('Section'));
  assert.equal(sections.length, 4);
  assert.ok(
    // The first is promoted to the document title, being the opening heading on
    // page one; what matters is that none of them became furniture.
    sections.every((b) => b.role === 'heading' || b.role === 'title'),
    `expected headings, got ${sections.map((b) => b.role).join(', ')}`,
  );

  // The genuine running head, set smaller than body copy, is still furniture.
  const heads = blocks.filter((b) => b.text === 'The Human AI Initiative');
  assert.ok(heads.every((b) => b.role === 'pageHeader'));
});

test('a page number is ordered at the end of its page, not between columns', () => {
  const { blocks } = buildBlocks([
    page(1, [
      item('Left column line one.', 72, 120, 218),
      item('Left column line two.', 72, 134, 218),
      // Centred at the foot of the page, horizontally between the columns.
      item('1', 300, 750, 8),
      item('Right column line one.', 322, 120, 218),
      item('Right column line two.', 322, 134, 218),
    ]),
    page(2, [...bodyParagraph(120, 'Second'), item('2', 300, 750, 8)]),
  ]);

  const firstPage = blocks.filter((b) => b.page === 1);
  assert.equal(firstPage[firstPage.length - 1].text, '1');
  assert.equal(firstPage[firstPage.length - 1].role, 'pageFooter');
});
