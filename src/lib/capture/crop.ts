/**
 * Crop handles: moving the four corners of a photographed page by hand, with
 * every move described aloud.
 *
 * The camera finds the corners itself, and that is usually right. When it is
 * not (a dark table edge taken for the page, a corner under a thumb), the
 * corners can be moved one at a time, by dragging or with the arrow keys. A
 * reader who cannot see the photograph is told where each corner sits and
 * which way the page's own corner is, the way the camera guidance tells them
 * which way to move the phone.
 */

import { BL, BR, TL, TR, distance, type FrameSize, type Point, type Quad } from './geometry.ts';
import type { Messages } from '../i18n/messages/index.ts';
import type { Locale } from '../i18n/locale.ts';

export type CornerName = 'topLeft' | 'topRight' | 'bottomRight' | 'bottomLeft';

/** In quad order: TL, TR, BR, BL. */
export const CORNERS: readonly CornerName[] = ['topLeft', 'topRight', 'bottomRight', 'bottomLeft'];

/** One arrow-key press moves a corner this fraction of the photograph; with Shift, five times as far. */
export const STEP = 0.01;
export const BIG_STEP = 0.05;

/**
 * Within this fraction of the photograph's diagonal, a corner is on the page
 * corner. About 2%: closer than a finger can place it, and far tighter than
 * the margin that would clip text.
 */
export const ON_CORNER = 0.02;

/** Twice the cross product of (b - a) and (c - b): its sign says which way the path turns at b. */
function turn(a: Point, b: Point, c: Point): number {
  return (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
}

/**
 * Whether the four corners still enclose a page: a convex quadrilateral, all
 * turns the same way, with some area. Dragging one corner past another folds
 * the shape over itself, and a folded shape cannot be straightened.
 */
export function isUsableQuad(quad: Quad): boolean {
  const turns = quad.map((p, i) => turn(quad[(i + 3) % 4], p, quad[(i + 1) % 4]));
  const allPositive = turns.every((t) => t > 0);
  const allNegative = turns.every((t) => t < 0);
  if (!allPositive && !allNegative) return false;
  // Clockwise in image coordinates (y down) is the order TL, TR, BR, BL.
  if (!allPositive) return false;
  const area =
    Math.abs(
      quad.reduce((sum, p, i) => {
        const q = quad[(i + 1) % 4];
        return sum + p.x * q.y - q.x * p.y;
      }, 0),
    ) / 2;
  return area > 0;
}

export type MoveResult =
  | { ok: true; quad: Quad; clamped: boolean }
  | { ok: false; quad: Quad; reason: 'crossed' };

/**
 * Move one corner by (dx, dy) pixels. The corner stays inside the photograph
 * (clamped, and said so); a move that would fold the page is refused and the
 * corners are left as they were.
 */
export function moveCorner(quad: Quad, index: number, dx: number, dy: number, frame: FrameSize): MoveResult {
  return placeCorner(quad, index, { x: quad[index].x + dx, y: quad[index].y + dy }, frame);
}

/** Put one corner at a point, as a drag does. Same rules as {@link moveCorner}. */
export function placeCorner(quad: Quad, index: number, to: Point, frame: FrameSize): MoveResult {
  const x = Math.min(frame.width - 1, Math.max(0, to.x));
  const y = Math.min(frame.height - 1, Math.max(0, to.y));
  const clamped = x !== to.x || y !== to.y;
  const next = quad.map((p, i) => (i === index ? { x, y } : { ...p })) as Quad;
  if (!isUsableQuad(next)) return { ok: false, quad, reason: 'crossed' };
  return { ok: true, quad: next, clamped };
}

/** Where a corner sits, as whole percentages from the left and top of the photograph. */
export function cornerPosition(point: Point, frame: FrameSize): { left: number; top: number } {
  return {
    left: Math.round((point.x / (frame.width - 1)) * 100),
    top: Math.round((point.y / (frame.height - 1)) * 100),
  };
}

export type CornerAdvice =
  | { kind: 'on-corner' }
  | { kind: 'move'; horizontal: 'left' | 'right' | null; vertical: 'up' | 'down' | null }
  | { kind: 'unknown' };

/**
 * Which way the page's own corner is from where this corner now sits.
 *
 * `found` is the page as the detector sees it in the photograph. Without one
 * there is nothing to steer toward, and only the position can be given.
 * Directions are given only on an axis where the gap is worth a move, so a
 * corner that is right horizontally hears only "up" or "down".
 */
export function adviseCorner(point: Point, target: Point | null, frame: FrameSize): CornerAdvice {
  if (!target) return { kind: 'unknown' };
  const diagonal = Math.hypot(frame.width, frame.height);
  if (distance(point, target) <= diagonal * ON_CORNER) return { kind: 'on-corner' };

  const slack = diagonal * (ON_CORNER / 2);
  const dx = target.x - point.x;
  const dy = target.y - point.y;
  return {
    kind: 'move',
    horizontal: Math.abs(dx) > slack ? (dx > 0 ? 'right' : 'left') : null,
    vertical: Math.abs(dy) > slack ? (dy > 0 ? 'down' : 'up') : null,
  };
}

/**
 * The sentence for one corner: its name, where it is, and which way the page
 * corner is. Used both as the handle's accessible name and as what is said
 * after a move.
 */
export function describeCorner(
  quad: Quad,
  index: number,
  found: Quad | null,
  frame: FrameSize,
  m: Messages,
): string {
  const words = m.capture.crop;
  const name = words.corner[CORNERS[index]];
  const where = cornerPosition(quad[index], frame);
  const advice = adviseCorner(quad[index], found ? found[index] : null, frame);

  const position = words.position(where.left, where.top);
  if (advice.kind === 'on-corner') return `${name}. ${words.onCorner} ${position}`;
  if (advice.kind === 'unknown') return `${name}. ${position}`;
  return `${name}. ${words.towardCorner(advice.horizontal, advice.vertical)} ${position}`;
}

/** How many corners sit on the page's own corners; for the summary said when the handles open. */
export function cornersOnPage(quad: Quad, found: Quad | null, frame: FrameSize): number {
  if (!found) return 0;
  return quad.filter((p, i) => adviseCorner(p, found[i], frame).kind === 'on-corner').length;
}

// -- Voice ---------------------------------------------------------------------

/** How far one spoken move goes, as a fraction of the photograph: "a little", plain, "a lot". */
export const VOICE_STEPS = { small: 0.01, normal: 0.03, big: 0.08 } as const;

export type CropCommand =
  | { type: 'select'; corner: number }
  | { type: 'move'; corner: number | null; dx: -1 | 0 | 1; dy: -1 | 0 | 1; size: keyof typeof VOICE_STEPS }
  | { type: 'snap'; corner: number | null }
  | { type: 'where'; corner: number | null }
  | { type: 'apply' }
  | { type: 'reset' }
  | { type: 'cancel' };

interface CropVocabulary {
  open: string[];
  corners: [string[], string[], string[], string[]];
  up: string[];
  down: string[];
  left: string[];
  right: string[];
  small: string[];
  big: string[];
  where: string[];
  snap: string[];
  apply: string[];
  reset: string[];
  cancel: string[];
}

const VOCABULARY: Record<Locale, CropVocabulary> = {
  en: {
    open: ['adjust', 'corners', 'corner', 'crop', 'edges'],
    // TL, TR, BR, BL.
    corners: [
      ['top left', 'upper left', 'top-left'],
      ['top right', 'upper right', 'top-right'],
      ['bottom right', 'lower right', 'bottom-right'],
      ['bottom left', 'lower left', 'bottom-left'],
    ],
    up: ['up', 'upward', 'upwards', 'higher'],
    down: ['down', 'downward', 'downwards', 'lower'],
    left: ['left'],
    right: ['right'],
    small: ['a little', 'a bit', 'slightly', 'tiny', 'little'],
    big: ['a lot', 'lots', 'much', 'far', 'way'],
    where: ['where', 'position', 'say it again', 'repeat'],
    snap: ['snap', 'to the corner', 'onto the corner', 'on the corner', 'to the page corner'],
    apply: ['use these', 'use them', 'use the corners', 'use it', 'apply', 'save', 'looks good', 'okay', 'ok', 'done'],
    reset: ['put them back', 'put back', 'put the corners back', 'reset', 'start again', 'start over', 'undo'],
    cancel: ['keep the photograph', 'keep the photo', 'keep it', 'cancel', 'never mind', 'leave it'],
  },
  ko: {
    open: ['모서리', '조정', '자르기', '가장자리'],
    corners: [
      ['왼쪽 위', '왼쪽위', '좌상단'],
      ['오른쪽 위', '오른쪽위', '우상단'],
      ['오른쪽 아래', '오른쪽아래', '우하단'],
      ['왼쪽 아래', '왼쪽아래', '좌하단'],
    ],
    up: ['위로', '위쪽', '올려'],
    down: ['아래로', '아래쪽', '내려'],
    left: ['왼쪽'],
    right: ['오른쪽'],
    small: ['조금', '살짝'],
    big: ['많이', '크게', '멀리'],
    where: ['어디', '위치', '다시'],
    snap: ['맞춰', '붙여', '모서리로'],
    apply: ['사용', '저장', '좋아', '완료', '됐어'],
    reset: ['되돌려', '되돌리', '처음'],
    cancel: ['취소', '그대로'],
  },
};

/** English on word boundaries; Korean as substrings, since particles attach to the word. */
function has(said: string, words: string[], locale: Locale): boolean {
  return words.some((word) =>
    locale === 'ko' || word.includes(' ') || word.includes('-')
      ? said.includes(word)
      : new RegExp(`\\b${word}\\b`).test(said),
  );
}

/** Whether, between pages, the speaker asked for the crop handles. */
export function asksForCrop(text: string, locale: Locale = 'en'): boolean {
  return has(text.toLowerCase(), VOCABULARY[locale].open, locale);
}

/**
 * A spoken crop command, or null.
 *
 * "Top left" picks a corner; "up", "left a little", "right a lot" move the
 * chosen one; both in one breath ("bottom right, up a bit") does both. The
 * corner's own name is taken out before looking for a direction: "top left"
 * contains "left", and "lower left" contains "lower", which would otherwise
 * read as moves.
 */
export function parseCropCommand(text: string, locale: Locale = 'en'): CropCommand | null {
  const v = VOCABULARY[locale];
  let said = text.toLowerCase().replace(/[.,!?]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!said) return null;

  // Whole-screen answers first: "keep it" and "put back" must not be read as
  // moves, and none of them contain a corner name.
  if (has(said, v.cancel, locale)) return { type: 'cancel' };
  if (has(said, v.reset, locale)) return { type: 'reset' };

  let corner: number | null = null;
  v.corners.forEach((names, index) => {
    if (corner !== null) return;
    const name = names.find((n) => said.includes(n));
    if (name) {
      corner = index;
      said = said.replace(name, ' ');
    }
  });

  if (has(said, v.snap, locale)) return { type: 'snap', corner };
  if (has(said, v.where, locale)) return { type: 'where', corner };

  const dx = has(said, v.left, locale) ? -1 : has(said, v.right, locale) ? 1 : 0;
  const dy = has(said, v.up, locale) ? -1 : has(said, v.down, locale) ? 1 : 0;
  if (dx !== 0 || dy !== 0) {
    const size = has(said, v.small, locale) ? 'small' : has(said, v.big, locale) ? 'big' : 'normal';
    return { type: 'move', corner, dx, dy, size };
  }

  if (corner !== null) return { type: 'select', corner };
  if (has(said, v.apply, locale)) return { type: 'apply' };
  return null;
}

export { TL, TR, BR, BL };
