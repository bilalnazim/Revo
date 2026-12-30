/**
 * Apply db/schema.sql to the database in DATABASE_URL.
 *
 * Every statement is `create table if not exists`, so this is safe to run
 * repeatedly and safe to run on a database that already holds data.
 *
 *   node --env-file=.env.local scripts/migrate.mjs
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import mysql from 'mysql2/promise';

const here = dirname(fileURLToPath(import.meta.url));
const schema = readFileSync(join(here, '..', 'db', 'schema.sql'), 'utf8');

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set. Try: node --env-file=.env.local scripts/migrate.mjs');
  process.exit(1);
}

// Strip comments before splitting, so a semicolon inside a comment cannot cut a
// statement in half.
const statements = schema
  .split('\n')
  .filter((line) => !line.trim().startsWith('--'))
  .join('\n')
  .split(';')
  .map((s) => s.trim())
  .filter(Boolean);

const connection = await mysql.createConnection({ uri: url, multipleStatements: false });

try {
  for (const statement of statements) {
    await connection.query(statement);
    const name = statement.match(/create table if not exists (\w+)/i)?.[1];
    console.log(name ? `  table ${name}` : `  ${statement.slice(0, 60)}...`);
  }

  // Columns added after the first release. `create table if not exists` leaves
  // an existing table untouched, so new columns need adding separately -- and
  // idempotently, since this runs on every deploy.
  const additions = [
    ['documents', 'area', "enum('reading','papers') not null default 'reading'"],
    ['documents', 'folder', 'varchar(120) null'],
    ['documents', 'source', "enum('upload','photo','catalogue') not null default 'upload'"],
    ['documents', 'catalogue_book_id', 'int null'],
    ['sessions', 'papers_unlocked_until', 'datetime null'],
    ['catalogue_books', 'parser_version', 'int not null default 0'],
  ];

  for (const [table, column, definition] of additions) {
    const [rows] = await connection.query(
      `select column_name from information_schema.columns
        where table_schema = database() and table_name = ? and column_name = ?`,
      [table, column],
    );

    if (rows.length === 0) {
      await connection.query(`alter table \`${table}\` add column \`${column}\` ${definition}`);
      console.log(`  added ${table}.${column}`);
    }
  }

  const [tables] = await connection.query('show tables');
  console.log(`\nSchema applied. ${tables.length} tables present.`);
} finally {
  await connection.end();
}
