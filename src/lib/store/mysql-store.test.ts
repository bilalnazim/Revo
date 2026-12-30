import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { MySqlDocumentStore } from './mysql-store.ts';
import { db, execute } from '../db/client.ts';
import type { Block } from '../documents/types.ts';

/**
 * Cross-user isolation, against a real database.
 *
 * Build spec section 6 requires that documents belong to the uploading user
 * only. MySQL has no row level security, so that guarantee rests entirely on
 * every statement in mysql-store.ts filtering by owner_id -- which is exactly
 * the kind of thing that stays correct only if something checks it.
 *
 * Needs DATABASE_URL. Run with:
 *   npm test
 */

const configured = Boolean(process.env.DATABASE_URL);

const alice = randomUUID();
const mallory = randomUUID();

const blocks: Block[] = [
  { index: 0, role: 'title', level: 1, text: 'Alice private notes', page: 1, lang: 'en' },
  { index: 1, role: 'paragraph', text: 'Something Alice would rather keep to herself.', page: 1, lang: 'en' },
];

before(async () => {
  if (!configured) return;
  for (const [id, email] of [
    [alice, `alice-${alice}@example.test`],
    [mallory, `mallory-${mallory}@example.test`],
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
  // Documents and bookmarks cascade from the user rows.
  await execute('delete from users where id in (?, ?)', [alice, mallory]);
  await db().end();
});

test('a document is invisible to another user', { skip: !configured }, async () => {
  const hers = new MySqlDocumentStore(alice);
  const his = new MySqlDocumentStore(mallory);

  const created = await hers.create({
    title: 'Alice private notes',
    pageCount: 1,
    blocks,
    warnings: [],
    provenance: [],
  });

  assert.equal((await hers.get(created.id))?.title, 'Alice private notes');

  // Knowing the id is not enough.
  assert.equal(await his.get(created.id), null);
  assert.deepEqual(await his.list(), []);
});

test('another user cannot move the reading position', { skip: !configured }, async () => {
  const hers = new MySqlDocumentStore(alice);
  const his = new MySqlDocumentStore(mallory);

  const created = await hers.create({
    title: 'Alice private notes',
    pageCount: 1,
    blocks,
    warnings: [],
    provenance: [],
  });

  await hers.setPosition(created.id, 1);
  // Silently does nothing rather than throwing -- but it must do nothing.
  await his.setPosition(created.id, 0);

  assert.equal((await hers.get(created.id))?.positionBlockIndex, 1);
});

test('another user cannot delete the document', { skip: !configured }, async () => {
  const hers = new MySqlDocumentStore(alice);
  const his = new MySqlDocumentStore(mallory);

  const created = await hers.create({
    title: 'Alice private notes',
    pageCount: 1,
    blocks,
    warnings: [],
    provenance: [],
  });

  await his.remove(created.id);

  assert.notEqual(await hers.get(created.id), null);
});

test('another user cannot attach a bookmark to it', { skip: !configured }, async () => {
  const hers = new MySqlDocumentStore(alice);
  const his = new MySqlDocumentStore(mallory);

  const created = await hers.create({
    title: 'Alice private notes',
    pageCount: 1,
    blocks,
    warnings: [],
    provenance: [],
  });

  await assert.rejects(() => his.addBookmark(created.id, 'mine now', 1));
  assert.equal((await hers.get(created.id))?.bookmarks.length, 0);
});

test('another user cannot remove a bookmark', { skip: !configured }, async () => {
  const hers = new MySqlDocumentStore(alice);
  const his = new MySqlDocumentStore(mallory);

  const created = await hers.create({
    title: 'Alice private notes',
    pageCount: 1,
    blocks,
    warnings: [],
    provenance: [],
  });
  const bookmark = await hers.addBookmark(created.id, 'where I stopped', 1);

  await his.removeBookmark(created.id, bookmark.id);

  assert.equal((await hers.get(created.id))?.bookmarks.length, 1);
});

test('the owner can read, move, bookmark and delete', { skip: !configured }, async () => {
  const hers = new MySqlDocumentStore(alice);

  const created = await hers.create({
    title: 'Alice private notes',
    pageCount: 1,
    blocks,
    warnings: [],
    provenance: [],
  });

  await hers.setPosition(created.id, 1);
  const bookmark = await hers.addBookmark(created.id, 'chapter two', 1);

  const loaded = await hers.get(created.id);
  assert.equal(loaded?.positionBlockIndex, 1);
  assert.equal(loaded?.spokenCount, 2);
  assert.equal(loaded?.language, 'en', 'the title can be marked with the language of the text');
  assert.equal(loaded?.spokenPosition, 2);
  assert.equal(loaded?.bookmarks[0].name, 'chapter two');

  await hers.removeBookmark(created.id, bookmark.id);
  assert.equal((await hers.get(created.id))?.bookmarks.length, 0);

  await hers.remove(created.id);
  assert.equal(await hers.get(created.id), null);
});

test('a stale position is clamped to the document', { skip: !configured }, async () => {
  const hers = new MySqlDocumentStore(alice);

  const created = await hers.create({
    title: 'Alice private notes',
    pageCount: 1,
    blocks,
    warnings: [],
    provenance: [],
  });

  // A client that has fallen behind should not park the position past the end,
  // which would resume into nothing on the next visit.
  await hers.setPosition(created.id, 9999);
  assert.equal((await hers.get(created.id))?.positionBlockIndex, blocks.length - 1);

  await hers.setPosition(created.id, -5);
  assert.equal((await hers.get(created.id))?.positionBlockIndex, 0);
});
