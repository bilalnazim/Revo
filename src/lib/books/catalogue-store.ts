/**
 * The catalogue, in the database.
 *
 * Deliberately not per-user. A book's text is held once and shared by everyone
 * who reads it: War and Peace is three megabytes, and copying it into every
 * reader's row would cost a great deal of storage for no benefit. What *is*
 * per-user is the part that should be -- which books you have added, where you
 * stopped, and your bookmarks.
 *
 * The one privacy note: a catalogue book carries nothing personal, so sharing
 * the text across accounts reveals nothing about anyone. Reading position and
 * bookmarks stay on the reader's own row, where spec section 6 requires them.
 */

import { execute, query } from '../db/client.ts';
import type { Block } from '../documents/types.ts';
import { CANDIDATE_BOOKS, type CatalogueEntry } from './catalogue.ts';
import { fetchGutenbergText, parseGutenbergText, PARSER_VERSION } from './gutenberg.ts';

export interface CatalogueListing extends Omit<CatalogueEntry, 'noteKo'> {
  /** True once the text has been downloaded and kept. */
  ready: boolean;
}

interface BookRow {
  gutenberg_id: number;
  title: string;
  author: string;
  note: string;
  blocks: Block[] | string | null;
  page_count: number;
  fetched_at: string | null;
  parser_version: number;
}

/**
 * Put the curated list in the database, leaving any already-downloaded text
 * alone. Safe to run on every deploy.
 */
export async function seedCatalogue(): Promise<void> {
  for (const book of CANDIDATE_BOOKS) {
    await execute(
      `insert into catalogue_books (gutenberg_id, title, author, note)
       values (?, ?, ?, ?)
       on duplicate key update title = values(title), author = values(author), note = values(note)`,
      [book.gutenbergId, book.title, book.author, book.note],
    );
  }
}

export async function listCatalogue(): Promise<CatalogueListing[]> {
  const rows = await query<BookRow>(
    `select gutenberg_id, title, author, note, page_count, fetched_at
       from catalogue_books order by author asc, title asc`,
  );

  return rows.map((row) => ({
    gutenbergId: row.gutenberg_id,
    title: row.title,
    author: row.author,
    note: row.note,
    ready: row.fetched_at !== null,
  }));
}

export async function getCatalogueEntry(
  gutenbergId: number,
): Promise<CatalogueListing | null> {
  const rows = await query<BookRow>(
    `select gutenberg_id, title, author, note, page_count, fetched_at
       from catalogue_books where gutenberg_id = ? limit 1`,
    [gutenbergId],
  );

  const row = rows[0];
  return row
    ? {
        gutenbergId: row.gutenberg_id,
        title: row.title,
        author: row.author,
        note: row.note,
        ready: row.fetched_at !== null,
      }
    : null;
}

/**
 * The book's text, downloading it the first time anyone opens it.
 *
 * Project Gutenberg asks not to be crawled, so this happens once per book for
 * the whole installation, not once per reader, and never on a schedule.
 */
export async function ensureBookText(
  gutenbergId: number,
): Promise<{ blocks: Block[]; pageCount: number } | null> {
  const rows = await query<BookRow>(
    `select gutenberg_id, blocks, page_count, fetched_at, parser_version
       from catalogue_books where gutenberg_id = ? limit 1`,
    [gutenbergId],
  );

  const row = rows[0];
  if (!row) return null;

  // Text parsed by an older parser is fetched and parsed again, once, so a
  // fix to heading detection reaches books already on the shelf. The blocks
  // are shared by every reader of the book, and their indices are what
  // positions and bookmarks point at, so this is the one moment a reader's
  // place in a book can move -- which is why PARSER_VERSION is bumped
  // deliberately and rarely.
  if (row.fetched_at && row.blocks && row.parser_version === PARSER_VERSION) {
    const blocks = typeof row.blocks === 'string' ? (JSON.parse(row.blocks) as Block[]) : row.blocks;
    if (blocks.length > 0) return { blocks, pageCount: row.page_count };
  }

  const parsed = parseGutenbergText(await fetchGutenbergText(gutenbergId));
  const pageCount = parsed.blocks.length > 0 ? parsed.blocks[parsed.blocks.length - 1].page : 1;

  await execute(
    `update catalogue_books
        set blocks = ?, page_count = ?, fetched_at = now(), parser_version = ?
      where gutenberg_id = ?`,
    [JSON.stringify(parsed.blocks), pageCount, PARSER_VERSION, gutenbergId],
  );

  return { blocks: parsed.blocks, pageCount };
}
