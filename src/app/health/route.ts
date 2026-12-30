import { query } from '@/lib/db/client';

export const dynamic = 'force-dynamic';

/**
 * Is Revo up, and can it reach its database?
 *
 * For the container's health check and for whoever is watching the host. It
 * says nothing about users or documents -- only whether a request can be
 * served -- so it needs no sign-in.
 */
export async function GET(): Promise<Response> {
  try {
    await query('select 1');
    return Response.json({ ok: true });
  } catch {
    return Response.json({ ok: false, reason: 'database' }, { status: 503 });
  }
}
