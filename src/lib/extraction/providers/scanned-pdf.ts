/**
 * Scanned PDFs: pages that are pictures rather than text.
 *
 * Each page is rendered to an image and recognised individually, producing the
 * same PageLayout a native text layer would. Everything after that -- column
 * detection, paragraphs, headings, running heads -- is the shared code path, so
 * a scanned two-column paper is handled by the same tested logic as a
 * born-digital one.
 */

import { renderPageAsImage } from 'unpdf';

import type { ExtractedDocument, ExtractionWarning, ProviderDisclosure }
  from '../../documents/types.ts';
import { buildBlocks, type PageLayout } from '../blocks.ts';
import { ExtractionError, type SourceDocument } from '../types.ts';
import type { GoogleVisionOcrExtractor } from './google-vision-ocr.ts';

/**
 * A PDF page is 72 dpi by default; recognition wants roughly 200. Higher than
 * this mostly buys larger uploads and slower calls rather than better text.
 */
const RENDER_SCALE = 2.8;

/**
 * Recognising a page costs money and several seconds, so a very long document
 * is truncated rather than left running. The user is told, in speech, exactly
 * how much was read -- a silently half-read book would be far worse.
 */
const DEFAULT_MAX_PAGES = 20;

export class ScannedPdfExtractor {
  readonly id = 'scanned-pdf';

  private readonly ocr: GoogleVisionOcrExtractor;
  private readonly maxPages: number;

  constructor(ocr: GoogleVisionOcrExtractor, maxPages = DEFAULT_MAX_PAGES) {
    this.ocr = ocr;
    this.maxPages = maxPages;
  }

  get disclosure(): ProviderDisclosure {
    return this.ocr.disclosure;
  }

  async extract(source: SourceDocument, totalPages: number): Promise<ExtractedDocument> {
    const warnings: ExtractionWarning[] = [];
    const limit = Math.min(totalPages, this.maxPages);

    if (totalPages > this.maxPages) {
      warnings.push({
        code: 'partial-page-failure',
        message: `This document has ${totalPages} pages and the first ${this.maxPages} were read. Splitting it into smaller files will let you read the rest.`,
        key: 'pages-truncated',
        params: { total: totalPages, limit: this.maxPages },
      });
    }

    const pages: PageLayout[] = [];

    for (let pageNumber = 1; pageNumber <= limit; pageNumber++) {
      let image: ArrayBuffer;
      try {
        // A fresh copy each time: pdf.js takes ownership of the buffer it is given.
        image = await renderPageAsImage(new Uint8Array(source.bytes), pageNumber, {
          canvasImport: () => import('@napi-rs/canvas'),
          scale: RENDER_SCALE,
        });
      } catch (cause) {
        throw new ExtractionError(
          `Page ${pageNumber} of this document could not be turned into an image, so it could not be read.`,
          'provider-failed',
          { cause, key: 'page-unrenderable', page: pageNumber },
        );
      }

      try {
        pages.push(await this.ocr.recognisePage(new Uint8Array(image), pageNumber));
      } catch (error) {
        // One unreadable page should not lose the rest of the document. Record
        // it as an empty page so buildBlocks reports it, and carry on.
        if (error instanceof ExtractionError && error.code === 'no-text-found') {
          pages.push({ page: pageNumber, width: 1000, height: 1000, items: [] });
          continue;
        }
        throw error;
      }
    }

    const built = buildBlocks(pages);

    if (built.blocks.length === 0) {
      throw new ExtractionError(
        'No text could be found in this document. If it is a photocopy or a photograph, a clearer scan may work.',
        'no-text-found',
        { key: 'no-text-in-document' },
      );
    }

    return {
      blocks: built.blocks,
      pageCount: totalPages,
      provenance: [this.disclosure],
      warnings: [...warnings, ...built.warnings],
    };
  }
}
