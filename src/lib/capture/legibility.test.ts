import { test } from 'node:test';
import assert from 'node:assert/strict';

import { legibilityProblem, measureLegibility, MIN_SHARPNESS } from './legibility.ts';

const WIDTH = 1280;
const HEIGHT = 960;

/** A white page with lines of letter-sized black marks, like printed text. */
function textPage(): Uint8ClampedArray {
  const data = new Uint8ClampedArray(WIDTH * HEIGHT * 4).fill(255);
  for (let y = 80; y < HEIGHT - 80; y += 24) {
    for (let x = 80; x < WIDTH - 80; x += 10) {
      if ((x / 10 + y / 24) % 7 === 0) continue; // spaces between words
      for (let dy = 0; dy < 12; dy++) {
        for (let dx = 0; dx < 6; dx++) {
          const i = ((y + dy) * WIDTH + (x + dx)) * 4;
          data[i] = data[i + 1] = data[i + 2] = 20;
        }
      }
    }
  }
  return data;
}

/** A box blur of the given radius, as a shaking hand or a missed focus gives. */
function blurred(source: Uint8ClampedArray, radius: number): Uint8ClampedArray {
  const pass = (input: Uint8ClampedArray, horizontal: boolean) => {
    const output = new Uint8ClampedArray(input.length);
    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        let total = 0;
        let count = 0;
        for (let k = -radius; k <= radius; k++) {
          const sx = horizontal ? x + k : x;
          const sy = horizontal ? y : y + k;
          if (sx < 0 || sy < 0 || sx >= WIDTH || sy >= HEIGHT) continue;
          total += input[(sy * WIDTH + sx) * 4];
          count++;
        }
        const i = (y * WIDTH + x) * 4;
        output[i] = output[i + 1] = output[i + 2] = total / count;
        output[i + 3] = 255;
      }
    }
    return output;
  };
  return pass(pass(source, true), false);
}

const image = (data: Uint8ClampedArray) => ({ data, width: WIDTH, height: HEIGHT });

test('sharp printed text is legible', () => {
  const legibility = measureLegibility(image(textPage()));
  assert.ok(legibility.sharpness > MIN_SHARPNESS * 10, `sharpness ${legibility.sharpness}`);
  assert.equal(legibilityProblem(legibility), null);
});

test('blurred text is caught before the page is kept', () => {
  const legibility = measureLegibility(image(blurred(textPage(), 10)));
  assert.ok(legibility.sharpness < MIN_SHARPNESS, `sharpness ${legibility.sharpness}`);
  assert.equal(legibilityProblem(legibility), 'blurry');
});

test('a page photographed in the dark is caught, and darkness is named first', () => {
  const dim = textPage().map((value, i) => (i % 4 === 3 ? 255 : value * 0.12));
  assert.equal(legibilityProblem(measureLegibility(image(dim))), 'dark');
});

test('the measure does not depend on the camera resolution', () => {
  // The same page at half the size gives the same verdict.
  const full = textPage();
  const half = new Uint8ClampedArray((WIDTH / 2) * (HEIGHT / 2) * 4);
  for (let y = 0; y < HEIGHT / 2; y++) {
    for (let x = 0; x < WIDTH / 2; x++) {
      const from = (y * 2 * WIDTH + x * 2) * 4;
      half.set(full.subarray(from, from + 4), (y * (WIDTH / 2) + x) * 4);
    }
  }
  assert.equal(legibilityProblem(measureLegibility({ data: half, width: WIDTH / 2, height: HEIGHT / 2 })), null);
});
