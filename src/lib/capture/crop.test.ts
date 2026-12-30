import { test } from 'node:test';
import assert from 'node:assert/strict';

import { en } from '../i18n/messages/en.ts';
import { ko } from '../i18n/messages/ko.ts';
import type { FrameSize, Quad } from './geometry.ts';
import { adviseCorner, asksForCrop, cornersOnPage, describeCorner, isUsableQuad, moveCorner, parseCropCommand, placeCorner } from './crop.ts';

const frame: FrameSize = { width: 1000, height: 800 };
const page: Quad = [
  { x: 200, y: 100 },
  { x: 800, y: 120 },
  { x: 790, y: 700 },
  { x: 210, y: 690 },
];

test('the corners the camera found are a usable page; a folded one is not', () => {
  assert.equal(isUsableQuad(page), true);
  const folded: Quad = [page[1], page[0], page[2], page[3]];
  assert.equal(isUsableQuad(folded), false);
});

test('an arrow-key move moves one corner and leaves the rest', () => {
  const result = moveCorner(page, 0, -10, 0, frame);
  assert.ok(result.ok);
  assert.deepEqual(result.quad[0], { x: 190, y: 100 });
  assert.deepEqual(result.quad.slice(1), page.slice(1));
  assert.equal(result.clamped, false);
});

test('a corner stops at the edge of the photograph, and says so', () => {
  const result = moveCorner(page, 0, -5000, 0, frame);
  assert.ok(result.ok);
  assert.equal(result.quad[0].x, 0);
  assert.equal(result.clamped, true);
});

test('a corner dragged across the page is refused, and nothing moves', () => {
  const result = placeCorner(page, 0, { x: 900, y: 750 }, frame);
  assert.equal(result.ok, false);
  assert.deepEqual(result.quad, page);
});

test('the voice guide points a moved corner back toward the page corner', () => {
  // Top-left moved right and down, inside the page: it must go left and up.
  const advice = adviseCorner({ x: 300, y: 200 }, page[0], frame);
  assert.deepEqual(advice, { kind: 'move', horizontal: 'left', vertical: 'up' });

  // Only off horizontally: only a horizontal direction is given.
  assert.deepEqual(adviseCorner({ x: 120, y: 102 }, page[0], frame), {
    kind: 'move',
    horizontal: 'right',
    vertical: null,
  });

  // Within 2% of the diagonal counts as on the corner.
  assert.deepEqual(adviseCorner({ x: 210, y: 105 }, page[0], frame), { kind: 'on-corner' });
});

test('each corner is described by name, position and direction, in English and Korean', () => {
  const moved = moveCorner(page, 2, 100, 0, frame);
  assert.ok(moved.ok);
  assert.equal(
    describeCorner(moved.quad, 2, page, frame, en),
    'Bottom-right corner. Move it left to reach the page corner. 89% from the left, 88% from the top.',
  );
  assert.equal(
    describeCorner(page, 0, page, frame, en),
    'Top-left corner. On the page corner. 20% from the left, 13% from the top.',
  );
  assert.match(describeCorner(moved.quad, 2, page, frame, ko), /^오른쪽 아래 모서리\. 페이지 모서리까지 왼쪽으로 옮기세요\./);
  assert.equal(cornersOnPage(moved.quad, page, frame), 3);
});

test('spoken crop commands: corner, direction, size, and the three buttons', () => {
  const p = (t: string) => parseCropCommand(t, 'en');
  assert.deepEqual(p('top left'), { type: 'select', corner: 0 });
  assert.deepEqual(p('Bottom right, up a bit.'), { type: 'move', corner: 2, dx: 0, dy: -1, size: 'small' });
  assert.deepEqual(p('left'), { type: 'move', corner: null, dx: -1, dy: 0, size: 'normal' });
  assert.deepEqual(p('move it right a lot'), { type: 'move', corner: null, dx: 1, dy: 0, size: 'big' });
  assert.deepEqual(p('up and left'), { type: 'move', corner: null, dx: -1, dy: -1, size: 'normal' });
  // The corner's own name is not a move: "lower left" is a corner, not "down, left".
  assert.deepEqual(p('lower left'), { type: 'select', corner: 3 });
  assert.deepEqual(p('top right down'), { type: 'move', corner: 1, dx: 0, dy: 1, size: 'normal' });
  assert.deepEqual(p('snap it to the corner'), { type: 'snap', corner: null });
  assert.deepEqual(p('where is the bottom left'), { type: 'where', corner: 3 });
  assert.deepEqual(p('use these corners'), { type: 'apply' });
  assert.deepEqual(p('done'), { type: 'apply' });
  assert.deepEqual(p('put them back'), { type: 'reset' });
  assert.deepEqual(p('keep the photograph'), { type: 'cancel' });
  assert.equal(p('banana'), null);
});

test('spoken crop commands in Korean', () => {
  const p = (t: string) => parseCropCommand(t, 'ko');
  assert.deepEqual(p('왼쪽 위'), { type: 'select', corner: 0 });
  assert.deepEqual(p('오른쪽 아래 위로 조금'), { type: 'move', corner: 2, dx: 0, dy: -1, size: 'small' });
  assert.deepEqual(p('왼쪽으로 많이'), { type: 'move', corner: null, dx: -1, dy: 0, size: 'big' });
  assert.deepEqual(p('모서리에 맞춰'), { type: 'snap', corner: null });
  assert.deepEqual(p('사용'), { type: 'apply' });
  assert.deepEqual(p('취소'), { type: 'cancel' });
});

test('between pages, asking for the corners is recognised', () => {
  assert.equal(asksForCrop('adjust the corners', 'en'), true);
  assert.equal(asksForCrop('next page', 'en'), false);
  assert.equal(asksForCrop('모서리 조정', 'ko'), true);
});
