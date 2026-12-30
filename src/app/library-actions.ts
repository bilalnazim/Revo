'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import { requestAddress } from '@/lib/auth/request-address';
import { requirePapersAccess, requireUser, unlockPapers, lockPapers } from '@/lib/auth/session';
import { verifyPassword } from '@/lib/auth/passwords';
import { loginThrottle } from '@/lib/auth/throttle';
import { ensureBookText, getCatalogueEntry } from '@/lib/books/catalogue-store';
import { query } from '@/lib/db/client';
import { extractDocument } from '@/lib/extraction';
import { ExtractionError } from '@/lib/extraction/types';
import { describeExtractionError } from '@/lib/i18n/describe';
import { getMessages } from '@/lib/i18n/server';
import { MySqlDocumentStore } from '@/lib/store/mysql-store';
import { documentStore } from '@/lib/store';

export type LibraryResult = { ok: true; id?: string } | { ok: false; message: string };

/** Generous for a scanned certificate, small enough to fail fast on a mistake. */
const MAX_PAPER_BYTES = 25 * 1024 * 1024;

/**
 * Add a catalogue book to this reader's shelf.
 *
 * The text is downloaded once for the whole installation and shared; what is
 * created here is the reader's own row, carrying their position and bookmarks.
 */
export async function addBookToLibrary(gutenbergId: number): Promise<LibraryResult> {
  const { m } = await getMessages();
  const entry = await getCatalogueEntry(gutenbergId);
  if (!entry) return { ok: false, message: m.explore.notInCatalogue };

  const store = await documentStore();

  // Already on the shelf: open that copy rather than adding a second one, and
  // keep the reader's position with it.
  const existing = await store.findByCatalogueBook(gutenbergId);
  if (existing) return { ok: true, id: existing.id };

  let text;
  try {
    text = await ensureBookText(gutenbergId);
  } catch {
    return { ok: false, message: m.explore.downloadFailed };
  }

  if (!text || text.blocks.length === 0) {
    return { ok: false, message: m.explore.unreadable };
  }

  const document = await store.create({
    title: entry.title,
    area: 'reading',
    source: 'catalogue',
    catalogueBookId: gutenbergId,
    pageCount: text.pageCount,
    blocks: text.blocks,
    warnings: [],
    provenance: [
      {
        id: 'project-gutenberg',
        displayName: 'Project Gutenberg',
        receivesDocumentContent: false,
        processingLocation: 'our-server',
      },
    ],
  });

  revalidatePath('/');
  return { ok: true, id: document.id };
}

export async function setFolder(id: string, folder: string | null): Promise<void> {
  const store = await documentStore();
  await store.moveToFolder(id, folder);
  revalidatePath('/');
  revalidatePath('/papers');
}

/**
 * Open the file cabinet, by asking for the password again.
 *
 * The same generic failure message whatever went wrong, and the same work done
 * either way, so a wrong password reveals nothing by its timing.
 */
export async function unlockPapersWithPassword(formData: FormData): Promise<LibraryResult> {
  const user = await requireUser();
  const { m } = await getMessages();
  const password = String(formData.get('password') ?? '');

  // The same guess counter as sign-in: this is the same password, and a
  // signed-in session left on a shared device is exactly where it would be
  // guessed at.
  const throttle = loginThrottle();
  const address = await requestAddress();
  const wait = throttle.refusal(user.email, address);
  if (wait !== null) return { ok: false, message: m.auth.tooManyAttempts(wait) };

  const rows = await query<{ password_hash: string }>(
    'select password_hash from users where id = ? limit 1',
    [user.id],
  );

  const hash = rows[0]?.password_hash;
  const valid = hash ? await verifyPassword(password, hash) : false;

  if (!valid) {
    throttle.failed(user.email, address);
    return { ok: false, message: m.papers.wrongPassword };
  }

  throttle.succeeded(user.email);
  await unlockPapers();
  redirect('/papers');
}

export async function lockPapersNow(): Promise<void> {
  await lockPapers();
  redirect('/');
}

/**
 * File a paper.
 *
 * Nothing is sent for text recognition unless the owner asks for it. A contract
 * or a certificate carries names, addresses and account numbers, and reading it
 * aloud means sending all of that to Google -- a very different act from doing
 * the same to a novel. So the file is kept as it is, and made readable only on
 * request (spec section 6: the minimum necessary).
 */
export async function filePaper(formData: FormData): Promise<LibraryResult> {
  const user = await requirePapersAccess();
  const { m } = await getMessages();

  const file = formData.get('document');
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, message: m.upload.noFile };
  }
  if (file.size > MAX_PAPER_BYTES) {
    return { ok: false, message: m.common.tooLarge };
  }

  const title = String(formData.get('title') ?? '').trim();
  const folder = String(formData.get('folder') ?? '').trim() || null;
  const readAloud = formData.get('readAloud') === 'yes';

  const bytes = new Uint8Array(await file.arrayBuffer());
  const store = new MySqlDocumentStore(user.id);

  let blocks = undefined;
  let provenance = undefined;
  let warnings = undefined;

  if (readAloud) {
    try {
      const extracted = await extractDocument({
        bytes,
        mimeType: file.type,
        filename: file.name,
      });
      blocks = extracted.blocks;
      provenance = extracted.provenance;
      warnings = extracted.warnings;
    } catch (error) {
      // The file is still worth keeping even when its text cannot be read.
      // Stored in the language it was filed in; the reason is kept with it.
      const message =
        error instanceof ExtractionError ? describeExtractionError(error, m) : m.papers.textNotRead;
      warnings = [{ code: 'no-text-layer' as const, message }];
    }
  }

  const document = await store.create({
    title: title.length > 0 ? title.slice(0, 200) : file.name,
    area: 'papers',
    folder,
    source: 'upload',
    pageCount: 0,
    blocks: blocks ?? [],
    warnings: warnings ?? [],
    provenance: provenance ?? [],
  });

  await store.savePaperFile(document.id, {
    filename: file.name,
    mimeType: file.type || 'application/octet-stream',
    byteSize: bytes.byteLength,
    content: bytes,
  });

  revalidatePath('/papers');
  return { ok: true, id: document.id };
}
