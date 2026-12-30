/**
 * Getting phone photographs into a format the recognition service accepts.
 *
 * iPhones store photos as HEIC by default. Safari usually converts to JPEG when
 * a photo is chosen through a file input, but not always -- it depends on the
 * device's settings -- and a user who is told "this file type is not supported"
 * has no way to know that their phone could have sent a different format. So we
 * decode it ourselves rather than push the problem back to them.
 *
 * Photos taken through Revo's own camera never reach here: that path produces
 * JPEG directly.
 */

import { ExtractionError } from '../types.ts';

/**
 * HEIC and HEIF files are ISO base media containers: bytes 4-8 are `ftyp`,
 * followed by a brand naming the format. Checked against the brands Apple and
 * Android actually write.
 */
export function isHeic(bytes: Uint8Array): boolean {
  if (bytes.length < 12) return false;
  const ftyp = String.fromCharCode(bytes[4], bytes[5], bytes[6], bytes[7]);
  if (ftyp !== 'ftyp') return false;

  const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
  return ['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'hevm', 'hevs', 'mif1', 'msf1']
    .includes(brand);
}

/**
 * Decode HEIC to PNG. Returns the input untouched when it is not HEIC, so
 * callers can pass anything through on the way to recognition.
 */
export async function toRecognisableImage(bytes: Uint8Array): Promise<Uint8Array> {
  if (!isHeic(bytes)) return bytes;

  try {
    const { default: decode } = await import('heic-decode');
    const { width, height, data } = await decode({ buffer: Buffer.from(bytes) });

    const { createCanvas, ImageData } = await import('@napi-rs/canvas');
    const canvas = createCanvas(width, height);
    const context = canvas.getContext('2d');
    context.putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0);

    return new Uint8Array(canvas.toBuffer('image/png'));
  } catch (cause) {
    throw new ExtractionError(
      'This photograph is in a format that could not be opened. Sending it as a JPEG usually works.',
      'unsupported-type',
      { cause, key: 'image-unopenable' },
    );
  }
}
