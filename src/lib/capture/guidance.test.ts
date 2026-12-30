import { test } from 'node:test';
import assert from 'node:assert/strict';

import { framingScore, guide, isSteady } from './guidance.ts';
import type { FrameSize, Quad } from './geometry.ts';

const frame: FrameSize = { width: 1000, height: 750 };

/**
 * A rectangle in corner order, optionally shifted. `scale` is the fraction of
 * the frame's width the page spans.
 */
function page(scale = 0.75, dx = 0, dy = 0): Quad {
  const w = frame.width * scale;
  const h = frame.height * scale;
  const x = (frame.width - w) / 2 + dx;
  const y = (frame.height - h) / 2 + dy;
  return [
    { x, y },
    { x: x + w, y },
    { x: x + w, y: y + h },
    { x, y: y + h },
  ];
}

test('with no page in view, the instruction is where to start', () => {
  const result = guide(null, frame);
  assert.equal(result.kind, 'no-page');
  assert.equal(result.ready, false);
  assert.match(result.message, /cannot see the page yet.*all four corners/i);
});

test('a well framed page reads as ready', () => {
  const result = guide(page(0.75), frame);
  assert.equal(result.kind, 'hold-still');
  assert.equal(result.ready, true);
});

test('corners off the edge are counted and the fix is to move back', () => {
  // Page larger than the frame: two corners fall outside.
  const tooBig: Quad = [
    { x: -100, y: 50 },
    { x: 900, y: 50 },
    { x: 900, y: 700 },
    { x: -100, y: 700 },
  ];
  const result = guide(tooBig, frame);

  assert.equal(result.kind, 'move-back');
  assert.match(result.message, /I can see 2 of the four corners/);
});

test('a page filling too much of the frame asks for a small step back', () => {
  const result = guide(page(0.99), frame);
  assert.equal(result.kind, 'move-back');
  assert.match(result.message, /back a little/i);
});

test('a distant page asks for a bigger move than a nearly-right one', () => {
  const veryFar = guide(page(0.18), frame);
  const slightlyFar = guide(page(0.48), frame);

  assert.equal(veryFar.kind, 'move-closer');
  assert.match(veryFar.message, /much closer/i);

  assert.equal(slightlyFar.kind, 'move-closer');
  assert.match(slightlyFar.message, /a little closer/i);
});

test('the phone is sent toward the page, not away from it', () => {
  // Page sitting to the right of centre: the phone must move right.
  const right = guide(page(0.55, 220, 0), frame);
  assert.equal(right.kind, 'move-direction');
  assert.match(right.message, /move the phone right/i);

  const left = guide(page(0.55, -220, 0), frame);
  assert.match(left.message, /move the phone left/i);

  const down = guide(page(0.55, 0, 140), frame);
  assert.match(down.message, /move the phone down/i);

  const up = guide(page(0.55, 0, -140), frame);
  assert.match(up.message, /move the phone up/i);
});

test('only one correction is given at a time', () => {
  // Off centre in both axes, horizontally worse; the worse axis wins and the
  // other is not mentioned.
  const result = guide(page(0.55, 150, 90), frame);
  assert.equal(result.kind, 'move-direction');
  assert.match(result.message, /right/i);
  assert.doesNotMatch(result.message, /down|up/i);
});

test('a tilted camera is told to flatten, and which edge is further away', () => {
  // Top edge shorter than the bottom: the top of the page is further off.
  // Sized to fill enough of the frame that the size checks pass first --
  // tilt is only worth correcting once the page is close enough to judge.
  const tilted: Quad = [
    { x: 310, y: 140 },
    { x: 690, y: 140 },
    { x: 890, y: 620 },
    { x: 110, y: 620 },
  ];
  const result = guide(tilted, frame);

  assert.equal(result.kind, 'flatten');
  assert.match(result.message, /flatter/i);
  assert.match(result.message, /top of the page is further away/i);
});

test('a rotated page is told which way to turn', () => {
  const rotate = (degrees: number): Quad => {
    const angle = (degrees * Math.PI) / 180;
    const centre = { x: 500, y: 375 };
    const corners: [number, number][] = [
      [-310, -217],
      [310, -217],
      [310, 217],
      [-310, 217],
    ];
    return corners.map(([x, y]) => ({
      x: centre.x + x * Math.cos(angle) - y * Math.sin(angle),
      y: centre.y + x * Math.sin(angle) + y * Math.cos(angle),
    })) as Quad;
  };

  const result = guide(rotate(14), frame);
  assert.equal(result.kind, 'rotate');
  assert.match(result.message, /turn the phone/i);

  // Direction matters: getting this backwards makes the framing worse with
  // every correction. Image y runs downward, so a positive angle leans the page
  // clockwise on screen, and the phone turns the same way to level it.
  assert.match(result.message, /clockwise/);
  assert.doesNotMatch(result.message, /anticlockwise/);

  assert.match(guide(rotate(-14), frame).message, /anticlockwise/);
});

test('framing is not called ready until it has held for several frames', () => {
  const good = page(0.75);

  // One good frame is a hand passing through the right position.
  assert.equal(isSteady([good], frame), false);
  assert.equal(isSteady([good, good, good], frame), false);
  assert.equal(isSteady([good, good, good, good], frame), true);
});

test('a wobble prevents capture even when every frame is well framed', () => {
  const drift = (dx: number) => page(0.75, dx, 0);
  const wobbling = [drift(0), drift(40), drift(0), drift(40)];

  assert.equal(isSteady(wobbling, frame), false);
});

test('a lost page in the run prevents capture', () => {
  const good = page(0.75);
  assert.equal(isSteady([good, good, null, good], frame), false);
});

test('the framing score rises as the page approaches ideal', () => {
  const ideal = framingScore(page(0.74), frame);
  const small = framingScore(page(0.3), frame);
  const offCentre = framingScore(page(0.74, 300, 0), frame);

  assert.ok(ideal > small, `${ideal} should beat ${small}`);
  assert.ok(ideal > offCentre, `${ideal} should beat ${offCentre}`);
  assert.equal(framingScore(null, frame), 0);
  assert.ok(ideal <= 1);
});

test('a page running off the edge of the view is told to move back, not closer', () => {
  // Regression (live camera test, 2026-12-21): the detector only sees pixels
  // inside the frame, so a page cut off on the right comes back with its right
  // corners ON the border, not beyond it. That used to count as fully in view
  // and the user was told "move a little closer", pushing more of it out.
  const clipped: Quad = [
    { x: frame.width * 0.62, y: frame.height * 0.08 },
    { x: frame.width - 1, y: frame.height * 0.08 },
    { x: frame.width - 1, y: frame.height * 0.92 },
    { x: frame.width * 0.62, y: frame.height * 0.92 },
  ];
  const result = guide(clipped, frame);
  assert.equal(result.kind, 'move-back');
  assert.match(result.message, /I can see 2 of the four corners/);
});
