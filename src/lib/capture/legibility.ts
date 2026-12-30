/**
 * Whether a photographed page can actually be read.
 *
 * Framing tells us the page is in the right place; it says nothing about
 * whether the words came out. Someone who cannot see the photograph has no way
 * to notice that it is blurred or too dark -- they would find out only when the
 * document read back as nothing, after they had put the book away. So before a
 * page is kept, it is checked here, and a bad one is retaken with a spoken
 * reason instead of saved.
 *
 * Two measures, both on the straightened page:
 *
 *   - Sharpness: the variance of the Laplacian. Printed text is full of sharp
 *     edges, each of which gives the Laplacian a large response; blur smooths
 *     them away and the variance collapses. It is the standard cheap blur
 *     measure and needs no knowledge of the language on the page.
 *   - Brightness: mean luminance. A dim room gives a dark, noisy photograph
 *     that the text reader cannot use, and is the one problem the user can fix
 *     by moving.
 *
 * Measured on the page scaled to a fixed width, so the same thresholds hold
 * whatever resolution the phone's camera produces.
 *
 * Pure, so it can be tested on hand-built images.
 */

export interface Legibility {
  /** Variance of the Laplacian of the luminance. Higher is sharper. */
  sharpness: number;
  /** Mean luminance, 0 (black) to 255 (white). */
  brightness: number;
}

export type LegibilityProblem = 'blurry' | 'dark';

/** Pages are measured at about this width, whatever the camera produced. */
export const MEASURE_WIDTH = 640;

/**
 * Below this, the text has lost its edges. Measured on a printed test page:
 * sharp text scores about 30,000, a slight blur a few thousand, a blur that
 * still leaves letters readable several hundred, and fully smeared text about
 * 50. So this sits well below anything readable: refusing a good page is worse
 * than keeping a soft one, because a refusal is asked for again while the user
 * holds still and cannot tell why. (Three refusals in a row keep the page
 * anyway, with a warning; see CameraCapture.)
 */
export const MIN_SHARPNESS = 100;

/** Below this, the photograph is too dark for the text to be read. */
export const MIN_BRIGHTNESS = 45;

interface Pixels {
  data: Uint8ClampedArray | Uint8Array;
  width: number;
  height: number;
}

export function measureLegibility(image: Pixels): Legibility {
  const { data, width, height } = image;
  // Sample every `step` pixels, which is a nearest-neighbour downscale to about
  // MEASURE_WIDTH without allocating a second image.
  const step = Math.max(1, Math.round(width / MEASURE_WIDTH));
  const columns = Math.floor(width / step);
  const rows = Math.floor(height / step);
  if (columns < 3 || rows < 3) return { sharpness: 0, brightness: 0 };

  const luma = new Float32Array(columns * rows);
  let total = 0;
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const i = (row * step * width + column * step) * 4;
      const value = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      luma[row * columns + column] = value;
      total += value;
    }
  }

  let sum = 0;
  let sumOfSquares = 0;
  let count = 0;
  for (let row = 1; row < rows - 1; row++) {
    for (let column = 1; column < columns - 1; column++) {
      const at = row * columns + column;
      const laplacian =
        4 * luma[at] - luma[at - 1] - luma[at + 1] - luma[at - columns] - luma[at + columns];
      sum += laplacian;
      sumOfSquares += laplacian * laplacian;
      count++;
    }
  }

  const mean = sum / count;
  return {
    sharpness: sumOfSquares / count - mean * mean,
    brightness: total / (columns * rows),
  };
}

/** What, if anything, would stop this page being read. Darkness is said first: it is the cause of most blur. */
export function legibilityProblem(legibility: Legibility): LegibilityProblem | null {
  if (legibility.brightness < MIN_BRIGHTNESS) return 'dark';
  if (legibility.sharpness < MIN_SHARPNESS) return 'blurry';
  return null;
}
