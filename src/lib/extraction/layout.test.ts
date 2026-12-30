import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  groupIntoLines,
  linesToParagraphs,
  xyCut,
  type PositionedItem,
} from './layout.ts';

/**
 * Builds a line of text as a single positioned item, US Letter coordinates
 * (612 x 792) with y increasing downward.
 */
function line(text: string, x: number, y: number, width: number, height = 10): PositionedItem {
  return { text, x, y, width, height };
}

test('a line is assembled from items that share a baseline', () => {
  const lines = groupIntoLines([
    line('Reading', 72, 100, 40),
    line('order', 115, 101, 30),
    line('matters', 148, 100, 42),
  ]);

  assert.equal(lines.length, 1);
  assert.equal(lines[0].text, 'Reading order matters');
});

test('items split mid-word are rejoined without a spurious space', () => {
  // PDFs routinely emit one word as several items with no space between them.
  const lines = groupIntoLines([
    line('accessi', 72, 100, 34),
    line('bility', 106, 100, 24),
  ]);

  assert.equal(lines[0].text, 'accessibility');
});

test('a two-column page is read down one column then the other', () => {
  // The failure this guards against: reading straight across the gutter, which
  // still sounds like language and so cannot be recognised as an error by ear.
  const items: PositionedItem[] = [
    // Title spanning the full text width, above both columns.
    line('An Academic Paper', 100, 60, 400, 18),
    // Left column, x 72..290.
    line('Left one.', 72, 120, 218),
    line('Left two.', 72, 134, 218),
    // Right column, x 322..540.
    line('Right one.', 322, 120, 218),
    line('Right two.', 322, 134, 218),
  ];

  const regions = xyCut(groupIntoLines(items));
  const order = regions.flat().map((l) => l.text);

  assert.deepEqual(order, [
    'An Academic Paper',
    'Left one.',
    'Left two.',
    'Right one.',
    'Right two.',
  ]);
});

test('a full-width heading does not get absorbed into the first column', () => {
  // The heading crosses the gutter, so no vertical cut is available at the top
  // level. The horizontal cut must run first.
  const items: PositionedItem[] = [
    line('Methods', 72, 60, 300, 14),
    line('Left.', 72, 120, 218),
    line('Right.', 322, 120, 218),
  ];

  const regions = xyCut(groupIntoLines(items));
  assert.equal(regions[0].map((l) => l.text).join(''), 'Methods');
});

test('single-column prose stays in source order', () => {
  const items = [
    line('First line of the document.', 72, 100, 468),
    line('Second line of the document.', 72, 114, 468),
    line('Third line of the document.', 72, 128, 468),
  ];

  const order = xyCut(groupIntoLines(items))
    .flat()
    .map((l) => l.text);

  assert.deepEqual(order, [
    'First line of the document.',
    'Second line of the document.',
    'Third line of the document.',
  ]);
});

test('a wider vertical gap starts a new paragraph', () => {
  const lines = groupIntoLines([
    line('Paragraph one, line one.', 72, 100, 468),
    line('Paragraph one, line two.', 72, 114, 468),
    // 28pt below the previous line rather than the usual 4pt.
    line('Paragraph two begins here.', 72, 152, 468),
  ]);

  const paragraphs = linesToParagraphs(lines);
  assert.equal(paragraphs.length, 2);
  assert.equal(paragraphs[0].text, 'Paragraph one, line one. Paragraph one, line two.');
  assert.equal(paragraphs[1].text, 'Paragraph two begins here.');
});

test('uniform leading still breaks on a short line followed by an indent', () => {
  // Justified text with no extra paragraph spacing: the only cues are the
  // previous line stopping short and the next line being indented.
  const lines = groupIntoLines([
    line('A justified line running the full column width.', 72, 100, 468),
    line('A short last line.', 72, 114, 120),
    line('An indented opening line.', 90, 128, 450),
  ]);

  const paragraphs = linesToParagraphs(lines);
  assert.equal(paragraphs.length, 2);
  assert.equal(paragraphs[1].text, 'An indented opening line.');
});

test('a word hyphenated across a line break is repaired', () => {
  const lines = groupIntoLines([
    line('This sentence is inter-', 72, 100, 400),
    line('rupted by a line break.', 72, 114, 400),
  ]);

  const [paragraph] = linesToParagraphs(lines);
  assert.equal(paragraph.text, 'This sentence is interrupted by a line break.');
});

test('Korean lines join without an inserted space', () => {
  // Korean is set with breaks allowed between any two syllables, so a line end
  // is as likely to fall inside a word as between words. A false space inside a
  // word is the worse error for a listener, so none is inserted.
  const lines = groupIntoLines([
    line('한국어로', 72, 100, 60),
    line('읽습니다', 72, 114, 60),
  ]);

  const [paragraph] = linesToParagraphs(lines);
  assert.equal(paragraph.text, '한국어로읽습니다');
});

test('Korean words set as separate items on one line keep their space', () => {
  // Some producers emit one item per word and no space items at all. Within a
  // line the gap is unambiguous: Korean puts spaces between words, so a gap is
  // a space. Han and kana never do, so the same gap there is only tracking.
  const korean = groupIntoLines([
    { text: '한국어로', x: 72, y: 100, width: 40, height: 10 },
    { text: '읽습니다', x: 116, y: 100, width: 40, height: 10 },
  ]);
  assert.equal(korean[0].text, '한국어로 읽습니다');

  const japanese = groupIntoLines([
    { text: '日本語で', x: 72, y: 100, width: 40, height: 10 },
    { text: '読みます', x: 116, y: 100, width: 40, height: 10 },
  ]);
  assert.equal(japanese[0].text, '日本語で読みます');
});

test('a 15 point heading on a 12 point body is its own paragraph', () => {
  // The commonest heading size there is differs from the body by exactly a
  // fifth; a heading set tight against its paragraph must still split off.
  const lines = groupIntoLines([
    line('둘째 장', 72, 100, 50, 15),
    line('세 번째 문단은 둘째 장에 속합니다.', 72, 119, 468, 12),
    line('이어서 이 문단부터 읽기 시작해야 합니다.', 72, 139, 300, 12),
  ]);

  const paragraphs = linesToParagraphs(lines);
  assert.equal(paragraphs.length, 2);
  assert.equal(paragraphs[0].text, '둘째 장');
  assert.equal(paragraphs[0].height, 15);
});
