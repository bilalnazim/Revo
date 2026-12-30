/**
 * Turning laid-out paragraphs into the document model.
 *
 * Layout analysis (see layout.ts) answers "what order". This answers "what
 * kind": which paragraphs are headings a listener can navigate by, and which
 * are running heads and page numbers that must not interrupt playback.
 */

import { detectLanguage } from '../documents/language.ts';
import type { Block, BlockRole, ExtractionWarning } from '../documents/types.ts';
import {
  groupIntoLines,
  linesToParagraphs,
  median,
  xyCut,
  type ParagraphCandidate,
  type PositionedItem,
} from './layout.ts';

export interface PageLayout {
  /** 1-based. */
  page: number;
  width: number;
  height: number;
  items: PositionedItem[];
}

interface Candidate extends ParagraphCandidate {
  page: number;
  pageHeight: number;
}

/** Fraction of page height at top and bottom treated as margin furniture. */
const MARGIN_BAND = 0.08;

/** A heading is set larger than body text; below this ratio, treat it as body. */
const HEADING_SIZE_RATIO = 1.15;

/** Headings are short. Beyond this, a large-set run of text is body copy. */
const HEADING_MAX_WORDS = 14;

export function buildBlocks(pages: PageLayout[]): {
  blocks: Block[];
  warnings: ExtractionWarning[];
} {
  const warnings: ExtractionWarning[] = [];
  const candidates: Candidate[] = [];

  for (const page of pages) {
    if (page.items.length === 0) {
      warnings.push({
        code: 'no-text-layer',
        message: `Page ${page.page} contained no readable text.`,
        page: page.page,
        key: 'page-no-text',
        params: { page: page.page },
      });
      continue;
    }

    const lines = groupIntoLines(page.items);
    
  }

  if (candidates.length === 0) {
    warnings.push({
      code: 'empty-result',
      message: 'No text could be read from this document.',
      key: 'no-text',
    });
    return { blocks: [], warnings };
  }

  const bodyHeight = bodyTextHeight(candidates);
  const furniture = detectFurniture(candidates, pages.length, bodyHeight);
  const ordered = orderFurnitureWithinPages(candidates, furniture);
  const headingSizes = new Set<number>();

  for (const candidate of ordered) {
    if (!furniture.has(candidate) && isHeading(candidate, bodyHeight)) {
      headingSizes.add(round(candidate.height));
    }
  }

  // Largest heading size becomes level 1, next largest level 2, and so on.
  const levelBySize = new Map<number, number>();
  [...headingSizes]
    .sort((a, b) => b - a)
    .forEach((size, i) => levelBySize.set(size, Math.min(i + 1, 6)));

  const blocks: Block[] = [];
  let seenHeading = false;

  for (const candidate of ordered) {
    const furnitureRole = furniture.get(candidate);
    let role: BlockRole;
    let level: number | undefined;

    if (furnitureRole) {
      role = furnitureRole;
    } else if (isHeading(candidate, bodyHeight)) {
      level = levelBySize.get(round(candidate.height)) ?? 2;
      // The first level-1 heading on the opening page is the document title.
      role = !seenHeading && candidate.page === 1 && level === 1 ? 'title' : 'heading';
      seenHeading = true;
    } else {
      role = 'paragraph';
    }

    blocks.push({
      index: blocks.length,
      role,
      ...(level !== undefined ? { level } : {}),
      text: candidate.text,
      page: candidate.page,
      lang: detectLanguage(candidate.text),
    });
  }

  if (!blocks.some((b) => b.role === 'heading' || b.role === 'title')) {
    warnings.push({
      code: 'reading-order-uncertain',
      message:
        'No headings were detected, so section navigation is unavailable. You can still move by paragraph.',
      key: 'no-headings',
    });
  }

  return { blocks, warnings };
}

/**
 * Body text height, measured over multi-line paragraphs only. Single-line
 * candidates are exactly the headings and page numbers we are trying to
 * distinguish, so including them would drag the baseline toward what we are
 * measuring against.
 */
function bodyTextHeight(candidates: Candidate[]): number {
  const multiLine = candidates.filter((c) => c.lines.length > 1);
  // Any wrapped paragraph is a better sample than the whole page. Falling back
  // to every candidate on a short document would fold the headings into the
  // measurement they are about to be compared against, and a page holding one
  // title and one paragraph would find no heading at all.
  const sample = multiLine.length > 0 ? multiLine : candidates;
  return median(sample.map((c) => c.height)) || 10;
}

function isHeading(candidate: Candidate, bodyHeight: number): boolean {
  if (candidate.lines.length > 2) return false;
  if (countWords(candidate.text) > HEADING_MAX_WORDS) return false;
  return candidate.height >= bodyHeight * HEADING_SIZE_RATIO;
}

function countWords(text: string): number {
  // Korean and Chinese do not delimit words with spaces; approximate by
  // character count so a short Hangul heading is not mistaken for a long one.
  if (/[㐀-鿿가-힯]/.test(text)) return Math.ceil(text.length / 3);
  return text.trim().split(/\s+/).length;
}

/**
 * Identify running heads and page numbers.
 *
 * A single number in a margin is furniture on its own. Anything else has to
 * prove itself by repeating across pages -- digits normalised away, so
 * "Chapter 3, page 41" and "Chapter 3, page 42" count as the same running head.
 * A phrase appearing in the margin of one page only is far more likely to be
 * real content sitting near the edge.
 */
function detectFurniture(
  candidates: Candidate[],
  pageCount: number,
  bodyHeight: number,
): Map<Candidate, BlockRole> {
  const result = new Map<Candidate, BlockRole>();
  const inMargin = candidates.filter(
    (c) =>
      c.lines.length === 1 &&
      marginRole(c) !== null &&
      // A chapter or section heading sitting at the top of a page is in the
      // margin band and repeats across pages once its number is normalised
      // away, so it looks exactly like a running head by position alone. Type
      // size is what separates them: furniture is set no larger than body copy,
      // headings larger. Without this, headings vanish from navigation, and
      // silently -- they are simply never spoken.
      !isHeading(c, bodyHeight),
  );

  const pagesByText = new Map<string, Set<number>>();
  for (const candidate of inMargin) {
    const key = normalise(candidate.text);
    const pages = pagesByText.get(key) ?? new Set<number>();
    pages.add(candidate.page);
    pagesByText.set(key, pages);
  }

  for (const candidate of inMargin) {
    const isBareNumber = /^[\divxlcIVXLC.\-\s]+$/.test(candidate.text.trim());
    const repeats =
      pageCount >= 3 &&
      (pagesByText.get(normalise(candidate.text))?.size ?? 0) >= pageCount * 0.5;

    if (isBareNumber || repeats) {
      result.set(candidate, marginRole(candidate)!);
    }
  }

  return result;
}

/**
 * Put each page's furniture where it belongs in that page's reading order:
 * running heads first, page numbers last.
 *
 * Layout analysis places them by geometry, so a page number centred at the foot
 * of a two-column page can land between the columns. It is never spoken, but it
 * is read by anyone following the text with a screen reader or magnification,
 * and a page number interrupting mid-page is exactly the kind of small wrongness
 * that erodes trust in the rest of the reading order.
 */
function orderFurnitureWithinPages(
  candidates: Candidate[],
  furniture: Map<Candidate, BlockRole>,
): Candidate[] {
  const rank = (candidate: Candidate) => {
    const role = furniture.get(candidate);
    if (role === 'pageHeader') return 0;
    if (role === 'pageFooter') return 2;
    return 1;
  };

  const byPage = new Map<number, Candidate[]>();
  const pageOrder: number[] = [];

  for (const candidate of candidates) {
    if (!byPage.has(candidate.page)) {
      byPage.set(candidate.page, []);
      pageOrder.push(candidate.page);
    }
    byPage.get(candidate.page)!.push(candidate);
  }

  return pageOrder.flatMap((page) => {
    const group = byPage.get(page)!;
    // Stable: only the furniture moves, body content keeps its layout order.
    return group
      .map((candidate, i) => ({ candidate, i }))
      .sort((a, b) => rank(a.candidate) - rank(b.candidate) || a.i - b.i)
      .map((entry) => entry.candidate);
  });
}

function marginRole(candidate: Candidate): BlockRole | null {
  const band = candidate.pageHeight * MARGIN_BAND;
  if (candidate.y <= band) return 'pageHeader';
  if (candidate.y >= candidate.pageHeight - band) return 'pageFooter';
  return null;
}

function normalise(text: string): string {
  return text.replace(/\d+/g, '#').trim().toLowerCase();
}

function round(value: number): number {
  return Math.round(value * 2) / 2;
}
