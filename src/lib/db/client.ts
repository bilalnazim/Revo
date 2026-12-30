/**
 * MySQL connection pool.
 *
 * One pool per process, cached across hot reloads in development -- Next
 * re-evaluates modules on every change, and a fresh pool each time exhausts the
 * server's connection limit within a few minutes of editing.
 */

import mysql from 'mysql2/promise';

declare global {
  var __revoPool: mysql.Pool | undefined;
}

function create(): mysql.Pool {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      'DATABASE_URL is not set. Copy .env.example to .env.local and point it at your database.',
    );
  }

  return mysql.createPool({
    uri: url,
    connectionLimit: 10,
    waitForConnections: true,
    // Dates come back as strings rather than JS Dates: the application treats
    // timestamps as ISO strings throughout, and letting the driver construct
    // Dates in the server's local zone is a reliable source of off-by-hours.
    dateStrings: true,
    charset: 'utf8mb4',
  });
}

export function db(): mysql.Pool {
  return (globalThis.__revoPool ??= create());
}

/** What a prepared statement will accept as a bound parameter. */
export type SqlValue = string | number | boolean | null | Date | Buffer;

/** Rows typed loosely; callers map into their own shapes immediately. */
export async function query<T = Record<string, unknown>>(
  sql: string,
  params: SqlValue[] = [],
): Promise<T[]> {
  const [rows] = await db().execute(sql, params);
  return rows as T[];
}

export async function execute(sql: string, params: SqlValue[] = []): Promise<void> {
  await db().execute(sql, params);
}

/**
 * Run several statements as one unit. Used where a partial write would leave
 * something visibly wrong -- creating an account and its first session, say.
 */
export async function transaction<T>(
  work: (conn: mysql.PoolConnection) => Promise<T>,
): Promise<T> {
  const conn = await db().getConnection();
  try {
    await conn.beginTransaction();
    const result = await work(conn);
    await conn.commit();
    return result;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}
