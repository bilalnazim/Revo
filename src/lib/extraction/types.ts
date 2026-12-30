/**
 * Extraction providers, behind a swappable interface (build spec section 5).
 *
 * OCR is not a special case here: an OCR engine that reports word positions is
 * just another TextExtractor. Both it and the native PDF text layer feed the
 * same layout analysis, so reading order and column handling behave identically
 * whichever produced the words, and are covered by one set of tests.
 */

import type { ExtractedDocument, ProviderDisclosure } from '../documents/types.ts';

export interface SourceDocument {
  bytes: Uint8Array;
  /** As reported by the upload; never trusted for routing without a sniff. */
  mimeType: string;
  filename: string;
}

export interface TextExtractor {
  readonly id: string;
  readonly disclosure: ProviderDisclosure;
  canHandle(source: SourceDocument): boolean;
  extract(source: SourceDocument): Promise<ExtractedDocument>;
}

/**
 * Raised when a document cannot be processed. The message is spoken to the
 * user, so it is written for a listener: what happened, and what they can do.
 * Build spec section 2.1 -- silent failure is the worst outcome in this product.
 */
export type ExtractionErrorCode =
  | 'unsupported-type'
  | 'encrypted'
  | 'corrupt'
  | 'no-text-found'
  | 'ocr-unavailable'
  | 'provider-failed';

/**
 * Which sentence to speak, in the user's language. Each maps to an entry in
 * lib/i18n/messages; the English `message` on the error is for logs and for
 * callers that have no locale.
 */
export type ExtractionMessageKey =
  | 'unsupported-type'
  | 'encrypted'
  | 'corrupt'
  | 'no-text-found'
  | 'no-text-in-document'
  | 'no-text-in-pages'
  | 'no-pages'
  | 'ocr-unavailable-pdf'
  | 'ocr-unavailable-image'
  | 'ocr-unavailable-capture'
  | 'provider-unreachable'
  | 'provider-refused'
  | 'page-unrenderable'
  | 'image-unopenable';

export class ExtractionError extends Error {
  readonly code: ExtractionErrorCode;
  readonly key: ExtractionMessageKey;
  readonly params: { page?: number };

  constructor(
    message: string,
    code: ExtractionErrorCode,
    options?: { cause?: unknown; key?: ExtractionMessageKey; page?: number },
  ) {
    super(message, { cause: options?.cause });
    this.name = 'ExtractionError';
    this.code = code;
    this.key = options?.key ?? (code as ExtractionMessageKey);
    this.params = { page: options?.page };
  }
}

/** Magic-number sniffing, because a browser-supplied MIME type can be wrong. */
export function sniffType(bytes: Uint8Array): 'pdf' | 'png' | 'jpeg' | 'heic' | 'unknown' {
  if (bytes.length >= 5 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) {
    return 'pdf';
  }
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return 'png';
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'jpeg';
  }
  // HEIC/HEIF: an ISO base media container whose brand names the format.
  if (bytes.length >= 12 && String.fromCharCode(bytes[4], bytes[5], bytes[6], bytes[7]) === 'ftyp') {
    const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
    if (['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'hevm', 'hevs', 'mif1', 'msf1'].includes(brand)) {
      return 'heic';
    }
  }
  return 'unknown';
}
