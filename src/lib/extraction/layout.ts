/**
 * Turning positioned glyphs into reading order.
 *
 * A PDF stores text as items placed at coordinates. It carries no notion of
 * "paragraph", "column", or "what to read next". Reconstructing that is the
 * single highest-value step in this product: a two-column paper read straight
 * across is worse than useless to a listener, because it still sounds like
 * language and cannot be skimmed to recover from the error.
 *
 * The approach is recursive XY-cut, the classic page-segmentation algorithm:
 * repeatedly split a region at wide whitespace gutters -- vertically into
 * columns, horizontally into bands -- until no cut remains. Leaves are emitted
 * left-to-right within top-to-bottom bands, which is reading order.
 *
 * Everything here is pure and coordinate-space agnostic (y increases downward),
 * so it can be unit tested with hand-built boxes and reused by any extraction
 * provider able to report item positions.
 */

export interface PositionedItem {
  text: string;
  /** Left edge. */
  x: number;
  /** Top edge, y increasing downward. */
  y: number;
  width: number;
  /** Approximate glyph height, used as a proxy for font size. */
  height: number;
  fontName?: string;
}

export interface Line {
  items: PositionedItem[];
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const right = (r: Rect) => r.x + r.width;
export const bottom = (r: Rect) => r.y + r.height;

export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Hangul, kana and Han. Line joining differs for these: no space is inserted. */
const CJK = /[぀-ヿ㐀-䶿一-鿿豈-﫿가-힯]/;
const HANGUL = /[가-힯]/;

/**
 * Whether two items on the same line meet with no space between them.
 *
 * Chinese and Japanese put no spaces between words, so a visible gap between
 * two Han or kana items is tracking, not a word boundary. Korean is written
 * with spaces between words, so a gap between two Hangul items on one line is
 * a space -- producers that emit one item per word and no space items would
 * otherwise run every Korean line into one word. (Line breaks are a
 * different question; see joinLines.)
 */
function spaceless(before: string, after: string): boolean {
  const last = before.slice(-1);
  const first = after.slice(0, 1);
  return CJK.test(last) && CJK.test(first) && !HANGUL.test(last) && !HANGUL.test(first);
}

export function detectLang(text: string): string {
  return HANGUL.test(text) ? 'ko' : 'en';
}

/**
 * Group items sharing a baseline into lines.
 *
 * Items on one visual line rarely share an exact y, so the tolerance scales
 * with glyph height rather than being a fixed number of points.
 */
export function groupIntoLines(items: PositionedItem[]): Line[] {
  const usable = items.filter((it) => it.text.trim().length > 0);
  if (usable.length === 0) return [];

  const bodyHeight = median(usable.map((i) => i.height)) || 10;
  const tolerance = bodyHeight * 0.5;

  const byY = [...usable].sort((a, b) => a.y - b.y || a.x - b.x);
  const rows: PositionedItem[][] = [];

  for (const item of byY) {
    const row = rows[rows.length - 1];
    if (row && Math.abs(item.y - row[0].y) <= tolerance) {
      row.push(item);
    } else {
      rows.push([item]);
    }
  }

  // A shared baseline does not mean a shared line. In a two-column layout the
  // first line of each column sits at the same y, and merging them here would
  // destroy the gutter before xyCut ever sees the page. Split a row wherever
  // the horizontal gap is far too wide to be word spacing.
  const segments = rows.flatMap((row) => {
    const ordered = [...row].sort((a, b) => a.x - b.x);
    const rowHeight = median(ordered.map((i) => i.height)) || bodyHeight;
    const out: PositionedItem[][] = [[ordered[0]]];

    for (let i = 1; i < ordered.length; i++) {
      const gap = ordered[i].x - right(ordered[i - 1]);
      if (gap > rowHeight * 1.2) out.push([ordered[i]]);
      else out[out.length - 1].push(ordered[i]);
    }
    return out;
  });

  return segments.map((ordered) => {
    const x = Math.min(...ordered.map((i) => i.x));
    const y = Math.min(...ordered.map((i) => i.y));
    return {
      items: ordered,
      text: joinItems(ordered),
      x,
      y,
      width: Math.max(...ordered.map(right)) - x,
      height: Math.max(...ordered.map((i) => i.height)),
    };
  });
}

/**
 * Join items within a line, inserting a space only where the gap between items
 * suggests one and the scripts either side call for it. PDFs frequently emit a
 * single word as several items with no space item between them.
 */
function joinItems(items: PositionedItem[]): string {
  let out = '';
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (i > 0) {
      const prev = items[i - 1];
      const gap = item.x - right(prev);
      const needsSpace =
        gap > prev.height * 0.18 && !/\s$/.test(out) && !spaceless(prev.text, item.text);
      if (needsSpace) out += ' ';
    }
    out += item.text;
  }
  return out.replace(/\s+/g, ' ').trim();
}

/**
 * Recursive XY-cut. Returns groups of lines, ordered as they should be read.
 *
 * A gutter only counts when no line crosses it, so a heading spanning both
 * columns correctly prevents a vertical cut at that level -- the horizontal cut
 * separating heading from body runs first, and the columns beneath it are then
 * cut cleanly on the next recursion.
 */
export function xyCut(lines: Line[], depth = 0): Line[][] {
  if (lines.length <= 1 || depth > 12) return lines.length ? [lines] : [];

  const bodyHeight = median(lines.map((l) => l.height)) || 10;

  const vertical = findGutter(lines, 'x', bodyHeight * 1.2);
  if (vertical !== null) {
    const left = lines.filter((l) => right(l) <= vertical);
    const rightSide = lines.filter((l) => right(l) > vertical);
    if (left.length && rightSide.length) {
      return [...xyCut(left, depth + 1), ...xyCut(rightSide, depth + 1)];
    }
  }

  const horizontal = findGutter(lines, 'y', bodyHeight * 1.6);
  if (horizontal !== null) {
    const above = lines.filter((l) => bottom(l) <= horizontal);
    const below = lines.filter((l) => bottom(l) > horizontal);
    if (above.length && below.length) {
      return [...xyCut(above, depth + 1), ...xyCut(below, depth + 1)];
    }
  }

  // A leaf is a single block of text, where top-to-bottom then left-to-right
  // is reading order.
  return [[...lines].sort((a, b) => a.y - b.y || a.x - b.x)];
}

/**
 * Midpoint of the widest whitespace band along one axis that no line crosses,
 * or null when nothing exceeds `minGap`. Widest rather than first, so a page
 * splits at its most structurally significant boundary.
 */
function findGutter(lines: Line[], axis: 'x' | 'y', minGap: number): number | null {
  const spans = lines
    .map((l): [number, number] => (axis === 'x' ? [l.x, right(l)] : [l.y, bottom(l)]))
    .sort((a, b) => a[0] - b[0]);

  let bestGap = 0;
  let bestMid: number | null = null;
  let reach = spans[0][1];

  for (let i = 1; i < spans.length; i++) {
    const [start, end] = spans[i];
    const gap = start - reach;
    if (gap > bestGap) {
      bestGap = gap;
      bestMid = reach + gap / 2;
    }
    reach = Math.max(reach, end);
  }

  return bestGap >= minGap ? bestMid : null;
}

export interface ParagraphCandidate {
  lines: Line[];
  text: string;
  /** Largest glyph height in the group, compared against body text elsewhere. */
  height: number;
  y: number;
  x: number;
}

/**
 * Split one column's lines into paragraphs.
 *
 * Vertical gap is the primary signal. Where leading is uniform -- justified
 * text with no extra space between paragraphs -- the fallback is the pair of
 * signals that mark a boundary in print: the previous line stops short of the
 * column edge, and the next line is indented.
 */
export function linesToParagraphs(lines: Line[]): ParagraphCandidate[] {
  if (lines.length === 0) return [];

  const ordered = [...lines].sort((a, b) => a.y - b.y || a.x - b.x);
  const columnLeft = Math.min(...ordered.map((l) => l.x));
  const columnRight = Math.max(...ordered.map(right));
  const columnWidth = columnRight - columnLeft || 1;

  const gaps: number[] = [];
  for (let i = 1; i < ordered.length; i++) {
    gaps.push(ordered[i].y - bottom(ordered[i - 1]));
  }
  const typicalGap = median(gaps.filter((g) => g >= 0));
  const typicalHeight = median(ordered.map((l) => l.height)) || 10;

  const groups: Line[][] = [[ordered[0]]];

  for (let i = 1; i < ordered.length; i++) {
    const line = ordered[i];
    const prev = ordered[i - 1];
    const gap = line.y - bottom(prev);

    const gapBreak = gap > Math.max(typicalGap * 1.6, typicalHeight * 0.5);
    const prevStopsShort = right(prev) < columnRight - columnWidth * 0.15;
    const isIndented = line.x > columnLeft + typicalHeight * 0.4;

    // A change of type size means a change of kind. Without this, a heading set
    // tight against the paragraph beneath it merges into that paragraph, and is
    // then lost as a navigation point -- silently, because the words are still
    // spoken, just not as a heading.
    // 15 point on a 12 point body -- the commonest heading there is -- differs
    // by exactly a fifth, so the bar sits below that.
    const sizeBreak =
      Math.abs(line.height - prev.height) > Math.max(line.height, prev.height) * 0.15;

    if (gapBreak || sizeBreak || (prevStopsShort && isIndented)) groups.push([line]);
    else groups[groups.length - 1].push(line);
  }

  return groups.map((group) => ({
    lines: group,
    text: joinLines(group),
    height: Math.max(...group.map((l) => l.height)),
    y: Math.min(...group.map((l) => l.y)),
    x: Math.min(...group.map((l) => l.x)),
  }));
}

/**
 * Join wrapped lines into paragraph text: repair words broken by a hyphen at a
 * line end, and omit the joining space between CJK characters, where a line
 * break carries no space of its own.
 */
function joinLines(lines: Line[]): string {
  let out = '';
  for (let i = 0; i < lines.length; i++) {
    const text = lines[i].text;
    if (i === 0) {
      out = text;
      continue;
    }
    if (/[‐-―-]$/.test(out) && /^[\p{Ll}\p{Lu}]/u.test(text)) {
      out = out.replace(/[‐-―-]$/, '') + text;
    } else if (CJK.test(out.slice(-1)) && CJK.test(text.slice(0, 1))) {
      // Hangul included, on purpose. Korean is set with breaks allowed between
      // any two syllables, so a line end may fall inside a word as often as
      // between words, and the PDF cannot say which. A missing space between
      // words is something Korean speech engines handle every day; a false
      // space inside a word splits it in the reader's ear. The lesser harm.
      out += text;
    } else {
      out += ' ' + text;
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}
