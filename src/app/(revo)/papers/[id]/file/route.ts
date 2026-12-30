import { requirePapersAccess } from '@/lib/auth/session';
import { MySqlDocumentStore } from '@/lib/store/mysql-store';

/**
 * Hand back a filed paper as the file it was.
 *
 * Behind the same second sign-in as the rest of Papers, and scoped by owner in
 * the store, so knowing an id is not enough to retrieve someone's contract.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await requirePapersAccess();
  const { id } = await params;

  const file = await new MySqlDocumentStore(user.id).readPaperFile(id);
  if (!file) return new Response('Not found', { status: 404 });

  return new Response(new Uint8Array(file.content), {
    headers: {
      'Content-Type': file.mimeType,
      'Content-Length': String(file.byteSize),
      // Attachment, not inline: a paper is something to keep, and letting the
      // browser render an arbitrary stored file in place is a needless risk.
      'Content-Disposition': `attachment; filename="${file.filename.replace(/[^\w. -]/g, '_')}"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
