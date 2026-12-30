/**
 * Core document model for Revo.
 *
 * A processed document is an ordered list of Blocks. Reading order is the
 * contract: blocks[i] is spoken before blocks[i+1], always. Everything
 * downstream -- playback, paragraph navigation, bookmarks, resume position --
 * addresses content by block index, so an index must stay stable for the
 * lifetime of a document version.
 *
 * This is also the seam described in build spec section 4. A translation step
 * is a Block[] -> Block[] transform that preserves `index` and replaces
 * `text` / `lang`. No consumer of this model needs to change to support it.
 */

export type BlockRole =
  | 'title'
  | 'heading'
  | 'paragraph'
  | 'listItem'
  | 'caption'
  | 'footnote'
  | 'pageHeader'
  | 'pageFooter';

export interface Block {
  /** Position in reading order, 0-based. Stable identifier for bookmarks. */
  index: number;
  role: BlockRole;
  /** Heading depth 1-6. Only meaningful when role is 'title' or 'heading'. */
  level?: number;
  text: string;
  /** 1-based source page this block started on. */
  page: number;
  /** BCP-47 tag, used to pick a speech voice. Set by extraction or translation. */
  lang: string;
}

/**
 * Running heads and page numbers are kept (they are real content, and a user
 * may want to know a page changed) but are never spoken during continuous
 * playback -- hearing "Journal of Whatever, Vol 12" between every paragraph
 * makes a document unlistenable.
 */
export function isSpoken(block: Block): boolean {
  return block.role !== 'pageHeader' && block.role !== 'pageFooter';
}

export function speakableBlocks(blocks: Block[]): Block[] {
  return blocks.filter(isSpoken);
}

/** Blocks that act as navigation landmarks for "next section" / "previous section". */
export function headingBlocks(blocks: Block[]): Block[] {
  return blocks.filter((b) => b.role === 'title' || b.role === 'heading');
}

export type WarningCode =
  | 'no-text-layer'
  | 'low-confidence-ocr'
  | 'partial-page-failure'
  | 'reading-order-uncertain'
  | 'encrypted-pdf'
  | 'empty-result';

/** Which sentence to speak, in the user's language; see lib/i18n/messages. */
export type WarningMessageKey =
  | 'page-no-text'
  | 'no-text'
  | 'no-headings'
  | 'pages-truncated'
  | 'photo-page-no-text'
  | 'translation-unsupported'
  | 'translation-off'
  | 'translated';

export interface ExtractionWarning {
  code: WarningCode;
  /**
   * Written for a user to hear, in English. Kept for logs and as the fallback
   * when a stored warning predates `key`; the interface speaks from `key`.
   */
  message: string;
  page?: number;
  key?: WarningMessageKey;
  /** Numbers and language codes the localised sentence is built from. */
  params?: { page?: number; total?: number; limit?: number; from?: string; to?: string };
}

export interface ExtractedDocument {
  blocks: Block[];
  pageCount: number;
  /** Provider chain that produced this result, in the order applied. */
  provenance: ProviderDisclosure[];
  warnings: ExtractionWarning[];
}

/**
 * Build spec section 6 requires that we log which providers receive document
 * content and state it plainly in the interface. Making that a required field
 * on every provider keeps the disclosure structural rather than a promise in a
 * comment -- a new provider cannot be added without declaring what it does
 * with the user's document.
 */
export interface ProviderDisclosure {
  id: string;
  /** Shown to the user verbatim, so write it in plain language. */
  displayName: string;
  receivesDocumentContent: boolean;
  processingLocation: 'device' | 'our-server' | 'third-party';
  /** Required when processingLocation is 'third-party'. */
  operator?: string;
}
