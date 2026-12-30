/**
 * Quadrilaterals, for a page seen at an angle by a camera.
 *
 * Corners are always in the order top-left, top-right, bottom-right,
 * bottom-left, as the page is oriented -- not as they happen to fall in the
 * image. Everything downstream depends on that, so `orderCorners` is the only
 * sanctioned way to build one from loose points.
 */

export interface Point {
  x: number;
  y: number;
}

export type Quad = [Point, Point, Point, Point];

export interface FrameSize {
  width: number;
  height: number;
}

export const TL = 0;
export const TR = 1;
export const BR = 2;
export const BL = 3;

export function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function centroid(quad: Quad): Point {
  return {
    x: (quad[0].x + quad[1].x + quad[2].x + quad[3].x) / 4,
    y: (quad[0].y + quad[1].y + quad[2].y + quad[3].y) / 4,
  };
}

/** Shoelace formula; always positive, whichever way round the corners run. */
export function area(quad: Quad): number {
  let total = 0;
  for (let i = 0; i < 4; i++) {
    const a = quad[i];
    const b = quad[(i + 1) % 4];
    total += a.x * b.y - b.x * a.y;
  }
  return Math.abs(total) / 2;
}

/**
 * Put four loose points into corner order.
 *
 * The usual trick: for an upright-ish quadrilateral, x+y is smallest at the
 * top-left and largest at the bottom-right, while x-y separates the other two.
 * It is robust to moderate rotation, which is all a hand-held phone produces.
 */
export function orderCorners(points: Point[]): Quad | null {
  if (points.length !== 4) return null;

  const bySum = [...points].sort((a, b) => a.x + a.y - (b.x + b.y));
  const byDiff = [...points].sort((a, b) => a.x - a.y - (b.x - b.y));

  const quad: Quad = [bySum[0], byDiff[3], bySum[3], byDiff[0]];

  // Degenerate input can map two corners to the same point.
  const unique = new Set(quad.map((p) => `${p.x},${p.y}`));
  return unique.size === 4 ? quad : null;
}

/** How far outside the frame a quad reaches, as a fraction of frame size. */
export function outsideFrame(quad: Quad, frame: FrameSize): number {
  let worst = 0;
  for (const p of quad) {
    worst = Math.max(
      worst,
      -p.x / frame.width,
      -p.y / frame.height,
      (p.x - frame.width) / frame.width,
      (p.y - frame.height) / frame.height,
    );
  }
  return Math.max(0, worst);
}

/**
 * A corner this close to the frame's border is not a corner of the page: it is
 * where the page runs out of view. The detector only ever sees pixels inside
 * the frame, so a page cut off by the edge comes back with corners sitting on
 * the border, never beyond it. Counting only corners beyond the frame meant
 * "I can see 2 of the four corners, move back" could not happen with a real
 * camera, and a half-visible page was told to move closer instead.
 */
const EDGE_MARGIN = 0.003;

export function cornersOutside(quad: Quad, frame: FrameSize): number {
  // At least one pixel: the detector runs on a 160 x 120 frame, where a page
  // cut off by the edge has its corner on pixel 0 or 159.
  const mx = Math.max(1, frame.width * EDGE_MARGIN);
  const my = Math.max(1, frame.height * EDGE_MARGIN);
  return quad.filter(
    (p) => p.x <= mx || p.y <= my || p.x >= frame.width - 1 - mx || p.y >= frame.height - 1 - my,
  ).length;
}

/**
 * How far from square-on the camera is, as the larger ratio between opposite
 * sides. A page photographed flat has parallel opposite edges of equal length;
 * tilting the camera makes the near edge longer than the far one.
 */
export function perspectiveSkew(quad: Quad): number {
  const top = distance(quad[TL], quad[TR]);
  const bottom = distance(quad[BL], quad[BR]);
  const left = distance(quad[TL], quad[BL]);
  const right = distance(quad[TR], quad[BR]);

  const horizontal = ratio(top, bottom);
  const vertical = ratio(left, right);
  return Math.max(horizontal, vertical);
}

/** Which way the tilt runs, so guidance can name it. */
export function skewDirection(quad: Quad): 'top' | 'bottom' | 'left' | 'right' | null {
  const top = distance(quad[TL], quad[TR]);
  const bottom = distance(quad[BL], quad[BR]);
  const left = distance(quad[TL], quad[BL]);
  const right = distance(quad[TR], quad[BR]);

  if (ratio(top, bottom) >= ratio(left, right)) {
    if (ratio(top, bottom) < 1.02) return null;
    // A shorter top edge means the top of the page is further away.
    return top < bottom ? 'top' : 'bottom';
  }
  if (ratio(left, right) < 1.02) return null;
  return left < right ? 'left' : 'right';
}

/** Rotation of the page's top edge from horizontal, in degrees, signed. */
export function rotationDegrees(quad: Quad): number {
  const dx = quad[TR].x - quad[TL].x;
  const dy = quad[TR].y - quad[TL].y;
  return (Math.atan2(dy, dx) * 180) / Math.PI;
}

function ratio(a: number, b: number): number {
  const [small, large] = a < b ? [a, b] : [b, a];
  return small === 0 ? Infinity : large / small;
}
