/**
 * Survey responses, in their own table.
 *
 * Spec section 6 asks that research data and the operation of the reading
 * tool be kept separate at the database level. `arc_responses` references
 * nothing in the Revo tables and is referenced by nothing: no user id, no
 * session, no address. A row is a time and a set of answers.
 */

import { randomUUID } from 'node:crypto';

import { execute, query } from '@/lib/db/client';
import type { StoredResponse } from './csv';
import type { Answers } from './validate';

export async function saveResponse(answers: Answers): Promise<string> {
  const id = randomUUID();
  await execute('insert into arc_responses (id, answers) values (?, ?)', [
    id,
    JSON.stringify(answers),
  ]);
  return id;
}

export async function listResponses(): Promise<StoredResponse[]> {
  const rows = await query<{ id: string; submitted_at: string; answers: string | Answers }>(
    'select id, submitted_at, answers from arc_responses order by submitted_at asc',
  );
  return rows.map((r) => ({
    id: r.id,
    submittedAt: r.submitted_at,
    // mysql2 returns JSON columns parsed on MySQL and as text on MariaDB.
    answers: typeof r.answers === 'string' ? (JSON.parse(r.answers) as Answers) : r.answers,
  }));
}

export async function countResponses(): Promise<number> {
  const rows = await query<{ n: number }>('select count(*) as n from arc_responses');
  return Number(rows[0]?.n ?? 0);
}
