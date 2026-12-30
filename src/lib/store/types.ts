/**
 * Document storage, behind an interface.
 *
 * Two implementations are intended: a local file store for development and
 * manual screen reader testing (no credentials, no network), and a
 * database-backed store for deployment. Application code talks to this
 * interface only, so which database sits behind it is not a decision any page
 * or component depends on.
 *
 * A deliberate omission: the uploaded file itself is never retained. Revo keeps
 * the extracted text and nothing else, so there is no copy of a user's personal
 * reading material sitting in storage. Build spec section 6 asks for the
 * minimum necessary, and the minimum here turns out to be quite small.
 */

import type { Block, ExtractionWarning, ProviderDisclosure } from '../documents/types.ts';

/**
 * Where a document lives in the library.
 *
 * Split by purpose rather than by how the document arrived. Whether something
 * was photographed or uploaded is a filter, not an address: making it a place
 * would mean remembering which of two lists a thing went into, which is a real
 * cost when you are navigating by ear.
 */
export type DocumentArea = 'reading' | 'papers';

export type DocumentSource = 'upload' | 'photo' | 'catalogue';

export interface Bookmark {
  id: string;
  /** Chosen by the user, so it has to survive being read back aloud. */
  name: string;
  blockIndex: number;
  createdAt: string;
}

export interface DocumentSummary {
  id: string;
  title: string;
  area: DocumentArea;
  /** User-named and flat; null means loose in the area. */
  folder: string | null;
  source: DocumentSource;
  /** False for a paper kept as a file but never sent for text recognition. */
  readable: boolean;
  /** True when the original file is kept, which is only ever true for papers. */
  hasFile: boolean;
  createdAt: string;
  pageCount: number;
  blockCount: number;
  /**
   * Passages a listener will actually hear, excluding running heads and page
   * numbers. Every count shown to a user is this one: telling someone a
   * document has 22 passages and then announcing "passage 1 of 16" invites them
   * to conclude something is broken.
   */
  spokenCount: number;
  /**
   * The language most of the text is in, as a BCP 47 tag, or null when there
   * is no text. Put on the title wherever it is shown, so a Korean interface
   * does not have an English title read in a Korean voice.
   */
  language: string | null;
  /** Where the reader left off, so the library can offer to resume. */
  positionBlockIndex: number;
  /** That position counted in spoken passages, 1-based; 0 when not started. */
  spokenPosition: number;
}

export interface StoredDocument extends DocumentSummary {
  blocks: Block[];
  warnings: ExtractionWarning[];
  /** Which providers saw this document's contents, kept so it can be shown. */
  provenance: ProviderDisclosure[];
  bookmarks: Bookmark[];
}

export interface NewDocument {
  title: string;
  area?: DocumentArea;
  folder?: string | null;
  source?: DocumentSource;
  /** Set when this is a catalogue book, so its text is not copied per reader. */
  catalogueBookId?: number;
  pageCount: number;
  blocks: Block[];
  warnings: ExtractionWarning[];
  provenance: ProviderDisclosure[];
}

/** The file kept for a paper. Reading material never has one. */
export interface PaperFile {
  filename: string;
  mimeType: string;
  byteSize: number;
  content: Uint8Array;
}

export interface DocumentStore {
  list(area?: DocumentArea, folder?: string | null): Promise<DocumentSummary[]>;
  /** Folder names in use in an area, so the library can offer them. */
  listFolders(area: DocumentArea): Promise<string[]>;
  /** This reader's copy of a catalogue book, if they already have it. */
  findByCatalogueBook(gutenbergId: number): Promise<DocumentSummary | null>;
  moveToFolder(id: string, folder: string | null): Promise<void>;
  /** Keeps the original file. Only meaningful for a paper. */
  savePaperFile(id: string, file: PaperFile): Promise<void>;
  readPaperFile(id: string): Promise<PaperFile | null>;
  get(id: string): Promise<StoredDocument | null>;
  create(input: NewDocument): Promise<StoredDocument>;
  /** Real deletion, from storage as well as any index. */
  remove(id: string): Promise<void>;
  setPosition(id: string, blockIndex: number): Promise<void>;
  addBookmark(id: string, name: string, blockIndex: number): Promise<Bookmark>;
  removeBookmark(id: string, bookmarkId: string): Promise<void>;
}
