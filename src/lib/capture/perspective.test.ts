import { test } from 'node:test';
import assert from 'node:assert/strict';

import { flatten, flattenedSize, solvePerspective, type RgbaImage } from './perspective.ts';
import type { Quad } from './geometry.ts';

/** An image with a distinct colour in each quadrant, so orientation is visible. */
function quadrants(width: number, height: number): RgbaImage {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const left = x < width / 2;
      const top = y < height / 2;
      data[i] = left ? 255 : 0;
      data[i + 1] = top ? 255 : 0;
      data[i + 2] = left === top ? 255 : 0;
      data[i + 3] = 255;
    }
  }
  return { data, width, height };
}

const at = (image: RgbaImage, x: number, y: number) => {
  const i = (Math.round(y) * image.width + Math.round(x)) * 4;
  return [image.data[i], image.data[i + 1], image.data[i + 2]];
};

test('the transform maps destination corners onto the source quad', () => {
  const quad: Quad = [
    { x: 20, y: 12 },
    { x: 92, y: 18 },
    { x: 104, y: 74 },
    { x: 8, y: 66 },
  ];
  const coefficients = solvePerspective(quad, 100, 60);
  assert.ok(coefficients);

  const [a, b, c, d, e, f, g, h] = coefficients!;
  const map = (x: number, y: number) => {
    const w = g * x + h * y + 1;
    return { x: (a * x + b * y + c) / w, y: (d * x + e * y + f) / w };
  };

  const corners = [map(0, 0), map(100, 0), map(100, 60), map(0, 60)];
  corners.forEach((corner, i) => {
    assert.ok(Math.abs(corner.x - quad[i].x) < 0.01, `corner ${i} x`);
    assert.ok(Math.abs(corner.y - quad[i].y) < 0.01, `corner ${i} y`);
  });
});

test('a degenerate quadrilateral is refused rather than producing nonsense', () => {
  const collapsed: Quad = [
    { x: 10, y: 10 },
    { x: 10, y: 10 },
    { x: 10, y: 10 },
    { x: 10, y: 10 },
  ];
  assert.equal(solvePerspective(collapsed, 100, 60), null);
});

test('the flattened size takes the longer of each pair of opposite edges', () => {
  // Nothing should be squashed: resampling stretches the foreshortened side
  // rather than throwing away detail from the near one.
  const trapezoid: Quad = [
    { x: 30, y: 0 },
    { x: 70, y: 0 },
    { x: 100, y: 50 },
    { x: 0, y: 50 },
  ];
  const size = flattenedSize(trapezoid);
  assert.equal(size.width, 100);
  assert.ok(size.height >= 50);
});

test('an already-rectangular region comes back unchanged', () => {
  const source = quadrants(80, 60);
  const whole: Quad = [
    { x: 0, y: 0 },
    { x: 80, y: 0 },
    { x: 80, y: 60 },
    { x: 0, y: 60 },
  ];

  const result = flatten(source, whole);
  assert.ok(result);
  assert.equal(result!.width, 80);
  assert.equal(result!.height, 60);

  // Quadrant colours stay where they were.
  assert.deepEqual(at(result!, 20, 15), [255, 255, 255]);
  assert.deepEqual(at(result!, 60, 15), [0, 255, 0]);
  assert.deepEqual(at(result!, 60, 45), [0, 0, 255]);
});

test('a tilted region is straightened, keeping its corners the right way round', () => {
  const source = quadrants(120, 90);
  // A trapezoid covering most of the image, narrower at the top.
  const tilted: Quad = [
    { x: 24, y: 6 },
    { x: 96, y: 6 },
    { x: 116, y: 84 },
    { x: 4, y: 84 },
  ];

  const result = flatten(source, tilted);
  assert.ok(result);

  // The top-left of the output must come from the top-left of the page, so the
  // white quadrant stays top-left and does not end up mirrored or rotated.
  const [r, g, b] = at(result!, result!.width * 0.15, result!.height * 0.12);
  assert.ok(r > 200 && g > 200 && b > 200, `expected white, got ${r},${g},${b}`);

  const bottomRight = at(result!, result!.width * 0.85, result!.height * 0.88);
  assert.ok(bottomRight[0] < 60 && bottomRight[1] < 60, 'expected the blue quadrant');
});
