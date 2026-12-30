'use client';

import { useSyncExternalStore } from 'react';

const COARSE = '(pointer: coarse)';

function subscribe(onChange: () => void): () => void {
  const query = window.matchMedia(COARSE);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

function isHandheld(): boolean {
  return window.matchMedia(COARSE).matches || navigator.maxTouchPoints > 0;
}

/**
 * Whether this is a handheld device — a phone or tablet — where photographing a
 * page with the camera makes sense. True when the primary pointer is coarse (a
 * finger rather than a mouse) or the device reports touch points; false on a
 * pointer-precise desktop.
 *
 * `null` on the server and during hydration (the server snapshot), so the two
 * renders agree and the camera is never started before the device type is
 * known.
 */
export function useIsHandheld(): boolean | null {
  return useSyncExternalStore<boolean | null>(subscribe, isHandheld, () => null);
}
