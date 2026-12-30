import { hasResultsAccess } from '@/lib/arc/access';
import { toCsv } from '@/lib/arc/csv';
import { ALL_QUESTIONS } from '@/lib/arc/questions';
import { listResponses } from '@/lib/arc/store';

export const dynamic = 'force-dynamic';

/** Every response as a spreadsheet, for whoever holds the results password. */
export async function GET(): Promise<Response> {
  if (!(await hasResultsAccess())) {
    return new Response('Sign in to the results first.', { status: 403 });
  }

  const csv = toCsv(ALL_QUESTIONS, await listResponses());
  const date = new Date().toISOString().slice(0, 10);

  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="arc-survey-${date}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
