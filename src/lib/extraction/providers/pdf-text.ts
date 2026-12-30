/**
 * Extraction from a PDF's own text layer.
 *
 * Tried before OCR for every PDF, and not only because it is faster and free.
 * A born-digital PDF already contains exact characters; running it through OCR
 * would replace certainty with a guess. It also keeps the document on our own
 * server rather than sending it to a third party, which build spec section 6
 * asks us to minimise.
 */

import { getDocumentProxy } from 'unpdf';

import type { ExtractedDocument, ProviderDisclosure } from '../../documents/types.ts';
import { buildBlocks, type PageLayout } from '../blocks.ts';
import type { PositionedItem } from '../layout.ts';
import { ExtractionError, sniffType, type SourceDocument, type TextExtractor } from '../types.ts';

/**
 * Below this many characters per page on average, a PDF is treated as scanned:
 * a page of prose holds well over a thousand, so anything this sparse is a
 * scan carrying only stray labels, and belongs with OCR.
 */
export const SCANNED_PAGE_CHAR_THRESHOLD = 80;

export class PdfTextExtractor implements TextExtractor {
  readonly id = 'pdf-text-layer';

  readonly disclosure: ProviderDisclosure = {
    id: 'pdf-text-layer',
    displayName: 'Text read directly from the PDF',
    receivesDocumentContent: true,
    processingLocation: 'our-server',
  };

  canHandle(source: SourceDocument): boolean {
    return sniffType(source.bytes) === 'pdf';
  }

  async extract(source: SourceDocument): Promise<ExtractedDocument> {
    const pages = await this.readPages(source);
    const { blocks, warnings } = buildBlocks(pages);

    return {
      blocks,
      pageCount: pages.length,
      provenance: [this.disclosure],
      warnings,
    };
  }

  private async readPages(source: SourceDocument): Promise<PageLayout[]> {
    let pdf;
    try {
      // A copy, because pdf.js takes ownership of the buffer it is handed.
      pdf = await getDocumentProxy(new Uint8Array(source.bytes));
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      if (/password|encrypt/i.test(message)) {
        throw new ExtractionError(
          'This PDF is password protected, so its text cannot be read. An unprotected copy would work.',
          'encrypted',
          { key: 'encrypted' },
        );
      }
      throw new ExtractionError(
        'This file could not be opened as a PDF. It may be damaged or incomplete.',
        'corrupt',
        { key: 'corrupt' },
      );
    }

    const pages: PageLayout[] = [];

    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const viewport = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();

      const items: PositionedItem[] = [];
      for (const raw of content.items) {
        if (!('str' in raw) || typeof raw.str !== 'string') continue;
        if (raw.str.length === 0) continue;

        const [, skewY, , scaleY, x, baselineY] = raw.transform as number[];
        // Font size, recovered from the text matrix rather than trusted from
        // `height`, which several producers leave at zero.
        const height = Math.hypot(skewY, scaleY) || raw.height || 10;

        items.push({
          text: raw.str,
          x,
          // PDF space has its origin at the bottom left and y increasing
          // upward; layout analysis works top-down.
          y: viewport.height - baselineY - height,
          width: raw.width || raw.str.length * height * 0.5,
          height,
          fontName: raw.fontName,
        });
      }

      pages.push({ page: pageNumber, width: viewport.width, height: viewport.height, items });
    }

    return pages;
  }
}

/**
 * Whether a text-layer result is too sparse to be the real content, meaning the
 * PDF is a scan and the pages need OCR.
 */
export function looksScanned(result: ExtractedDocument): boolean {
  if (result.pageCount === 0) return false;
  const characters = result.blocks.reduce((total, block) => total + block.text.length, 0);
  return characters / result.pageCount < SCANNED_PAGE_CHAR_THRESHOLD;
}
