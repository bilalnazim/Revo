import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { MySqlDocumentStore } from './mysql-store.ts';
import { db, execute } from '../db/client.ts';
import type { Block } from '../documents/types.ts';

/**
 * Areas, folders, papers and catalogue books -- checked for the same thing as
 * the rest of the store: that one reader cannot reach another's material.
 *
 * Papers raise the stakes. Reading material is a novel; a paper is a contract
 * or a certificate with a name and an account number on it. The same rules
 * apply, and they matter more.
 *
 * Needs DATABASE_URL. Run with: npm test
 */

const configured = Boolean(process.env.DATABASE_URL);

const alice = randomUUID();
const mallory = randomUUID();

const blocks: Block[] = [
  { index: 0, role: 'title', level: 1, text: 'A document', page: 1, lang: 'en' },
  { index: 1, role: 'paragraph', text: 'Some text in it.', page: 1, lang: 'en' },
];

const paper = {
  filename: 'contract.pdf',
  mimeType: 'application/pdf',
  byteSize: 5,
  content: new Uint8Array([1, 2, 3, 4, 5]),
};

before(async () => {
  if (!configured) return;
  for (const [id, email] of [
    [alice, `alice-lib-${alice}@example.test`],
    [mallory, `mallory-lib-${mallory}@example.test`],
  ]) {
    await execute('insert into users (id, email, password_hash) values (?, ?, ?)', [
      id,
      email,
      'scrypt$1$1$1$x$x',
    ]);
  }
});

after(async () => {
  if (!configured) return;
  await execute('delete from users where id in (?, ?)', [alice, mallory]);
  await db().end();
});

const newDoc = (over: Partial<Parameters<MySqlDocumentStore['create']>[0]> = {}) => ({
  title: 'A document',
  pageCount: 1,
  blocks,
  warnings: [],
  provenance: [],
  ...over,
});

test('reading and papers are separate lists', { skip: !configured }, async () => {
  const store = new MySqlDocumentStore(alice);

  await store.create(newDoc({ title: 'A novel', area: 'reading' }));
  await store.create(newDoc({ title: 'A contract', area: 'papers' }));

  const reading = await store.list('reading');
  const papers = await store.list('papers');

  assert.ok(reading.some((d) => d.title === 'A novel'));
  assert.ok(!reading.some((d) => d.title === 'A contract'));
  assert.ok(papers.some((d) => d.title === 'A contract'));
  assert.ok(!papers.some((d) => d.title === 'A novel'));
});

test('folders group within an area and are listed per area', { skip: !configured }, async () => {
  const store = new MySqlDocumentStore(alice);

  const filed = await store.create(newDoc({ title: 'Filed', area: 'papers', folder: 'Housing' }));
  await store.create(newDoc({ title: 'Loose', area: 'papers' }));

  assert.deepEqual(await store.listFolders('papers'), ['Housing']);
  // A folder in one area does not appear in the other.
  assert.ok(!(await store.listFolders('reading')).includes('Housing'));

  const inFolder = await store.list('papers', 'Housing');
  assert.deepEqual(inFolder.map((d) => d.title), ['Filed']);

  const loose = await store.list('papers', null);
  assert.ok(loose.some((d) => d.title === 'Loose'));
  assert.ok(!loose.some((d) => d.title === 'Filed'));

  await store.moveToFolder(filed.id, null);
  assert.equal((await store.get(filed.id))?.folder, null);
});

test('another user cannot move a document between folders', { skip: !configured }, async () => {
  const hers = new MySqlDocumentStore(alice);
  const his = new MySqlDocumentStore(mallory);

  const doc = await hers.create(newDoc({ folder: 'Mine' }));
  await his.moveToFolder(doc.id, 'Theirs');

  assert.equal((await hers.get(doc.id))?.folder, 'Mine');
});

test('a paper keeps its file, and reading material keeps none', { skip: !configured }, async () => {
  const store = new MySqlDocumentStore(alice);

  const filed = await store.create(newDoc({ area: 'papers', blocks: [] }));
  await store.savePaperFile(filed.id, paper);

  const back = await store.readPaperFile(filed.id);
  assert.equal(back?.filename, 'contract.pdf');
  assert.deepEqual([...(back?.content ?? [])], [1, 2, 3, 4, 5]);

  const summary = await store.get(filed.id);
  assert.equal(summary?.hasFile, true);
  // Filed without recognition, so there is nothing to speak.
  assert.equal(summary?.readable, false);

  const novel = await store.create(newDoc({ area: 'reading' }));
  assert.equal((await store.get(novel.id))?.hasFile, false);
  assert.equal((await store.get(novel.id))?.readable, true);
});

test('another user cannot read a filed paper', { skip: !configured }, async () => {
  const hers = new MySqlDocumentStore(alice);
  const his = new MySqlDocumentStore(mallory);

  const filed = await hers.create(newDoc({ title: 'Her contract', area: 'papers', blocks: [] }));
  await hers.savePaperFile(filed.id, paper);

  // Knowing the id is not enough, for the document or for the file behind it.
  assert.equal(await his.get(filed.id), null);
  assert.equal(await his.readPaperFile(filed.id), null);
  assert.deepEqual(await his.list('papers'), []);
});

test('another user cannot attach a file to a paper', { skip: !configured }, async () => {
  const hers = new MySqlDocumentStore(alice);
  const his = new MySqlDocumentStore(mallory);

  const filed = await hers.create(newDoc({ area: 'papers', blocks: [] }));
  await assert.rejects(() => his.savePaperFile(filed.id, paper));
});

test('a file cannot be attached to reading material', { skip: !configured }, async () => {
  // Only papers keep files; the guarantee that reading material holds nothing
  // is enforced here rather than trusted to callers.
  const store = new MySqlDocumentStore(alice);
  const novel = await store.create(newDoc({ area: 'reading' }));

  await assert.rejects(() => store.savePaperFile(novel.id, paper));
});

test('deleting a paper deletes its file with it', { skip: !configured }, async () => {
  const store = new MySqlDocumentStore(alice);

  const filed = await store.create(newDoc({ area: 'papers', blocks: [] }));
  await store.savePaperFile(filed.id, paper);
  assert.notEqual(await store.readPaperFile(filed.id), null);

  await store.remove(filed.id);

  // Real deletion, not an orphaned blob (spec section 6).
  assert.equal(await store.readPaperFile(filed.id), null);
  const rows = await db().execute(
    'select document_id from paper_files where document_id = ?',
    [filed.id],
  );
  assert.equal((rows[0] as unknown[]).length, 0);
});

test('a catalogue book reads its text from the shared row', { skip: !configured }, async () => {
  const store = new MySqlDocumentStore(alice);

  await execute(
    `insert into catalogue_books (gutenberg_id, title, author, note, blocks, page_count, fetched_at)
     values (?, ?, ?, ?, ?, ?, now())
     on duplicate key update blocks = values(blocks), fetched_at = now()`,
    [999001, 'A Shared Book', 'An Author', 'A note.', JSON.stringify(blocks), 1],
  );

  const doc = await store.create(
    newDoc({ title: 'A Shared Book', source: 'catalogue', catalogueBookId: 999001, blocks: [] }),
  );

  // The reader's own row holds no copy of the text, but reads it all the same.
  const loaded = await store.get(doc.id);
  assert.equal(loaded?.blocks.length, blocks.length);
  assert.equal(loaded?.source, 'catalogue');

  // And the position still clamps against the real length, not the empty column.
  await store.setPosition(doc.id, 1);
  assert.equal((await store.get(doc.id))?.positionBlockIndex, 1);

  assert.equal((await store.findByCatalogueBook(999001))?.id, doc.id);
  assert.equal(await new MySqlDocumentStore(mallory).findByCatalogueBook(999001), null);

  await execute('delete from catalogue_books where gutenberg_id = ?', [999001]);
});
