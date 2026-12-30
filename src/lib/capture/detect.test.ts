import { test } from 'node:test';
import assert from 'node:assert/strict';

import { detectPageQuad, otsuThreshold, type GrayImage } from './detect.ts';
import { TL, TR, BR, BL } from './geometry.ts';

const WIDTH = 160;
const HEIGHT = 120;

/** A dark frame with a light quadrilateral painted on it, as a camera would see. */
function frameWith(corners: { x: number; y: number }[], noise = 0): GrayImage {
  const data = new Uint8ClampedArray(WIDTH * HEIGHT * 4);

  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const inside = pointInPolygon(x + 0.5, y + 0.5, corners);
      // A page is light, the surface under it dark; noise stands in for the
      // print on the page and the texture of a table.
      const value = (inside ? 225 : 40) + (noise ? ((x * 31 + y * 17) % noise) - noise / 2 : 0);
      const i = (y * WIDTH + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = value;
      data[i + 3] = 255;
    }
  }

  return { data, width: WIDTH, height: HEIGHT };
}

function pointInPolygon(x: number, y: number, polygon: { x: number; y: number }[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i];
    const b = polygon[j];
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}

/** Corners are approximate; detection works on a blocky downscaled frame. */
function assertNear(actual: { x: number; y: number }, expected: { x: number; y: number }, tolerance = 6) {
  assert.ok(
    Math.hypot(actual.x - expected.x, actual.y - expected.y) <= tolerance,
    `expected near (${expected.x}, ${expected.y}), got (${actual.x}, ${actual.y})`,
  );
}

test('Otsu finds a threshold between the two brightness groups', () => {
  const gray = new Uint8Array([30, 32, 35, 200, 210, 220]);
  // Otsu returns the top of the darker group: pixels above it are foreground.
  const threshold = otsuThreshold(gray);
  assert.ok(threshold >= 35 && threshold < 200, `got ${threshold}`);
});

test('an upright page is found, with its corners in order', () => {
  const expected = [
    { x: 30, y: 20 },
    { x: 130, y: 20 },
    { x: 130, y: 100 },
    { x: 30, y: 100 },
  ];

  const quad = detectPageQuad(frameWith(expected));
  assert.ok(quad, 'expected a page to be found');

  assertNear(quad![TL], expected[0]);
  assertNear(quad![TR], expected[1]);
  assertNear(quad![BR], expected[2]);
  assertNear(quad![BL], expected[3]);
});

test('a page seen at an angle is still found', () => {
  // Narrower at the top, as a page photographed from slightly above appears.
  const expected = [
    { x: 45, y: 18 },
    { x: 115, y: 18 },
    { x: 140, y: 102 },
    { x: 20, y: 102 },
  ];

  const quad = detectPageQuad(frameWith(expected));
  assert.ok(quad, 'expected a tilted page to be found');

  assertNear(quad![TL], expected[0], 8);
  assertNear(quad![TR], expected[1], 8);
  assertNear(quad![BR], expected[2], 8);
  assertNear(quad![BL], expected[3], 8);
});

test('a rotated page is found and its corners still map to the page, not the frame', () => {
  const expected = [
    { x: 40, y: 30 },
    { x: 120, y: 18 },
    { x: 130, y: 92 },
    { x: 50, y: 104 },
  ];

  const quad = detectPageQuad(frameWith(expected));
  assert.ok(quad, 'expected a rotated page to be found');

  // The top-left corner of the page must be the page's own top-left, not
  // whichever detected point happens to sit nearest the frame's origin.
  assertNear(quad![TL], expected[0], 8);
  assertNear(quad![BR], expected[2], 8);
});

test('print on the page and texture on the table do not defeat detection', () => {
  const expected = [
    { x: 30, y: 20 },
    { x: 130, y: 20 },
    { x: 130, y: 100 },
    { x: 30, y: 100 },
  ];

  const quad = detectPageQuad(frameWith(expected, 40));
  assert.ok(quad, 'expected detection to survive noise');
  assertNear(quad![TL], expected[0], 8);
});

test('an empty view finds nothing rather than inventing a page', () => {
  const data = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = data[i + 1] = data[i + 2] = 40;
    data[i + 3] = 255;
  }

  assert.equal(detectPageQuad({ data, width: WIDTH, height: HEIGHT }), null);
});

test('a small bright speck is not mistaken for a page', () => {
  const speck = [
    { x: 70, y: 55 },
    { x: 78, y: 55 },
    { x: 78, y: 62 },
    { x: 70, y: 62 },
  ];

  assert.equal(detectPageQuad(frameWith(speck)), null);
});
