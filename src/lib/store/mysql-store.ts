/**
 * Document storage in MySQL.
 *
 * READ THIS FILE CAREFULLY IN REVIEW.
 *
 * Build spec section 6 requires that documents belong to the uploading user
 * only, with no cross-user access of any kind. MySQL has no row level security,
 * so unlike a Postgres deployment that guarantee cannot be enforced by the
 * database. It is enforced here, by two rules that are cheap to check:
 *
 *   1. The store cannot be constructed without a user id. There is no
 *      unscoped way to reach a document.
 *   2. Every statement filters on owner_id -- including updates and deletes,
 *      where a missing filter is silent rather than loud. A `where id = ?`
 *      with no owner check is a bug even when the caller "already checked".
 *
 * If this ever moves to Postgres, move the guarantee into row level security
 * and leave these filters in place anyway.
 */

import { randomUUID } from 'node:crypto';

import { speakableBlocks, type Block, type ExtractionWarning, type ProviderDisclosure }
  from '../documents/types.ts';
import { execute, query, transaction } from '../db/client.ts';
import type {
  Bookmark,
  DocumentArea,
  DocumentSource,
  DocumentStore,
  DocumentSummary,
  NewDocument,
  PaperFile,
  StoredDocument,
} from './types.ts';

interface DocumentRow {
  id: string;
  title: string;
  area: DocumentArea;
  folder: string | null;
  source: DocumentSource;
  catalogue_book_id: number | null;
  /** Present when the row is a catalogue book: its text lives once, shared. */
  catalogue_blocks?: Block[] | string | null;
  has_file?: number;
  page_count: number;
  blocks: Block[] | string;
  warnings: ExtractionWarning[] | string;
  provenance: ProviderDisclosure[] | string;
  position_block: number;
  created_at: string;
}

interface BookmarkRow {
  id: string;
  name: string;
  block_index: number;
  created_at: string;
}

export class MySqlDocumentStore implements DocumentStore {
  private readonly ownerId: string;

  constructor(ownerId: string) {
    if (!ownerId) throw new Error('MySqlDocumentStore requires an owner');
    this.ownerId = ownerId;
  }

  async list(area: DocumentArea = 'reading', folder?: string | null): Promise<DocumentSummary[]> {
    // Blocks are needed to count spoken passages and to translate the stored
    // position into one. At pilot scale that is fine; if libraries grow large,
    // cache both counts on the row rather than reaching for the blocks here.
    const conditions = ['d.owner_id = ?', 'd.area = ?'];
    const params: (string | null)[] = [this.ownerId, area];

    if (folder !== undefined) {
      conditions.push(folder === null ? 'd.folder is null' : 'd.folder = ?');
      if (folder !== null) params.push(folder);
    }

    const rows = await query<DocumentRow>(
      `${SELECT_DOCUMENT} where ${conditions.join(' and ')} order by d.created_at desc`,
      params,
    );

    return rows.map((row) => toSummary(row));
  }

  async listFolders(area: DocumentArea): Promise<string[]> {
    const rows = await query<{ folder: string }>(
      `select distinct folder from documents
        where owner_id = ? and area = ? and folder is not null
        order by folder asc`,
      [this.ownerId, area],
    );
    return rows.map((row) => row.folder);
  }

  async findByCatalogueBook(gutenbergId: number): Promise<DocumentSummary | null> {
    const rows = await query<DocumentRow>(
      `${SELECT_DOCUMENT} where d.owner_id = ? and d.catalogue_book_id = ? limit 1`,
      [this.ownerId, String(gutenbergId)],
    );
    return rows[0] ? toSummary(rows[0]) : null;
  }

  async moveToFolder(id: string, folder: string | null): Promise<void> {
    const trimmed = folder?.trim();
    await execute('update documents set folder = ? where id = ? and owner_id = ?', [
      trimmed && trimmed.length > 0 ? trimmed.slice(0, 120) : null,
      id,
      this.ownerId,
    ]);
  }

  /**
   * Papers keep the file itself; reading material never does. Held as a blob on
   * its own row so that deleting the document deletes the file with it, rather
   * than leaving bytes in a bucket nobody remembers to clear.
   */
  async savePaperFile(id: string, file: PaperFile): Promise<void> {
    const owned = await query<{ id: string }>(
      "select id from documents where id = ? and owner_id = ? and area = 'papers' limit 1",
      [id, this.ownerId],
    );
    if (owned.length === 0) throw new Error('Paper not found');

    await execute(
      `insert into paper_files (document_id, owner_id, filename, mime_type, byte_size, content)
       values (?, ?, ?, ?, ?, ?)
       on duplicate key update filename = values(filename), mime_type = values(mime_type),
         byte_size = values(byte_size), content = values(content)`,
      [id, this.ownerId, file.filename, file.mimeType, file.byteSize, Buffer.from(file.content)],
    );
  }

  async readPaperFile(id: string): Promise<PaperFile | null> {
    const rows = await query<{
      filename: string;
      mime_type: string;
      byte_size: number;
      content: Buffer;
    }>(
      `select filename, mime_type, byte_size, content
         from paper_files where document_id = ? and owner_id = ? limit 1`,
      [id, this.ownerId],
    );

    const row = rows[0];
    return row
      ? {
          filename: row.filename,
          mimeType: row.mime_type,
          byteSize: row.byte_size,
          content: new Uint8Array(row.content),
        }
      : null;
  }

  async get(id: string): Promise<StoredDocument | null> {
    const rows = await query<DocumentRow>(
      `${SELECT_DOCUMENT} where d.id = ? and d.owner_id = ? limit 1`,
      [id, this.ownerId],
    );

    const row = rows[0];
    if (!row) return null;

    const bookmarks = await query<BookmarkRow>(
      `select id, name, block_index, created_at
         from bookmarks
        where document_id = ? and owner_id = ?
        order by block_index asc`,
      [id, this.ownerId],
    );

    return {
      ...toSummary(row),
      blocks: blocksOf(row),
      warnings: parseJson<ExtractionWarning[]>(row.warnings, []),
      provenance: parseJson<ProviderDisclosure[]>(row.provenance, []),
      bookmarks: bookmarks.map(toBookmark),
    };
  }

  async create(input: NewDocument): Promise<StoredDocument> {
    const id = randomUUID();

    await execute(
      `insert into documents
         (id, owner_id, title, area, folder, source, catalogue_book_id,
          page_count, blocks, warnings, provenance)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        this.ownerId,
        input.title,
        input.area ?? 'reading',
        input.folder?.trim() ? input.folder.trim().slice(0, 120) : null,
        input.source ?? 'upload',
        input.catalogueBookId ?? null,
        input.pageCount,
        // A catalogue book's text is not copied here; it is read from the
        // shared row instead.
        JSON.stringify(input.catalogueBookId ? [] : input.blocks),
        JSON.stringify(input.warnings),
        JSON.stringify(input.provenance),
      ],
    );

    const created = await this.get(id);
    if (!created) throw new Error('Document was written but could not be read back');
    return created;
  }

  async remove(id: string): Promise<void> {
    // Bookmarks cascade, and so does a paper's stored file. Reading material
    // keeps no file at all, so for it this is the whole of the deletion.
    await execute('delete from documents where id = ? and owner_id = ?', [id, this.ownerId]);
  }

  async setPosition(id: string, blockIndex: number): Promise<void> {
    // Clamped in SQL against the document's own block count, so a stale client
    // cannot park the position past the end and make the next visit resume
    // into nothing.
    // A catalogue book's own `blocks` column is empty by design -- its text
    // lives once in the shared row -- so clamping against it would snap every
    // position back to the first passage. Clamp against whichever holds the
    // text.
    await execute(
      `update documents d
         left join catalogue_books c on c.gutenberg_id = d.catalogue_book_id
          set d.position_block = greatest(
                0,
                least(?, coalesce(json_length(c.blocks), json_length(d.blocks)) - 1)
              )
        where d.id = ? and d.owner_id = ?`,
      [blockIndex, id, this.ownerId],
    );
  }

  async addBookmark(id: string, name: string, blockIndex: number): Promise<Bookmark> {
    return transaction(async (conn) => {
      // Confirm ownership of the document inside the transaction rather than
      // trusting the caller, so a bookmark can never be attached to someone
      // else's document even if an id leaks.
      const [owned] = await conn.execute(
        'select id from documents where id = ? and owner_id = ? for update',
        [id, this.ownerId],
      );
      if ((owned as unknown[]).length === 0) {
        throw new Error('Document not found');
      }

      const bookmark: Bookmark = {
        id: randomUUID(),
        name,
        blockIndex,
        createdAt: new Date().toISOString(),
      };

      await conn.execute(
        `insert into bookmarks (id, document_id, owner_id, name, block_index)
         values (?, ?, ?, ?, ?)`,
        [bookmark.id, id, this.ownerId, bookmark.name, bookmark.blockIndex],
      );

      return bookmark;
    });
  }

  async removeBookmark(id: string, bookmarkId: string): Promise<void> {
    await execute(
      'delete from bookmarks where id = ? and document_id = ? and owner_id = ?',
      [bookmarkId, id, this.ownerId],
    );
  }
}

/**
 * One column list for both list() and get(), including the join that resolves a
 * catalogue book's shared text. Written once so the two cannot drift apart --
 * a get() that forgot the join would silently return an empty book.
 */
const SELECT_DOCUMENT = `
  select d.id, d.title, d.area, d.folder, d.source, d.catalogue_book_id,
         d.page_count, d.blocks, d.warnings, d.provenance, d.position_block, d.created_at,
         c.blocks as catalogue_blocks,
         exists(select 1 from paper_files p where p.document_id = d.id) as has_file
    from documents d
    left join catalogue_books c on c.gutenberg_id = d.catalogue_book_id`;

/** A catalogue book reads its text from the shared row, not from its own. */
function blocksOf(row: DocumentRow): Block[] {
  return row.catalogue_book_id
    ? parseJson<Block[]>(row.catalogue_blocks ?? [], [])
    : parseJson<Block[]>(row.blocks, []);
}

/** The language most passages are in; a Greek epigraph does not make a book Greek. */
function mainLanguage(blocks: Block[]): string | null {
  const counts = new Map<string, number>();
  for (const block of blocks) counts.set(block.lang, (counts.get(block.lang) ?? 0) + 1);
  let best: string | null = null;
  for (const [lang, n] of counts) if (best === null || n > (counts.get(best) ?? 0)) best = lang;
  return best;
}

function toSummary(row: DocumentRow): DocumentSummary {
  const blocks = blocksOf(row);
  const spoken = speakableBlocks(blocks);
  const at = spoken.findIndex((b) => b.index >= row.position_block);

  return {
    id: row.id,
    title: row.title,
    area: row.area,
    folder: row.folder,
    source: row.source,
    readable: blocks.length > 0,
    hasFile: Boolean(row.has_file),
    createdAt: row.created_at,
    pageCount: row.page_count,
    blockCount: blocks.length,
    spokenCount: spoken.length,
    language: mainLanguage(spoken),
    positionBlockIndex: row.position_block,
    spokenPosition: row.position_block <= 0 ? 0 : at === -1 ? spoken.length : at + 1,
  };
}

function toBookmark(row: BookmarkRow): Bookmark {
  return {
    id: row.id,
    name: row.name,
    blockIndex: row.block_index,
    createdAt: row.created_at,
  };
}

/**
 * MySQL's JSON columns come back already parsed on some driver versions and as
 * a string on others, depending on how the column and connection are
 * configured. Accept both rather than depending on which.
 */
function parseJson<T>(value: T | string, fallback: T): T {
  if (typeof value !== 'string') return value ?? fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}
