/**
 * Talking someone into framing a page they cannot see.
 *
 * This is the part of Revo that most decides whether photographing a page is
 * possible at all without sight. A few things learned from how the good talking
 * camera apps behave, encoded here:
 *
 *   - Say ONE thing at a time. A list of corrections is impossible to act on
 *     while holding a phone steady over a book.
 *   - Fix the biggest problem first, in a fixed order, so the instructions stay
 *     predictable rather than jumping between axes.
 *   - Say how much, not just which way. "Move back a little" and "move back"
 *     are different actions.
 *   - Never say "ready" without then capturing. The user cannot see that it
 *     worked, so the shutter has to fire on its own once the framing holds --
 *     reaching for a button moves the camera.
 *
 * Pure, so all of it can be tested against hand-built quadrilaterals. The
 * words come from the message dictionary so the same geometry is spoken in
 * whichever language the interface is using.
 */

import { en } from '../i18n/messages/en.ts';
import type { Messages } from '../i18n/messages/index.ts';
import {
  area,
  BL,
  BR,
  centroid,
  cornersOutside,
  perspectiveSkew,
  rotationDegrees,
  skewDirection,
  TL,
  TR,
  type FrameSize,
  type Quad,
} from './geometry.ts';

export type GuidanceKind =
  | 'no-page'
  | 'move-back'
  | 'move-closer'
  | 'move-direction'
  | 'flatten'
  | 'rotate'
  | 'hold-still';

export interface Guidance {
  kind: GuidanceKind;
  /** Spoken verbatim. */
  message: string;
  /** True only when the framing is good enough to photograph. */
  ready: boolean;
}

/** A page should fill a good share of the frame, but not touch the edges. */
const MIN_AREA_FRACTION = 0.28;
const IDEAL_AREA_FRACTION = 0.55;
const MAX_AREA_FRACTION = 0.9;

/** Off-centre by more than this fraction of the frame is worth correcting. */
const CENTRE_TOLERANCE = 0.09;

/** Opposite sides differing by more than this means the camera is tilted. */
const SKEW_TOLERANCE = 1.18;

/** Rotation worth mentioning, in degrees. */
const ROTATION_TOLERANCE = 7;

export function guide(quad: Quad | null, frame: FrameSize, m: Messages = en): Guidance {
  const words = m.capture;

  if (!quad) {
    return { kind: 'no-page', message: words.noPage, ready: false };
  }

  const frameArea = frame.width * frame.height;
  const fraction = area(quad) / frameArea;
  const outside = cornersOutside(quad, frame);

  // 1. Corners off the edge. Nothing else matters until the whole page is in
  //    view, and backing off is the one move that always helps.
  if (outside > 0) {
    const seen = 4 - outside;
    return {
      kind: 'move-back',
      message: seen === 0 ? words.fillsView : words.cornersSeen(seen),
      ready: false,
    };
  }

  // 2. Too close, even with every corner in view.
  if (fraction > MAX_AREA_FRACTION) {
    return { kind: 'move-back', message: words.backALittle, ready: false };
  }

  // 3. Too far. Scaled, because "move closer" from very far away is a different
  //    action from a final nudge.
  if (fraction < MIN_AREA_FRACTION) {
    const much = fraction < MIN_AREA_FRACTION / 2.5;
    return {
      kind: 'move-closer',
      message: much ? words.muchCloser : words.closerALittle,
      ready: false,
    };
  }

  // 4. Off centre.
  const middle = centroid(quad);
  const offsetX = (middle.x - frame.width / 2) / frame.width;
  const offsetY = (middle.y - frame.height / 2) / frame.height;

  if (Math.abs(offsetX) > CENTRE_TOLERANCE || Math.abs(offsetY) > CENTRE_TOLERANCE) {
    // Whichever axis is worse; correcting one at a time keeps it followable.
    const horizontal = Math.abs(offsetX) >= Math.abs(offsetY);
    const offset = horizontal ? offsetX : offsetY;
    // The page sitting right of centre means the phone must move right to
    // centre on it.
    const direction = horizontal
      ? offset > 0 ? 'right' : 'left'
      : offset > 0 ? 'down' : 'up';

    return {
      kind: 'move-direction',
      message: words.moveDirection(direction, Math.abs(offset) < CENTRE_TOLERANCE * 2),
      ready: false,
    };
  }

  // 5. Tilted rather than flat above the page.
  const skew = perspectiveSkew(quad);
  if (skew > SKEW_TOLERANCE) {
    const side = skewDirection(quad);
    const where =
      side === 'top' || side === 'bottom' || side === 'left' || side === 'right'
        ? words.furtherAway(side)
        : '';

    return { kind: 'flatten', message: `${words.flatter}${where}`, ready: false };
  }

  // 6. Rotated in the plane.
  const rotation = rotationDegrees(quad);
  if (Math.abs(rotation) > ROTATION_TOLERANCE) {
    // Image coordinates run downward, so a positive angle means the right-hand
    // end of the page's top edge sits lower in the frame: the page looks rotated
    // clockwise. Turning the phone clockwise rotates the scene anticlockwise
    // within the frame, which is what levels it. The phone turns the same way
    // the page appears to lean, not the opposite way.
    return { kind: 'rotate', message: words.rotate(rotation > 0), ready: false };
  }

  return { kind: 'hold-still', message: words.holdStill, ready: true };
}

/**
 * Whether a run of readings is steady enough to photograph.
 *
 * A single good frame is not enough: a hand passing through the right position
 * produces one, and the photograph would be taken mid-movement. Requiring
 * several consecutive good frames whose corners barely move is what separates
 * "held there" from "passed through".
 */
export function isSteady(recent: (Quad | null)[], frame: FrameSize, minFrames = 4): boolean {
  if (recent.length < minFrames) return false;

  const window = recent.slice(-minFrames);
  if (window.some((quad) => quad === null || !guide(quad, frame).ready)) return false;

  const quads = window as Quad[];
  const tolerance = Math.min(frame.width, frame.height) * 0.03;

  for (let corner = 0; corner < 4; corner++) {
    const xs = quads.map((q) => q[corner].x);
    const ys = quads.map((q) => q[corner].y);
    if (Math.max(...xs) - Math.min(...xs) > tolerance) return false;
    if (Math.max(...ys) - Math.min(...ys) > tolerance) return false;
  }

  return true;
}

/**
 * How close the framing is to ideal, 0 to 1. Not spoken -- used to drive a
 * rising tone alongside the words, which tracks faster than speech can and
 * gives a fine adjustment something to home in on.
 */
export function framingScore(quad: Quad | null, frame: FrameSize): number {
  if (!quad) return 0;
  if (cornersOutside(quad, frame) > 0) return 0.1;

  const fraction = area(quad) / (frame.width * frame.height);
  const sizeScore = 1 - Math.min(1, Math.abs(fraction - IDEAL_AREA_FRACTION) / IDEAL_AREA_FRACTION);

  const middle = centroid(quad);
  const offset = Math.hypot(
    (middle.x - frame.width / 2) / frame.width,
    (middle.y - frame.height / 2) / frame.height,
  );
  const centreScore = 1 - Math.min(1, offset / 0.4);

  const skewScore = 1 - Math.min(1, (perspectiveSkew(quad) - 1) / 0.6);

  return Math.max(0, Math.min(1, sizeScore * 0.4 + centreScore * 0.3 + skewScore * 0.3));
}

/** Corner order re-exported so callers need only import this module. */
export { TL, TR, BR, BL };
