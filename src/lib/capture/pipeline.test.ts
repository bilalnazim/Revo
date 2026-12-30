import { test } from 'node:test';
import assert from 'node:assert/strict';

import { detectPageQuad, type GrayImage } from './detect.ts';
import { framingScore, guide, isSteady } from './guidance.ts';
import { flatten } from './perspective.ts';
import type { Quad } from './geometry.ts';

/**
 * The capture loop, driven by synthetic frames.
 *
 * The live loop does exactly this once every eighth of a second: look at the
 * frame, decide what to say, decide whether to photograph. What cannot be
 * checked here is how it feels in the hand -- see docs/ACCESSIBILITY.md.
 */

const WIDTH = 160;
const HEIGHT = 120;
const FRAME = { width: WIDTH, height: HEIGHT };

/**
 * A camera frame: a light page on a darker surface, with darker specks standing
 * in for print so the page is not a featureless block.
 */
function frame(corners: { x: number; y: number }[]): GrayImage {
  const data = new Uint8ClampedArray(WIDTH * HEIGHT * 4);

  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const inside = pointInPolygon(x + 0.5, y + 0.5, corners);
      const print = inside && y % 7 === 3 && x % 3 !== 0;
      const value = inside ? (print ? 170 : 232) : 45;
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

/** A rectangle centred in the frame, `scale` of the frame's size, shifted. */
function rect(scale: number, dx = 0, dy = 0) {
  const w = WIDTH * scale;
  const h = HEIGHT * scale;
  const x = (WIDTH - w) / 2 + dx;
  const y = (HEIGHT - h) / 2 + dy;
  return [
    { x, y },
    { x: x + w, y },
    { x: x + w, y: y + h },
    { x, y: y + h },
  ];
}

/** One pass of the live loop. */
function look(corners: { x: number; y: number }[]) {
  const quad = detectPageQuad(frame(corners));
  return { quad, advice: guide(quad, FRAME), score: framingScore(quad, FRAME) };
}

test('a page too far away is told to come closer, and the tone score is low', () => {
  const { advice, score } = look(rect(0.35));

  assert.equal(advice.kind, 'move-closer');
  assert.equal(advice.ready, false);
  assert.ok(score < 0.75, `expected a low score, got ${score}`);
});

test('a well framed page is called ready, and the tone score is high', () => {
  const { advice, score } = look(rect(0.72));

  assert.equal(advice.kind, 'hold-still');
  assert.equal(advice.ready, true);
  assert.ok(score > 0.75, `expected a high score, got ${score}`);
});

test('the tone score rises as the user follows the instructions', () => {
  // What the beeping actually tracks, over a plausible approach.
  const scores = [0.3, 0.45, 0.6, 0.72].map((scale) => look(rect(scale)).score);

  for (let i = 1; i < scores.length; i++) {
    assert.ok(
      scores[i] >= scores[i - 1],
      `score fell from ${scores[i - 1]} to ${scores[i]} while framing improved`,
    );
  }
});

test('an off-centre page is sent the right way, and centring makes it ready', () => {
  const off = look(rect(0.6, 26, 0));
  assert.equal(off.advice.kind, 'move-direction');
  assert.match(off.advice.message, /right/i);

  const centred = look(rect(0.6, 0, 0));
  assert.equal(centred.advice.ready, true);
});

test('the shutter waits for the framing to hold, not for one good frame', () => {
  const held = Array.from({ length: 4 }, () => look(rect(0.72)).quad);
  assert.ok(held.every(Boolean));
  assert.equal(isSteady(held, FRAME), true);

  // A hand drifting across the right position produces good frames that move.
  const drifting = [0, 5, 10, 15].map((dx) => look(rect(0.72, dx, 0)).quad);
  assert.equal(isSteady(drifting, FRAME), false);
});

test('a hand passing over the page interrupts the run rather than firing', () => {
  const interrupted = [
    look(rect(0.72)).quad,
    look(rect(0.72)).quad,
    null,
    look(rect(0.72)).quad,
  ];
  assert.equal(isSteady(interrupted, FRAME), false);
});

test('the photograph is straightened onto the detected page', () => {
  // A page seen at an angle, as one photographed by hand always is.
  const tilted = [
    { x: 44, y: 14 },
    { x: 116, y: 14 },
    { x: 138, y: 104 },
    { x: 22, y: 104 },
  ];
  const image = frame(tilted);
  const quad = detectPageQuad(image);
  assert.ok(quad, 'expected the page to be found');

  const flattened = flatten(image, quad as Quad);
  assert.ok(flattened, 'expected the page to be straightened');

  // Output is a rectangle roughly the size of the page's longest edges, not of
  // the whole frame: the surface around the page is cropped away.
  assert.ok(flattened!.width > 80 && flattened!.width <= WIDTH + 4);
  assert.ok(flattened!.height > 70 && flattened!.height <= HEIGHT + 4);

  // Corners now hold page, not the dark surface that surrounded it.
  const corner = (x: number, y: number) =>
    flattened!.data[(Math.round(y) * flattened!.width + Math.round(x)) * 4];
  assert.ok(corner(4, 4) > 120, 'top-left corner should be page, not background');
  assert.ok(
    corner(flattened!.width - 5, flattened!.height - 5) > 120,
    'bottom-right corner should be page, not background',
  );
});

test('the whole loop, from an empty view to a photograph', () => {
  // Nothing in view.
  const empty = guide(detectPageQuad(frame([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }])), FRAME);
  assert.equal(empty.kind, 'no-page');

  // The user brings the page in, too far at first, then closer.
  assert.equal(look(rect(0.3)).advice.kind, 'move-closer');
  assert.equal(look(rect(0.5)).advice.kind, 'move-closer');

  // Then holds it steady, and the shutter fires.
  const settled = Array.from({ length: 4 }, () => look(rect(0.72)).quad);
  assert.equal(guide(settled[3], FRAME).ready, true);
  assert.equal(isSteady(settled, FRAME), true);

  const captured = flatten(frame(rect(0.72)), settled[3] as Quad);
  assert.ok(captured && captured.width > 0 && captured.height > 0);
});
