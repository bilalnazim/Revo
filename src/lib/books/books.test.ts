import { test } from 'node:test';
import assert from 'node:assert/strict';

import { CANDIDATE_BOOKS, KNOWN_UNPARSEABLE } from './catalogue.ts';
import { parseGutenbergText } from './gutenberg.ts';
import { checkOutline, classify, describeOutline, outlineOf } from './structure.ts';
import type { Block } from '../documents/types.ts';

/** A Gutenberg-shaped text, without needing the network. */
function gutenbergText(body: string, fields = ''): string {
  return [
    'The Project Gutenberg eBook of Something',
    'This eBook is for the use of anyone anywhere at no cost.',
    'Title: A Test Book',
    'Author: A Writer',
    fields,
    'Language: English',
    '',
    '*** START OF THE PROJECT GUTENBERG EBOOK A TEST BOOK ***',
    '',
    body,
    '',
    '*** END OF THE PROJECT GUTENBERG EBOOK A TEST BOOK ***',
    'This and all associated files are distributed under the licence...',
  ].join('\n');
}

const prose = (n: number) => `${'This is a sentence of ordinary prose. '.repeat(n)}`;

function heading(text: string, blocks: Block[]): Block {
  return {
    index: blocks.length,
    role: blocks.some((b) => b.role === 'heading' || b.role === 'title') ? 'heading' : 'title',
    level: 1,
    text,
    page: 1,
    lang: 'en',
  };
}

/** Build blocks as a heading followed by `words` words of prose. */
function bookBlocks(sections: [string, number][]): Block[] {
  const blocks: Block[] = [];
  for (const [title, words] of sections) {
    blocks.push(heading(title, blocks));
    blocks.push({
      index: blocks.length,
      role: 'paragraph',
      text: 'word '.repeat(words).trim(),
      page: 1,
      lang: 'en',
    });
  }
  return blocks;
}

test('the licence wrapper is not part of the book', () => {
  const { blocks } = parseGutenbergText(gutenbergText('CHAPTER I\n\n' + prose(20)));
  const all = blocks.map((b) => b.text).join(' ');

  // Read aloud before a novel, the licence is several minutes of nothing.
  assert.doesNotMatch(all, /distributed under the licence/i);
  assert.doesNotMatch(all, /This eBook is for the use of anyone/i);
  assert.match(all, /CHAPTER I/);
});

test('title, author and translator are read from the header', () => {
  const { metadata } = parseGutenbergText(
    gutenbergText('CHAPTER I\n\n' + prose(20), 'Translator: A Translator'),
  );

  assert.equal(metadata.title, 'A Test Book');
  assert.equal(metadata.author, 'A Writer');
  assert.equal(metadata.translator, 'A Translator');
});

test('a contents listing does not become a hundred phantom chapters', () => {
  // Every line of a contents page looks exactly like a heading, because each is
  // a heading -- somewhere else in the book.
  const contents = ['Contents', 'CHAPTER I', 'CHAPTER II', 'CHAPTER III', 'CHAPTER IV', 'CHAPTER V']
    .join('\n\n');
  const body = ['CHAPTER I', prose(30), 'CHAPTER II', prose(30)].join('\n\n');

  const { blocks } = parseGutenbergText(gutenbergText(`${contents}\n\n${body}`));
  const headings = blocks.filter((b) => b.role === 'heading' || b.role === 'title');

  // The listing collapses to its own heading; only the real chapters remain.
  assert.ok(headings.length <= 4, `expected few headings, got ${headings.map((h) => h.text).join(' | ')}`);
});

test('a chapter and its subtitle become one section, not an empty one and an untitled one', () => {
  const body = [
    'BOOK III',
    'TELEMACHUS VISITS NESTOR AT PYLOS',
    prose(40),
    'BOOK IV',
    'THE VISIT TO SPARTA',
    prose(40),
  ].join('\n\n');

  const { blocks } = parseGutenbergText(gutenbergText(body));
  const headings = blocks.filter((b) => b.role === 'heading' || b.role === 'title');

  assert.equal(headings.length, 2);
  assert.match(headings[0].text, /BOOK III\. TELEMACHUS VISITS NESTOR AT PYLOS/);
});

test('a name signing off a preface does not open a section', () => {
  const body = [
    'PREFACE',
    prose(60),
    'S. BUTLER.',
    'CHAPTER I',
    prose(60),
  ].join('\n\n');

  const { blocks } = parseGutenbergText(gutenbergText(body));
  const headings = blocks.filter((b) => b.role === 'heading' || b.role === 'title');

  assert.deepEqual(headings.map((h) => h.text), ['PREFACE', 'CHAPTER I']);
});

test('a chapter set as two lines is still one chapter', () => {
  // "CHAPTER I." then "Down the Rabbit-Hole." with no blank line between.
  const body = ['CHAPTER I.\nDown the Rabbit-Hole.', prose(40), 'CHAPTER II.\nThe Pool of Tears.', prose(40)].join('\n\n');

  const { blocks } = parseGutenbergText(gutenbergText(body));
  const headings = blocks.filter((b) => b.role === 'heading' || b.role === 'title');

  assert.equal(headings.length, 2);
  assert.match(headings[0].text, /Down the Rabbit-Hole/);
});

test('front matter is told apart from the book itself', () => {
  const outline = outlineOf(
    bookBlocks([
      ['Contents', 20],
      ['PREFACE', 900],
      ['CHAPTER I', 2000],
      ['CHAPTER II', 2000],
      ['CHAPTER III', 2000],
    ]),
  );

  assert.deepEqual(
    outline.sections.map((s) => s.kind),
    ['contents', 'preface', 'body', 'body', 'body'],
  );
  // The reader is dropped at Chapter I, not at the contents page.
  assert.equal(outline.mainTextStart, outline.sections[2].startBlockIndex);
  assert.ok(outline.mainTextMinutes > outline.frontMatterMinutes);
});

test('a prologue counts as the story, an introduction does not', () => {
  // The distinction the whole feature turns on: a prologue is the work, an
  // introduction is writing about the work.
  const outline = outlineOf(
    bookBlocks([
      ['Introduction', 1500],
      ['Prologue', 800],
      ['Chapter One', 2000],
    ]),
  );

  assert.equal(outline.sections[0].isMainText, false);
  assert.equal(outline.sections[1].isMainText, true);
  assert.equal(outline.mainTextStart, outline.sections[1].startBlockIndex);
});

test('divisions that are named rather than labelled are still the book', () => {
  // Dubliners has "The Sisters"; Walden has "Economy". Neither says "chapter".
  const outline = outlineOf(
    bookBlocks([
      ['Contents', 30],
      ['The Sisters', 2000],
      ['An Encounter', 2000],
      ['Araby', 2000],
    ]),
  );

  assert.equal(outline.sections[0].kind, 'contents');
  assert.ok(outline.sections.slice(1).every((s) => s.isMainText));
  assert.equal(outline.mainTextStart, outline.sections[1].startBlockIndex);
});

test('the book announces itself in minutes, grouping repeated parts', () => {
  const outline = outlineOf(
    bookBlocks([
      ['Contents', 30],
      ['PREFACE TO FIRST EDITION', 2000],
      ['PREFACE TO SECOND EDITION', 600],
      ['BOOK I', 4000],
      ['BOOK II', 4000],
    ]),
  );

  const spoken = describeOutline(outline, 'The Odyssey');

  assert.match(spoken, /^The Odyssey\./);
  // "two prefaces", not the same sentence said twice.
  assert.match(spoken, /two prefaces/i);
  assert.match(spoken, /minutes|hours/);
  assert.match(spoken, /start the book itself/i);
});

test('a book with no structure says so instead of pretending', () => {
  const outline = outlineOf([
    { index: 0, role: 'paragraph', text: prose(50), page: 1, lang: 'en' },
  ]);

  assert.equal(outline.sections.length, 0);
  assert.match(describeOutline(outline, 'A Story'), /no marked sections/i);
});

test('an outline good enough to navigate passes the check', () => {
  const outline = outlineOf(
    bookBlocks([
      ['Contents', 30],
      ['CHAPTER I', 3000],
      ['CHAPTER II', 3000],
      ['CHAPTER III', 3000],
    ]),
  );

  assert.deepEqual(checkOutline(outline), { ok: true, problems: [] });
});

test('a book whose chapter breaks were missed is refused', () => {
  // One enormous chapter leaves a listener with nothing to navigate by, and
  // no way to see that anything is wrong.
  const outline = outlineOf(
    bookBlocks([
      ['CHAPTER I', 100],
      ['CHAPTER II', 60000],
      ['CHAPTER III', 100],
    ]),
  );

  const check = checkOutline(outline);
  assert.equal(check.ok, false);
  assert.ok(check.problems.some((p) => /breaks were probably missed/i.test(p)));
});

test('a short story with no chapters is acceptable, a long book without them is not', () => {
  const shortStory = outlineOf([
    { index: 0, role: 'paragraph', text: 'word '.repeat(3000), page: 1, lang: 'en' },
  ]);
  assert.equal(checkOutline(shortStory).ok, true);

  const longBook = outlineOf([
    { index: 0, role: 'paragraph', text: 'word '.repeat(400000), page: 1, lang: 'en' },
  ]);
  assert.equal(checkOutline(longBook).ok, false);
});

test('illustration markup is dropped, captions kept, stray brackets removed', () => {
  const body = [
    '[Illustration]',
    'CHAPTER I.]',
    prose(30),
    '[Illustration: Mr. Darcy at the ball.]',
    'CHAPTER II.',
    prose(30),
  ].join('\n\n');

  const { blocks } = parseGutenbergText(gutenbergText(body));
  const texts = blocks.map((b) => b.text);

  assert.ok(!texts.includes('[Illustration]'), 'a bare marker says nothing to a listener');
  assert.ok(texts.includes('CHAPTER I.'), `expected the heading without its bracket, got ${texts[0]}`);
  assert.ok(texts.includes('Mr. Darcy at the ball.'), 'a caption is worth hearing');
  assert.equal(blocks.find((b) => b.text === 'CHAPTER I.')?.role, 'title');
});

test('a contents line carrying a page reference is contents, not what it names', () => {
  const context = { seenBody: false, isFirst: false };
  assert.equal(classify('Dedication vii', context), 'contents');
  assert.equal(classify('Heading to Preface ix', context), 'contents');
  assert.equal(classify('List of Illustrations xxv', context), 'contents');
  assert.equal(classify('Dedication', context), 'dedication');
  assert.equal(classify('Chapter i', context), 'body');
  assert.equal(classify('CHAPTER VII', context), 'body');
});

test('section kinds are recognised from the words books actually use', () => {
  const context = { seenBody: false, isFirst: false };
  assert.equal(classify('Table of Contents', context), 'contents');
  assert.equal(classify('PREFACE TO THE SECOND EDITION', context), 'preface');
  assert.equal(classify('Introduction', context), 'introduction');
  assert.equal(classify('Prologue', context), 'prologue');
  assert.equal(classify('CHAPTER XIV', context), 'body');
  assert.equal(classify('BOOK I', context), 'body');
  assert.equal(classify('Stave One', context), 'body');
  assert.equal(classify('XVII', context), 'body');
  assert.equal(classify('Capítulo primero', context), 'body');
  assert.equal(classify('FOOTNOTES', context), 'notes');
  assert.equal(classify('Index', context), 'index');
});

test('the catalogue is coherent and holds no known-broken titles', () => {
  assert.ok(CANDIDATE_BOOKS.length >= 30, 'expected a few dozen books');

  const ids = CANDIDATE_BOOKS.map((b) => b.gutenbergId);
  assert.equal(new Set(ids).size, ids.length, 'duplicate books in the catalogue');

  for (const id of KNOWN_UNPARSEABLE) {
    assert.ok(!ids.includes(id), `${id} is known not to parse and must not ship`);
  }

  for (const book of CANDIDATE_BOOKS) {
    assert.ok(book.title.length > 0 && book.author.length > 0, `${book.gutenbergId} needs a title and author`);
    // The note is read aloud when browsing, so it has to be a sentence.
    assert.match(book.note, /\.$/, `${book.title} needs a note ending in a full stop`);
  }
});

test('a short document that is not a book has parts, not an introduction', () => {
  // Regression (test report BUG-07): a normal two-page PDF had its second page
  // described as "an introduction, written about the book".
  const outline = outlineOf(
    bookBlocks([
      ['Quarterly report', 120],
      ['Results for the second quarter', 140],
    ]),
  );

  assert.deepEqual(
    outline.sections.map((s) => s.kind),
    ['part', 'part'],
  );
  assert.ok(outline.sections.every((s) => s.description === 'a part of this document'));
  // Nothing to skip, so the reader is not offered "start the book itself".
  assert.equal(outline.mainTextStart, outline.sections[0].startBlockIndex);
  assert.match(describeOutline(outline, 'Report'), /^Report\. This document has 2 parts, about/);
});

test('a heading that names itself keeps its kind in a short document', () => {
  // Only guesses are undone: a heading that says "Contents" is still contents.
  const outline = outlineOf(bookBlocks([['Contents', 20], ['Action items for March', 150]]));
  assert.deepEqual(outline.sections.map((s) => s.kind), ['contents', 'part']);
});

test('a real book is untouched by the plain-document rule', () => {
  const outline = outlineOf(
    bookBlocks([
      ['A Title Page', 30],
      ['Some Opening Words', 300],
      ['CHAPTER I', 6000],
    ]),
  );
  assert.deepEqual(outline.sections.map((s) => s.kind), ['cover', 'introduction', 'body']);
});

test('a short article with a title and sections is not framed as a book', () => {
  // Regression (BUG-07, as seen on the live site): a two-page PDF was told
  // "Before the book itself there is 1 part: the title page".
  const outline = outlineOf(
    bookBlocks([
      ['Reading What Has Not Been Read Aloud', 40],
      ['Chapter 1. Why it matters', 300],
      ['Chapter 2. What we found', 300],
    ]),
  );
  assert.ok(outline.sections.every((s) => s.kind === 'part'));
  assert.equal(outline.mainTextStart, outline.sections[0].startBlockIndex);
  assert.match(describeOutline(outline, 'Article'), /This document has 3 parts/);
});
