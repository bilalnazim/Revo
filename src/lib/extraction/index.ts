/**
 * The extraction pipeline.
 *
 * Order of attempts is a privacy decision as much as a quality one: a PDF's own
 * text layer is tried first, so a born-digital document is read on our server
 * and never reaches a third party. Recognition runs only when there is
 * genuinely nothing else to read.
 *
 *   PDF with text  ->  text layer                      (our server)
 *   PDF of scans   ->  render each page -> recognition (third party)
 *   photograph     ->  decode if needed -> recognition (third party)
 *
 * Every route ends in the same layout analysis, so column detection, paragraphs
 * and headings behave identically whichever one a document took.
 *
 * Translation (build spec section 4) happens after this returns -- see
 * lib/translation. It is deliberately not folded in here: extraction is about
 * what the document says, and translation is a choice the user makes about it.
 */

import type { ExtractedDocument, ExtractionWarning } from '../documents/types.ts';
import { buildBlocks, type PageLayout } from './blocks.ts';
import { GoogleVisionOcrExtractor } from './providers/google-vision-ocr.ts';
import { isHeic, toRecognisableImage } from './providers/image-decode.ts';
import { looksScanned, PdfTextExtractor } from './providers/pdf-text.ts';
import { ScannedPdfExtractor } from './providers/scanned-pdf.ts';
import { ExtractionError, sniffType, type SourceDocument } from './types.ts';

/** Null when no recognition credential is configured; callers must say so aloud. */
export function getOcrExtractor(): GoogleVisionOcrExtractor | null {
  const apiKey = process.env.GOOGLE_VISION_API_KEY;
  return apiKey ? new GoogleVisionOcrExtractor(apiKey) : null;
}

export async function extractDocument(source: SourceDocument): Promise<ExtractedDocument> {
  const kind = sniffType(source.bytes);

  if (kind === 'pdf') {
    const fromTextLayer = await new PdfTextExtractor().extract(source);
    if (!looksScanned(fromTextLayer)) return fromTextLayer;

    // A scan: the pages are pictures, and any text present is incidental.
    const ocr = getOcrExtractor();
    if (!ocr) {
      throw new ExtractionError(
        'This PDF is made of scanned images rather than text, and reading text from images is not switched on. A PDF containing real text can be read now.',
        'ocr-unavailable',
        { key: 'ocr-unavailable-pdf' },
      );
    }

    return new ScannedPdfExtractor(ocr).extract(source, fromTextLayer.pageCount);
  }

  if (kind === 'png' || kind === 'jpeg' || kind === 'heic') {
    const ocr = getOcrExtractor();
    if (!ocr) {
      throw new ExtractionError(
        'Reading text from pictures is not switched on. A PDF containing text can be read now.',
        'ocr-unavailable',
        { key: 'ocr-unavailable-image' },
      );
    }

    const bytes = await toRecognisableImage(source.bytes);
    const result = await ocr.extract({ ...source, bytes });

    if (result.blocks.length === 0) {
      throw new ExtractionError(
        'No text could be found in this image. A sharper or better lit photograph may work.',
        'no-text-found',
        { key: 'no-text-found' },
      );
    }
    return result;
  }

  throw new ExtractionError(
    'Revo can read PDF files and photographs of pages. This file is neither.',
    'unsupported-type',
    { key: 'unsupported-type' },
  );
}

export { isHeic };

/**
 * Build a document from page images photographed in Revo's own camera.
 *
 * Each photograph is one page, already straightened by the capture step, so it
 * goes straight to recognition and then through the same layout analysis as
 * every other route.
 */
export async function extractFromPageImages(images: Uint8Array[]): Promise<ExtractedDocument> {
  const ocr = getOcrExtractor();
  if (!ocr) {
    throw new ExtractionError(
      'Reading text from photographs is not switched on, so these pages could not be read.',
      'ocr-unavailable',
      { key: 'ocr-unavailable-capture' },
    );
  }
  if (images.length === 0) {
    throw new ExtractionError('No pages were photographed.', 'no-text-found', { key: 'no-pages' });
  }

  const pages: PageLayout[] = [];
  const warnings: ExtractionWarning[] = [];

  for (let i = 0; i < images.length; i++) {
    const pageNumber = i + 1;
    try {
      pages.push(await ocr.recognisePage(await toRecognisableImage(images[i]), pageNumber));
    } catch (error) {
      // One unreadable page must not lose the rest of the session -- the user
      // photographed all of them and would have to start again.
      if (error instanceof ExtractionError && error.code === 'no-text-found') {
        pages.push({ page: pageNumber, width: 1000, height: 1000, items: [] });
        warnings.push({
          code: 'partial-page-failure',
          message: `No text was found on page ${pageNumber}. You may want to photograph it again.`,
          page: pageNumber,
          key: 'photo-page-no-text',
          params: { page: pageNumber },
        });
        continue;
      }
      throw error;
    }
  }

  const built = buildBlocks(pages);
  if (built.blocks.length === 0) {
    throw new ExtractionError(
      'No text could be found on any of the pages. Better light, or holding the phone steadier, usually helps.',
      'no-text-found',
      { key: 'no-text-in-pages' },
    );
  }

  return {
    blocks: built.blocks,
    pageCount: images.length,
    provenance: [ocr.disclosure],
    warnings: [...warnings, ...built.warnings],
  };
}

/**
 * A document's title, taken from its own first heading where extraction found
 * one, since that is what a listener will recognise. The filename is the
 * fallback, cleaned of its extension.
 */
export function deriveTitle(
  result: ExtractedDocument,
  filename: string,
  untitled = 'Untitled document',
): string {
  const title = result.blocks.find((b) => b.role === 'title');
  if (title && title.text.trim().length > 0) return title.text.trim().slice(0, 200);

  const cleaned = filename.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
  return cleaned.length > 0 ? cleaned.slice(0, 200) : untitled;
}
