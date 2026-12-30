/**
 * Reading a Project Gutenberg plain-text book into Revo's document model.
 *
 * Plain text is a gift compared with a PDF: no columns, no perspective, no
 * recognition. The whole problem is structural -- finding the headings so a
 * listener can navigate, and telling the book apart from the boilerplate
 * wrapped around it.
 *
 * Parsing is separated from fetching so it can be tested without the network,
 * and so a book is only ever fetched once and then kept.
 */

import type { Block } from '../documents/types.ts';
import { detectLanguage } from '../documents/language.ts';

export interface BookMetadata {
  title: string;
  author: string;
  translator?: string;
  language: string;
  /** Project Gutenberg's own id, and our catalogue key. */
  gutenbergId: number;
}

export interface ParsedBook {
  metadata: Omit<BookMetadata, 'gutenbergId'>;
  blocks: Block[];
}

const START = /^\*\*\*\s*START OF (THE|THIS) PROJECT GUTENBERG EBOOK.*$/im;
const END = /^\*\*\*\s*END OF (THE|THIS) PROJECT GUTENBERG EBOOK.*$/im;

/** A printed page, roughly, so "page 40" means something to a reader. */
const CHARS_PER_PAGE = 1800;

/** Longer than this and it is a sentence someone set in capitals, not a heading. */
const MAX_HEADING_LENGTH = 70;

const HEADING_WORDS =
  /^(book|chapter|part|canto|act|scene|section|letter|volume|preface|foreword|introduction|prologue|epilogue|afterword|appendix|glossary|index|contents|dedication|footnotes|notes)\b/i;

export function parseGutenbergText(raw: string): ParsedBook {
  const text = raw.replace(/\r\n/g, '\n');

  const metadata = readMetadata(text);
  const body = stripBoilerplate(text);
  const blocks = refineHeadings(toBlocks(body, metadata.language));

  return { metadata, blocks };
}

/**
 * The licence header and footer are not the book. They also contain the word
 * "Project Gutenberg" hundreds of times, which is a miserable thing to be read
 * aloud before a novel starts.
 */
function stripBoilerplate(text: string): string {
  const start = text.match(START);
  const end = text.match(END);

  const from = start?.index !== undefined ? start.index + start[0].length : 0;
  const to = end?.index !== undefined ? end.index : text.length;

  return text.slice(from, to).trim();
}

function readMetadata(text: string): ParsedBook['metadata'] {
  const header = text.slice(0, text.match(START)?.index ?? 4000);
  const field = (name: string) =>
    header.match(new RegExp(`^${name}:\\s*(.+)$`, 'im'))?.[1]?.trim();

  const language = field('Language') ?? 'English';

  return {
    title: field('Title') ?? 'Untitled',
    author: field('Author') ?? 'Unknown',
    translator: field('Translator'),
    language,
  };
}

/**
 * Blank-line separated paragraphs, with headings picked out.
 *
 * The signal that separates a real heading from a line of the table of contents
 * is indentation: Gutenberg sets headings hard against the left margin and
 * indents contents entries. Without that check, every entry in the contents
 * becomes a section of its own and the outline is twice the size it should be.
 */
/**
 * Bump when the parser's output changes shape, so books already fetched are
 * parsed again on next open rather than keeping the old blocks forever.
 *
 * The cost is stated in catalogue-store.ts: block indices are what positions
 * and bookmarks point at, so a reader partway through a re-parsed book may
 * land a paragraph or two from where they were. Bump deliberately.
 *
 *   1  first release
 *   2  illustration markup dropped; stray brackets stripped from headings
 */
export const PARSER_VERSION = 2;

/**
 * Illustrated editions mark pictures as "[Illustration]" or "[Illustration:
 * caption]", and sometimes wrap a chapter heading inside the brackets so that
 * "CHAPTER I.]" arrives as its own paragraph. A bare marker says nothing to a
 * listener and is dropped; a caption is kept without its brackets; a stray
 * unmatched bracket at either end is markup residue.
 */
function stripIllustrationResidue(text: string): string {
  if (/^\[illustration\.?\]$/i.test(text)) return '';
  const caption = text.match(/^\[illustration:\s*(.+?)\]?$/i);
  if (caption) return caption[1].trim();
  let cleaned = text;
  if (cleaned.endsWith(']') && !cleaned.includes('[')) cleaned = cleaned.slice(0, -1).trim();
  if (cleaned.startsWith('[') && !cleaned.includes(']')) cleaned = cleaned.slice(1).trim();
  return cleaned;
}

function toBlocks(body: string, language: string): Block[] {
  const paragraphs = body.split(/\n\s*\n/);
  const blocks: Block[] = [];
  let characters = 0;
  let seenHeading = false;

  for (const raw of paragraphs) {
    const lines = raw.split('\n');
    const text = stripIllustrationResidue(
      lines.map((line) => line.trim()).join(' ').replace(/\s+/g, ' ').trim(),
    );
    if (text.length === 0) continue;

    characters += text.length;
    const page = Math.floor(characters / CHARS_PER_PAGE) + 1;

    // Indentation is deliberately not required. Editions differ, and demanding
    // a flush-left heading loses every chapter in the ones that indent them.
    // Contents listings are excluded by their shape instead -- see collapseRuns.
    const present = lines.filter((line) => line.trim().length > 0);
    const first = present[0]?.trim() ?? '';

    // One line, or two: many editions set the label and its title as a single
    // block -- "CHAPTER I." then "Down the Rabbit-Hole." with no blank line
    // between. Requiring a single line loses every chapter in those books.
    const shapedLikeHeading =
      present.length === 1
        ? text.length <= MAX_HEADING_LENGTH
        : present.length === 2 &&
          text.length <= MAX_HEADING_LENGTH * 1.5 &&
          HEADING_WORDS.test(first);

    const heading =
      shapedLikeHeading &&
      (HEADING_WORDS.test(first) || isSetInCapitals(text) || /^[\divxlcIVXLC]+[.)]?$/.test(text));

    blocks.push({
      index: blocks.length,
      role: heading ? (seenHeading ? 'heading' : 'title') : 'paragraph',
      ...(heading ? { level: seenHeading ? 2 : 1 } : {}),
      text,
      page,
      // Per block, so a Greek epigraph inside an English book still gets a
      // sensible voice.
      lang: detectLanguage(text) === 'ko' ? 'ko' : languageTag(language),
    });

    if (heading) seenHeading = true;
  }

  return blocks;
}

/**
 * Second pass over detected headings, using what follows each one.
 *
 * Setting a line in capitals is not enough to make it a heading. Two things
 * come out of a real book looking exactly like one:
 *
 *   - A signature. "S. BUTLER." closes a preface in capitals, hard against the
 *     left margin, and would otherwise open a section of its own containing
 *     nothing.
 *   - A chapter's descriptive subtitle. "BOOK III" is followed by "TELEMACHUS
 *     VISITS NESTOR AT PYLOS", and treating them separately leaves an empty
 *     one-line chapter followed by an untitled twenty-six minute one.
 *
 * Both are recognisable the same way: a heading with no text of its own before
 * the next heading. Where the first is a labelled division it absorbs the
 * second as a subtitle; otherwise it was never a heading at all.
 */
function refineHeadings(blocks: Block[]): Block[] {
  const isHeading = (block: Block | undefined) =>
    block !== undefined && (block.role === 'heading' || block.role === 'title');

  blocks = collapseRuns(blocks);

  // Pass one: a labelled division absorbs the subtitle that follows it.
  const merged: Block[] = [];
  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    const next = blocks[i + 1];

    // The second must NOT be a labelled division of its own, or two real
    // chapters get welded together -- which is what a contents listing looks
    // like from here.
    if (
      isHeading(block) &&
      isHeading(next) &&
      HEADING_WORDS.test(block.text) &&
      !HEADING_WORDS.test(next.text)
    ) {
      // "BOOK III" + "TELEMACHUS VISITS NESTOR AT PYLOS" -> one chapter, and
      // the subtitle is worth hearing: it says what happens in it.
      merged.push({ ...block, text: `${block.text.replace(/[.:\s]+$/, '')}. ${next.text}` });
      i++;
      continue;
    }
    merged.push(block);
  }

  // Pass two: drop headings that open nothing.
  const out: Block[] = [];
  for (let i = 0; i < merged.length; i++) {
    const block = merged[i];

    if (isHeading(block) && !HEADING_WORDS.test(block.text) && looksLikeSignOff(merged, i)) {
      out.push({ ...block, role: 'paragraph', level: undefined });
      continue;
    }
    out.push(block);
  }

  return out.map((block, index) => {
    const cleaned: Block = { ...block, index };
    if (cleaned.level === undefined) delete cleaned.level;
    return cleaned;
  });
}

/**
 * Collapse a table of contents back into a list.
 *
 * A contents page is a long run of lines that each look exactly like a heading,
 * because each one *is* a heading -- somewhere else in the book. Left alone,
 * Moby Dick gains a hundred and thirty phantom chapters before chapter one, and
 * the outline becomes useless.
 *
 * What separates a contents listing from real chapters is that nothing comes
 * between the entries. Real chapters have chapters' worth of prose between
 * them. So a long unbroken run of headings is a listing: the first entry stays
 * as its heading, and the rest become the text of that section, which is what
 * they are.
 */
function collapseRuns(blocks: Block[]): Block[] {
  const isHeading = (block: Block) => block.role === 'heading' || block.role === 'title';
  const out = [...blocks];

  let runStart = -1;
  for (let i = 0; i <= out.length; i++) {
    const heading = i < out.length && isHeading(out[i]);

    if (heading && runStart === -1) runStart = i;

    if (!heading && runStart !== -1) {
      const length = i - runStart;
      if (length >= CONTENTS_RUN_LENGTH) {
        for (let j = runStart + 1; j < i; j++) {
          out[j] = { ...out[j], role: 'paragraph', level: undefined };
        }
      }
      runStart = -1;
    }
  }

  return out;
}

/** A run of this many uninterrupted headings is a listing, not a set of sections. */
const CONTENTS_RUN_LENGTH = 4;

/**
 * Whether a detected heading is really the end of the passage above it.
 *
 * A preface signed "S. BUTLER." puts a name in capitals hard against the left
 * margin, which is indistinguishable from a heading by shape alone. What gives
 * it away is its position and what follows: it comes after prose rather than
 * starting a page, and it opens almost nothing before the next real heading.
 * A chapter genuinely titled with a name has a chapter's worth of text under it.
 */
function looksLikeSignOff(blocks: Block[], at: number): boolean {
  const previous = blocks[at - 1];
  if (!previous || previous.role !== 'paragraph') return false;

  let words = 0;
  for (let i = at + 1; i < blocks.length; i++) {
    const block = blocks[i];
    if (block.role === 'heading' || block.role === 'title') break;
    words += block.text.trim().split(/\s+/).filter(Boolean).length;
    if (words >= SIGN_OFF_MAX_WORDS) return false;
  }

  return true;
}

/** A heading opening less than this much text was not opening a section. */
const SIGN_OFF_MAX_WORDS = 200;

function isSetInCapitals(text: string): boolean {
  const letters = text.replace(/[^\p{L}]/gu, '');
  return letters.length >= 3 && letters === letters.toUpperCase();
}

function languageTag(language: string): string {
  const name = language.toLowerCase();
  if (name.startsWith('korean')) return 'ko';
  if (name.startsWith('spanish')) return 'es';
  if (name.startsWith('french')) return 'fr';
  if (name.startsWith('german')) return 'de';
  return 'en';
}

/**
 * Fetch one book's plain text.
 *
 * Called once per book, when someone first opens it, and then kept -- Project
 * Gutenberg asks not to be crawled, and a catalogue of a few dozen titles has
 * no reason to re-fetch anything.
 */
export async function fetchGutenbergText(gutenbergId: number): Promise<string> {
  const candidates = [
    `https://www.gutenberg.org/cache/epub/${gutenbergId}/pg${gutenbergId}.txt`,
    `https://www.gutenberg.org/files/${gutenbergId}/${gutenbergId}-0.txt`,
  ];

  let lastError: unknown;

  for (const url of candidates) {
    try {
      const response = await fetch(url, {
        headers: { 'User-Agent': 'Revo/1.0 (accessible reading tool; contact via project owner)' },
      });
      if (!response.ok) {
        lastError = new Error(`${url} returned ${response.status}`);
        continue;
      }
      const text = await response.text();
      if (text.length > 1000) return text;
      lastError = new Error(`${url} returned too little text`);
    } catch (error) {
      lastError = error;
    }
  }

  throw new Error(
    `Could not download book ${gutenbergId} from Project Gutenberg: ${String(lastError)}`,
  );
}
