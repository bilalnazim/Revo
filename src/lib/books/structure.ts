/**
 * What is actually in this book, and where does the reading start.
 *
 * A sighted reader flicks past the title page, the contents and the
 * translator's preface in a couple of seconds. A listener cannot: on a
 * Gutenberg text those can be an hour of audio before the first line of the
 * story, with nothing to say how long they will last or whether they matter.
 *
 * The answer is not to teach people what a "preface" is. It is for the book to
 * announce itself -- what is in it, how long each part takes, and which part is
 * the work itself -- and to offer one control that skips straight to the story.
 *
 * Everything here is pure and works on any `Block[]`, so an uploaded PDF of a
 * book gets the same treatment as one from the catalogue.
 */

import type { Block } from '../documents/types.ts';
import { en } from '../i18n/messages/en.ts';
import type { Messages } from '../i18n/messages/index.ts';

export type SectionKind =
  | 'cover'
  | 'legal'
  | 'contents'
  | 'dedication'
  | 'epigraph'
  | 'foreword'
  | 'preface'
  | 'introduction'
  | 'prologue'
  | 'body'
  /** A part of a document that is not a book, so has no front matter. */
  | 'part'
  | 'epilogue'
  | 'afterword'
  | 'appendix'
  | 'notes'
  | 'glossary'
  | 'index';

/**
 * The work itself, as opposed to writing about the work. A prologue and an
 * epilogue belong to the story; a foreword and an introduction are commentary
 * on it, however interesting.
 */
const MAIN_TEXT: ReadonlySet<SectionKind> = new Set<SectionKind>([
  'prologue',
  'body',
  'part',
  'epilogue',
]);

const BACK_MATTER: ReadonlySet<SectionKind> = new Set<SectionKind>([
  'afterword',
  'appendix',
  'notes',
  'glossary',
  'index',
]);

export interface Section {
  kind: SectionKind;
  /** As printed in the book. */
  title: string;
  /** Plain language, for someone who has never needed the publishing word. */
  description: string;
  startBlockIndex: number;
  endBlockIndex: number;
  words: number;
  estimatedMinutes: number;
  isMainText: boolean;
}

export interface Outline {
  sections: Section[];
  /** Block index where the work itself begins, or null if none was found. */
  mainTextStart: number | null;
  frontMatterMinutes: number;
  mainTextMinutes: number;
  /** The whole text, whether or not any structure was found in it. */
  totalMinutes: number;
}

/** Speech at rate 1 lands near here; used only for "about N minutes". */
export const WORDS_PER_MINUTE = 180;

export function outlineOf(
  blocks: Block[],
  wordsPerMinute = WORDS_PER_MINUTE,
  m: Messages = en,
): Outline {
  const headings = blocks.filter((b) => b.role === 'heading' || b.role === 'title');

  // A book with no headings has no structure to offer; the caller falls back to
  // plain paragraph navigation.
  const totalMinutes = Math.max(1, Math.round(countWords(blocks) / wordsPerMinute));

  if (headings.length === 0) {
    return {
      sections: [],
      mainTextStart: null,
      frontMatterMinutes: 0,
      mainTextMinutes: 0,
      totalMinutes,
    };
  }

  const sections: Section[] = [];
  let seenBody = false;

  for (let i = 0; i < headings.length; i++) {
    const heading = headings[i];
    const end = i + 1 < headings.length ? headings[i + 1].index - 1 : blocks.length - 1;

    const kind = classify(heading.text, { seenBody, isFirst: i === 0 });
    if (kind === 'body' || kind === 'prologue') seenBody = true;

    const words = countWords(blocks.slice(heading.index, end + 1));

    sections.push({
      kind,
      title: heading.text,
      description: m.outline.kind[kind],
      startBlockIndex: heading.index,
      endBlockIndex: end,
      words,
      estimatedMinutes: Math.max(1, Math.round(words / wordsPerMinute)),
      isMainText: MAIN_TEXT.has(kind),
    });
  }

  promoteNamedDivisions(sections, m);
  treatAsPlainDocument(sections, m);

  const first = sections.find((s) => s.isMainText);
  const frontMatter = sections.filter(
    (s) => !s.isMainText && !BACK_MATTER.has(s.kind) && (!first || s.startBlockIndex < first.startBlockIndex),
  );

  return {
    sections,
    mainTextStart: first ? first.startBlockIndex : null,
    frontMatterMinutes: frontMatter.reduce((total, s) => total + s.estimatedMinutes, 0),
    mainTextMinutes: sections
      .filter((s) => s.isMainText)
      .reduce((total, s) => total + s.estimatedMinutes, 0),
    totalMinutes,
  };
}

/**
 * A document that is not a book has no front matter either.
 *
 * A letter, a report or a short handout has no "book itself" to skip to.
 * Before the work begins the classifier can only guess at an unlabelled
 * heading (a title page, an introduction), and for such a document the guess
 * is wrong: page 2 of a two-page PDF was described as "an introduction,
 * written about the book", and a two-page article was offered "start the book
 * itself" past its own title. So when nothing was recognised as the work
 * itself, or the whole text is too short to be a book, the guessed headings
 * (and any chapter-like ones) are simply its parts. Headings that name
 * themselves ("Contents", "Introduction") keep what they say they are.
 */
function treatAsPlainDocument(sections: Section[], m: Messages): void {
  const total = sections.reduce((sum, s) => sum + s.words, 0);
  if (sections.some((s) => s.isMainText) && total >= BOOK_WORDS) return;

  for (const section of sections) {
    // Classified as if the work had started: anything that then comes back as
    // body matched no pattern, so its front-matter kind was only a guess.
    if (classify(section.title, { seenBody: true, isFirst: false }) !== 'body') continue;
    section.kind = 'part';
    section.description = m.outline.kind.part;
    section.isMainText = true;
  }
}

/**
 * Below this, a text is a document rather than a book: about 25 minutes of
 * listening. The shortest books with front matter worth skipping run to tens of
 * thousands of words; uploaded letters, articles and handouts to hundreds.
 */
const BOOK_WORDS = 5000;

/** Front matter is short by nature; this much text is a division of the work. */
const SUBSTANTIAL_WORDS = 400;

/** Kinds that are front matter whatever their length. */
const ALWAYS_FRONT: ReadonlySet<SectionKind> = new Set<SectionKind>([
  'cover',
  'legal',
  'contents',
  'dedication',
  'epigraph',
]);

/**
 * Recognise divisions that are named rather than labelled.
 *
 * Plenty of books never write the word "chapter". Dubliners has "The Sisters",
 * Walden has "Economy", Jekyll and Hyde has "Story of the Door". Nothing
 * matches a chapter pattern, so without this every one of them is read as front
 * matter and the book appears to have no beginning at all.
 *
 * The signal is length. A dedication or a contents page is short; a division of
 * the work carries the work. So when nothing has been recognised as the book
 * itself, the first substantial section that is not obviously front matter is
 * where it begins, and everything from there on belongs to it.
 */
function promoteNamedDivisions(sections: Section[], m: Messages): void {
  if (sections.some((s) => s.isMainText)) return;

  const start = sections.findIndex(
    (s) => !ALWAYS_FRONT.has(s.kind) && s.words >= SUBSTANTIAL_WORDS,
  );
  if (start === -1) return;

  for (let i = start; i < sections.length; i++) {
    const section = sections[i];
    if (BACK_MATTER.has(section.kind)) break;
    section.kind = 'body';
    section.description = m.outline.kind.body;
    section.isMainText = true;
  }
}

const PATTERNS: [RegExp, SectionKind][] = [
  [/^(table of )?contents\b/i, 'contents'],
  [/^(list of )?illustrations\b/i, 'contents'],
  [/^dedication\b/i, 'dedication'],
  [/^epigraph\b/i, 'epigraph'],
  [/^forewords?\b/i, 'foreword'],
  [/^preface\b/i, 'preface'],
  [/^translator'?s? (note|preface)\b/i, 'preface'],
  [/^introduction\b/i, 'introduction'],
  [/^prologue\b/i, 'prologue'],
  [/^epilogue\b/i, 'epilogue'],
  [/^afterword\b/i, 'afterword'],
  [/^appendix\b/i, 'appendix'],
  [/^(foot)?notes\b/i, 'notes'],
  [/^glossary\b/i, 'glossary'],
  [/^index\b/i, 'index'],
  [/^(copyright|colophon|transcriber'?s? note)/i, 'legal'],
  // Divisions of the work, in the words books actually use. Kept in step with
  // the heading detector in gutenberg.ts: a word recognised there but not here
  // finds the heading and then files it as front matter, which is worse than
  // missing it, because the book appears to have no beginning.
  [/^(book|chapter|part|canto|act|scene|section|letter|volume|stave)\b/i, 'body'],
  [/^(cap[ií]tulo|primera parte|segunda parte)\b/i, 'body'],
  [/^(chapitre|livre|partie)\b/i, 'body'],
  [/^(kapitel)\b/i, 'body'],
  [/^제\s*\d+\s*장\b/, 'body'],
];

export function classify(
  title: string,
  context: { seenBody: boolean; isFirst: boolean } = { seenBody: false, isFirst: false },
): SectionKind {
  const text = title.trim();

  // "Dedication vii", "List of Illustrations xxv": a line of the contents
  // page, carrying its page reference in lowercase roman numerals, that was
  // taken for a heading. Chapters number themselves in capitals or digits.
  if (/^(?!(chapter|part|book|canto|act|scene)\b)\S.*\s[ivxlc]{1,7}\.?$/i.test(text) && /[ivxlc]\.?$/.test(text)) {
    return 'contents';
  }

  for (const [pattern, kind] of PATTERNS) {
    if (pattern.test(text)) return kind;
  }

  // A bare numeral or roman numeral is a chapter in almost every book that
  // numbers its chapters without labelling them.
  if (/^[\divxlcIVXLC]+[.)]?$/.test(text)) return 'body';

  // The very first heading, before any chapter has appeared, is the title page.
  if (context.isFirst && !context.seenBody) return 'cover';

  // Once the work has started, an unrecognised heading is part of it -- a named
  // chapter, most often. Before it starts, it is front matter of some kind.
  return context.seenBody ? 'body' : 'introduction';
}

function countWords(blocks: Block[]): number {
  let total = 0;
  for (const block of blocks) {
    // Korean and Chinese do not put spaces between words; characters over an
    // average word length is a closer estimate than counting spaces.
    total += /[㐀-鿿가-힯]/.test(block.text)
      ? Math.ceil(block.text.replace(/\s/g, '').length / 2.5)
      : block.text.trim().split(/\s+/).filter(Boolean).length;
  }
  return total;
}

/**
 * What the book says about itself when it is opened.
 *
 * Duration rather than page count, because a listener plans in minutes. Front
 * matter is summarised as a group rather than listed exhaustively -- a reader
 * wanting the detail can ask for the full list of parts.
 */
export function describeOutline(outline: Outline, title: string, m: Messages = en): string {
  if (outline.sections.length === 0) return m.outline.noSections(title);

  const first = outline.mainTextStart;
  const before = outline.sections.filter(
    (s) => first !== null && s.startBlockIndex < first,
  );
  const main = outline.sections.filter((s) => s.isMainText);

  // Not a book: no "book itself" to point to, just its parts.
  if (before.length === 0 && main.length > 0 && main.every((s) => s.kind === 'part')) {
    return `${title}. ${m.outline.documentParts(main.length, m.outline.duration(outline.mainTextMinutes))}`;
  }

  const parts: string[] = [`${title}.`];

  if (before.length > 0) {
    // Grouped by kind rather than listed one by one. A book with three
    // prefaces should say "three prefaces", not read the same sentence three
    // times -- which is what a listener actually hears otherwise.
    parts.push(
      m.outline.before(
        before.length,
        m.outline.listJoin(groupDescriptions(before, m)),
        m.outline.duration(outline.frontMatterMinutes),
      ),
    );
  }

  if (main.length > 0) {
    parts.push(m.outline.main(main.length, m.outline.duration(outline.mainTextMinutes)));
    if (before.length > 0) parts.push(m.outline.goStraight);
  }

  return parts.join(' ');
}

/** Collapse repeated kinds into "two prefaces" rather than saying it twice. */
function groupDescriptions(sections: Section[], m: Messages): string[] {
  const order: SectionKind[] = [];
  const counts = new Map<SectionKind, number>();

  for (const section of sections) {
    if (!counts.has(section.kind)) order.push(section.kind);
    counts.set(section.kind, (counts.get(section.kind) ?? 0) + 1);
  }

  return order.map((kind) => {
    const n = counts.get(kind) ?? 1;
    if (n === 1) return m.outline.kind[kind];
    // "the author's own note about the book" -> "2 of the author's own notes"
    // reads badly, so repeated parts get a plain count instead.
    return m.outline.repeated(n, m.outline.plural[kind]);
  });
}

export interface OutlineCheck {
  ok: boolean;
  problems: string[];
}

/**
 * Is this outline good enough to navigate by ear?
 *
 * The catalogue is curated on the strength of this. A sighted reader recovers
 * from a bad outline in seconds by glancing at the page; a listener cannot tell
 * "this book has no chapters" from "we failed to find them", and simply ends up
 * lost. A book that does not pass is left out rather than shipped broken.
 */
export function checkOutline(outline: Outline): OutlineCheck {
  const problems: string[] = [];
  const body = outline.sections.filter((s) => s.kind === 'body');

  // A short story has no chapters and needs none: an hour is a comfortable
  // sitting, and paragraph navigation is enough to move around it. Judged on
  // the whole text, so a work with no structure at all still counts.
  const shortWork = outline.totalMinutes <= 60;

  if (outline.sections.length === 0 && !shortWork) problems.push('no headings found');
  if (outline.mainTextStart === null && !shortWork) {
    problems.push('could not find where the book itself begins');
  }
  if (body.length < 3 && !shortWork) {
    problems.push(`only ${body.length} chapters found`);
  }

  // Front matter longer than the book means the split went wrong somewhere.
  if (outline.mainTextMinutes > 0 && outline.frontMatterMinutes > outline.mainTextMinutes) {
    problems.push('front matter longer than the book itself');
  }

  // One enormous chapter means the breaks were missed, leaving the reader a
  // single ten-hour block with nothing to navigate by.
  const longest = Math.max(0, ...body.map((s) => s.estimatedMinutes));
  if (body.length > 0 && outline.mainTextMinutes > 0 && longest > outline.mainTextMinutes * 0.6) {
    problems.push('one chapter holds most of the book, so breaks were probably missed');
  }

  return { ok: problems.length === 0, problems };
}
