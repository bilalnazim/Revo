/**
 * OCR via Google Cloud Vision.
 *
 * Chosen against the criteria in build spec section 5, in their stated order:
 *
 *   - Quality: strong Korean and English recognition, and -- decisive here --
 *     it returns a bounding box per word. That lets OCR output flow through the
 *     same layout analysis as a native PDF text layer, so column detection and
 *     reading order behave identically whichever path a document took, and are
 *     covered by one set of tests. Providers that return pre-assembled
 *     paragraphs would mean a second reading-order implementation to keep
 *     correct.
 *   - Cost: first 1,000 pages each month are free, then roughly $1.50 per
 *     1,000. At pilot volume this is nearly nothing.
 *   - Latency: a synchronous call, typically a second or two per page.
 *
 * This provider sends document images to Google. That is a third party
 * receiving personal reading material, so it is declared in `disclosure` and
 * shown to the user, and it runs only when a document cannot be read any other
 * way -- see extraction/index.ts.
 */

import type { ExtractedDocument, ProviderDisclosure } from '../../documents/types.ts';
import { buildBlocks, type PageLayout } from '../blocks.ts';
import type { PositionedItem } from '../layout.ts';
import { ExtractionError, sniffType, type SourceDocument, type TextExtractor } from '../types.ts';

const ENDPOINT = 'https://vision.googleapis.com/v1/images:annotate';

interface Vertex {
  x?: number;
  y?: number;
}

interface VisionSymbol {
  text?: string;
  /** What Vision saw after this character: a space, a line end, a hyphen. */
  property?: { detectedBreak?: { type?: string } };
}

/** Breaks that mean a space follows the word on the same line. */
const SPACE_BREAKS = new Set(['SPACE', 'SURE_SPACE']);

interface VisionWord {
  symbols?: VisionSymbol[];
  boundingBox?: { vertices?: Vertex[] };
}

interface VisionResponse {
  responses?: {
    error?: { message?: string };
    fullTextAnnotation?: {
      pages?: {
        width?: number;
        height?: number;
        blocks?: { paragraphs?: { words?: VisionWord[] }[] }[];
      }[];
    };
  }[];
}

export class GoogleVisionOcrExtractor implements TextExtractor {
  readonly id = 'google-vision-ocr';

  readonly disclosure: ProviderDisclosure = {
    id: 'google-vision-ocr',
    displayName: 'Google Cloud Vision text recognition',
    receivesDocumentContent: true,
    processingLocation: 'third-party',
    operator: 'Google',
  };

  private readonly apiKey: string;

  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  canHandle(source: SourceDocument): boolean {
    const kind = sniffType(source.bytes);
    return kind === 'png' || kind === 'jpeg';
  }

  async extract(source: SourceDocument): Promise<ExtractedDocument> {
    const page = await this.recognisePage(source.bytes, 1);
    const { blocks, warnings } = buildBlocks([page]);

    return { blocks, pageCount: 1, provenance: [this.disclosure], warnings };
  }

  /**
   * Recognise one image as one page. Public because a scanned PDF is exactly
   * this, repeated: its pages are rendered to images and each is recognised
   * here, so both routes produce the same PageLayout and go through the same
   * layout analysis.
   */
  async recognisePage(bytes: Uint8Array, pageNumber: number): Promise<PageLayout> {
    let payload: VisionResponse;

    try {
      const response = await fetch(`${ENDPOINT}?key=${encodeURIComponent(this.apiKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requests: [
            {
              image: { content: toBase64(bytes) },
              features: [{ type: 'DOCUMENT_TEXT_DETECTION' }],
              // Both languages are hinted so a mixed-script page is not forced
              // into one alphabet.
              imageContext: { languageHints: ['en', 'ko'] },
            },
          ],
        }),
      });

      if (!response.ok) {
        throw new Error(`Vision API returned ${response.status}`);
      }
      payload = (await response.json()) as VisionResponse;
    } catch (cause) {
      throw new ExtractionError(
        'The text recognition service could not be reached, so this page could not be read. Please try again.',
        'provider-failed',
        { cause, key: 'provider-unreachable' },
      );
    }

    const result = payload.responses?.[0];
    if (result?.error?.message) {
      throw new ExtractionError(
        'The text recognition service could not process this page.',
        'provider-failed',
        { key: 'provider-refused' },
      );
    }

    const visionPage = result?.fullTextAnnotation?.pages?.[0];
    if (!visionPage) {
      throw new ExtractionError(
        'No text could be found in this image. A sharper or better lit photograph may work.',
        'no-text-found',
        { key: 'no-text-found' },
      );
    }

    const words: VisionWord[] = [];
    for (const block of visionPage.blocks ?? []) {
      for (const paragraph of block.paragraphs ?? []) {
        words.push(...(paragraph.words ?? []));
      }
    }

    // Straighten the page before layout. A phone photo is rarely square to
    // the page: at only a degree or two, the right end of a long line sits
    // higher than its left end, line grouping split it in two, and the right
    // half was read first ("Friday the twentieth of December. The school will
    // be closed on"). Vision reports each word's rotated corners, so the tilt
    // can be measured and undone before any line is formed.
    const tilt = pageTilt(words);
    const centre = { x: (visionPage.width ?? 1000) / 2, y: (visionPage.height ?? 1000) / 2 };
    const items: PositionedItem[] = [];
    for (const word of words) {
      const item = toPositionedItem(word, tilt, centre);
      if (item) items.push(item);
    }

    return {
      page: pageNumber,
      width: visionPage.width ?? 1000,
      height: visionPage.height ?? 1000,
      items,
    };
  }
}

/**
 * A recognised word becomes one positioned item, which is exactly what layout
 * analysis consumes. Vision reports pixel coordinates with the origin at the
 * top left, matching the convention used throughout layout.ts.
 */
/** Tilts below this are noise in the corner positions, not a crooked page. */
const MIN_TILT = (0.3 * Math.PI) / 180;
/** Above this the reading is not trustworthy as a page tilt (rotated text, a diagram). */
const MAX_TILT = (20 * Math.PI) / 180;

/**
 * The page's tilt, in radians: the median baseline angle of words long enough
 * to measure, taken from Vision's corners (0 → 1 runs along the top edge in
 * reading direction). The median ignores the odd word set at an angle.
 */
function pageTilt(words: VisionWord[]): number {
  const angles: number[] = [];
  for (const word of words) {
    const v = word.boundingBox?.vertices ?? [];
    if (v.length < 4 || (word.symbols?.length ?? 0) < 3) continue;
    const dx = (v[1].x ?? 0) - (v[0].x ?? 0);
    const dy = (v[1].y ?? 0) - (v[0].y ?? 0);
    if (dx < 20) continue;
    angles.push(Math.atan2(dy, dx));
  }
  if (angles.length < 3) return 0;
  angles.sort((a, b) => a - b);
  const median = angles[Math.floor(angles.length / 2)];
  return Math.abs(median) < MIN_TILT || Math.abs(median) > MAX_TILT ? 0 : median;
}

function toPositionedItem(
  word: VisionWord,
  tilt = 0,
  centre: { x: number; y: number } = { x: 0, y: 0 },
): PositionedItem | null {
  const symbols = word.symbols ?? [];
  const spelled = symbols.map((s) => s.text ?? '').join('');
  // Vision says where the spaces are; layout analysis would otherwise have to
  // guess from the gap between boxes. On a page photographed even slightly
  // crooked, each word's upright box grows taller and overlaps its neighbour,
  // the gap test fails, and "What Has Not Been" came out "WhatHas NotBeen".
  // A trailing space is never doubled: joinItems skips its own after one.
  const breakAfter = symbols.at(-1)?.property?.detectedBreak?.type;
  const text = spelled && breakAfter && SPACE_BREAKS.has(breakAfter) ? `${spelled} ` : spelled;
  const vertices = word.boundingBox?.vertices ?? [];
  if (text.length === 0 || vertices.length === 0) return null;

  // Rotate the corners by -tilt about the page centre, so each word's upright
  // box is taken on the straightened page.
  const cos = Math.cos(-tilt);
  const sin = Math.sin(-tilt);
  const straight = vertices.map((v) => {
    const x = (v.x ?? 0) - centre.x;
    const y = (v.y ?? 0) - centre.y;
    return { x: centre.x + x * cos - y * sin, y: centre.y + x * sin + y * cos };
  });
  const xs = straight.map((v) => v.x);
  const ys = straight.map((v) => v.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);

  return {
    text,
    x,
    y,
    width: Math.max(...xs) - x,
    height: Math.max(...ys) - y || 10,
  };
}

function toBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64');
}
