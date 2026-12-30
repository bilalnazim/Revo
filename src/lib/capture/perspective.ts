/**
 * Flattening a photographed page into a rectangle.
 *
 * A page shot by hand is always a trapezoid. Recognition copes with mild
 * perspective, but reading order does not: the layout analysis assumes columns
 * are vertical and lines are horizontal, and a page that leans puts the right
 * column's lines lower than the left's, which is exactly the geometry that
 * defeats a clean gutter. Straightening first keeps the shared layout code
 * correct for photographs as well as PDFs.
 */

import { distance, TL, TR, BR, BL, type Quad } from './geometry.ts';

export interface RgbaImage {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

/**
 * The projective transform taking the unit-ish destination rectangle to the
 * quadrilateral in the source image, as the eight coefficients of
 *
 *   x' = (a·x + b·y + c) / (g·x + h·y + 1)
 *   y' = (d·x + e·y + f) / (g·x + h·y + 1)
 *
 * Solved rather than approximated, because an affine fit cannot represent
 * perspective at all and would leave one edge of the page stretched.
 */
export function solvePerspective(quad: Quad, width: number, height: number): number[] | null {
  const destination: [number, number][] = [
    [0, 0],
    [width, 0],
    [width, height],
    [0, height],
  ];
  const source: [number, number][] = [
    [quad[TL].x, quad[TL].y],
    [quad[TR].x, quad[TR].y],
    [quad[BR].x, quad[BR].y],
    [quad[BL].x, quad[BL].y],
  ];

  const matrix: number[][] = [];
  const rhs: number[] = [];

  for (let i = 0; i < 4; i++) {
    const [x, y] = destination[i];
    const [u, v] = source[i];
    matrix.push([x, y, 1, 0, 0, 0, -x * u, -y * u]);
    rhs.push(u);
    matrix.push([0, 0, 0, x, y, 1, -x * v, -y * v]);
    rhs.push(v);
  }

  return solve(matrix, rhs);
}

/** Gaussian elimination with partial pivoting; the system is only 8 by 8. */
function solve(matrix: number[][], rhs: number[]): number[] | null {
  const n = rhs.length;
  const a = matrix.map((row, i) => [...row, rhs[i]]);

  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) pivot = row;
    }
    if (Math.abs(a[pivot][col]) < 1e-10) return null; // Degenerate quadrilateral.
    [a[col], a[pivot]] = [a[pivot], a[col]];

    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = a[row][col] / a[col][col];
      for (let k = col; k <= n; k++) a[row][k] -= factor * a[col][k];
    }
  }

  // Fully reduced above, so each row now reads: coefficient * value = rhs.
  return a.map((row, i) => row[n] / row[i]);
}

/**
 * The size a flattened page should be: the longer of each pair of opposite
 * edges, so nothing is squashed. Taking the longer edge means resampling only
 * ever stretches the foreshortened side rather than discarding detail from the
 * near one.
 */
export function flattenedSize(quad: Quad): { width: number; height: number } {
  const width = Math.max(distance(quad[TL], quad[TR]), distance(quad[BL], quad[BR]));
  const height = Math.max(distance(quad[TL], quad[BL]), distance(quad[TR], quad[BR]));
  return { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) };
}

/**
 * Resample the quadrilateral into an upright rectangle, sampling bilinearly so
 * small text does not alias into unreadable speckle.
 */
export function flatten(image: RgbaImage, quad: Quad): RgbaImage | null {
  const { width, height } = flattenedSize(quad);
  const coefficients = solvePerspective(quad, width, height);
  if (!coefficients) return null;

  const [a, b, c, d, e, f, g, h] = coefficients;
  const out = new Uint8ClampedArray(width * height * 4);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const denominator = g * x + h * y + 1;
      const sourceX = (a * x + b * y + c) / denominator;
      const sourceY = (d * x + e * y + f) / denominator;

      const target = (y * width + x) * 4;
      sampleBilinear(image, sourceX, sourceY, out, target);
    }
  }

  return { data: out, width, height };
}

function sampleBilinear(
  image: RgbaImage,
  x: number,
  y: number,
  out: Uint8ClampedArray,
  target: number,
): void {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;

  for (let channel = 0; channel < 4; channel++) {
    const topLeft = pixel(image, x0, y0, channel);
    const topRight = pixel(image, x0 + 1, y0, channel);
    const bottomLeft = pixel(image, x0, y0 + 1, channel);
    const bottomRight = pixel(image, x0 + 1, y0 + 1, channel);

    const top = topLeft + (topRight - topLeft) * fx;
    const bottom = bottomLeft + (bottomRight - bottomLeft) * fx;
    out[target + channel] = top + (bottom - top) * fy;
  }
}

/** Edge-clamped, so sampling just outside the frame does not wrap or blacken. */
function pixel(image: RgbaImage, x: number, y: number, channel: number): number {
  const cx = Math.min(Math.max(x, 0), image.width - 1);
  const cy = Math.min(Math.max(y, 0), image.height - 1);
  return image.data[(cy * image.width + cx) * 4 + channel];
}
