/**
 * Finding the page in a camera frame.
 *
 * A page is nearly always the largest bright region against a darker surface,
 * which is a far more robust signal on a phone camera than edge detection: a
 * printed page is full of high-contrast edges of its own, and text lines defeat
 * a naive Hough transform.
 *
 * So: threshold light from dark, take the biggest light region, and fit a
 * quadrilateral to its outline.
 *
 *   Otsu threshold -> largest connected region -> convex hull -> four corners
 *
 * Written to run on a heavily downscaled frame (around 160 pixels wide), which
 * is enough to locate a page and cheap enough to repeat several times a second
 * on a phone while speech is playing.
 */

import { area, orderCorners, type Point, type Quad } from './geometry.ts';

export interface GrayImage {
  /** RGBA, four bytes per pixel, as produced by canvas getImageData. */
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

/** Below this share of the frame, a bright blob is not a page. */
const MIN_REGION_FRACTION = 0.05;

export function detectPageQuad(image: GrayImage): Quad | null {
  const gray = toGrayscale(image);
  const threshold = otsuThreshold(gray);
  const region = largestBrightRegion(gray, image.width, image.height, threshold);

  // Measured against the filled area, not the length of the outline: a page's
  // outline is a few hundred points while its area is tens of thousands, and
  // comparing the two rejects every real page.
  if (!region || region.size < image.width * image.height * MIN_REGION_FRACTION) {
    return null;
  }

  const hull = convexHull(region.boundary);
  if (hull.length < 4) return null;

  const corners = simplifyToQuad(hull);
  if (!corners) return null;

  const quad = orderCorners(corners);
  if (!quad) return null;

  // A sliver is a shadow or a table edge, not a page.
  return area(quad) >= image.width * image.height * MIN_REGION_FRACTION ? quad : null;
}

function toGrayscale(image: GrayImage): Uint8Array {
  const { data, width, height } = image;
  const gray = new Uint8Array(width * height);
  for (let i = 0, p = 0; p < gray.length; i += 4, p++) {
    // Rec. 601 luma; the exact weights matter far less than being consistent.
    gray[p] = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
  }
  return gray;
}

/**
 * Otsu's method: the threshold that best separates the histogram into two
 * groups. Chosen over a fixed value because it adapts to the lighting, which on
 * a hand-held phone changes with every frame.
 */
export function otsuThreshold(gray: Uint8Array): number {
  const histogram = new Array(256).fill(0);
  for (const value of gray) histogram[value]++;

  const total = gray.length;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * histogram[i];

  let sumBackground = 0;
  let weightBackground = 0;
  let best = 0;
  let threshold = 127;

  for (let t = 0; t < 256; t++) {
    weightBackground += histogram[t];
    if (weightBackground === 0) continue;

    const weightForeground = total - weightBackground;
    if (weightForeground === 0) break;

    sumBackground += t * histogram[t];
    const meanBackground = sumBackground / weightBackground;
    const meanForeground = (sum - sumBackground) / weightForeground;

    const variance =
      weightBackground * weightForeground * (meanBackground - meanForeground) ** 2;

    if (variance > best) {
      best = variance;
      threshold = t;
    }
  }

  return threshold;
}

/**
 * The largest connected group of pixels above the threshold, returned as its
 * boundary points. Flood filled iteratively rather than recursively: a page
 * region on even a small frame is thousands of pixels and would overflow the
 * stack.
 */
interface Region {
  /** Outline only; the interior says nothing about shape. */
  boundary: Point[];
  /** Filled pixel count. */
  size: number;
}

function largestBrightRegion(
  gray: Uint8Array,
  width: number,
  height: number,
  threshold: number,
): Region | null {
  const seen = new Uint8Array(gray.length);
  let best: Region | null = null;
  let bestSize = 0;

  const stack: number[] = [];

  for (let start = 0; start < gray.length; start++) {
    if (seen[start] || gray[start] <= threshold) continue;

    const boundary: Point[] = [];
    let size = 0;

    stack.push(start);
    seen[start] = 1;

    while (stack.length > 0) {
      const index = stack.pop()!;
      const x = index % width;
      const y = (index / width) | 0;
      size++;

      let isEdge = x === 0 || y === 0 || x === width - 1 || y === height - 1;

      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;

        const neighbour = ny * width + nx;
        if (gray[neighbour] <= threshold) {
          isEdge = true;
        } else if (!seen[neighbour]) {
          seen[neighbour] = 1;
          stack.push(neighbour);
        }
      }

      // Only the outline is kept; the interior tells us nothing about shape and
      // would multiply the work of the hull by a hundred.
      if (isEdge) boundary.push({ x, y });
    }

    if (size > bestSize) {
      bestSize = size;
      best = { boundary, size };
    }
  }

  return best;
}

/** Andrew's monotone chain. Returns the hull anticlockwise in image space. */
export function convexHull(points: Point[]): Point[] {
  if (points.length < 3) return points;

  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o: Point, a: Point, b: Point) =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

  const build = (input: Point[]): Point[] => {
    const chain: Point[] = [];
    for (const point of input) {
      while (chain.length >= 2 && cross(chain[chain.length - 2], chain[chain.length - 1], point) <= 0) {
        chain.pop();
      }
      chain.push(point);
    }
    chain.pop();
    return chain;
  };

  return [...build(sorted), ...build(sorted.reverse())];
}

/**
 * Reduce a hull to four corners by discarding, one at a time, the vertex whose
 * removal costs the least area. Simpler than tuning a Douglas-Peucker epsilon
 * and it always terminates with exactly four points.
 */
export function simplifyToQuad(hull: Point[]): Point[] | null {
  if (hull.length < 4) return null;

  const points = [...hull];

  while (points.length > 4) {
    let cheapest = 0;
    let cheapestCost = Infinity;

    for (let i = 0; i < points.length; i++) {
      const previous = points[(i - 1 + points.length) % points.length];
      const next = points[(i + 1) % points.length];
      const cost = Math.abs(
        (points[i].x - previous.x) * (next.y - previous.y) -
          (points[i].y - previous.y) * (next.x - previous.x),
      );

      if (cost < cheapestCost) {
        cheapestCost = cost;
        cheapest = i;
      }
    }

    points.splice(cheapest, 1);
  }

  return points;
}
