'use server';

import { revalidatePath } from 'next/cache';
import { unstable_rethrow } from 'next/navigation';

import { deriveTitle, extractDocument, extractFromPageImages } from '@/lib/extraction';
import { ExtractionError } from '@/lib/extraction/types';
import { describeExtractionError, describeTranslationError, describeWarning } from '@/lib/i18n/describe';
import type { Messages } from '@/lib/i18n/messages';
import { getMessages } from '@/lib/i18n/server';
import { translateDocument } from '@/lib/translation';
import { TranslationError } from '@/lib/translation/types';
import type { Language } from '@/lib/documents/language';
import type { ExtractedDocument } from '@/lib/documents/types';
import { speakableBlocks } from '@/lib/documents/types';
import { getCurrentUser } from '@/lib/auth/session';
import { documentStore } from '@/lib/store';
import type { Bookmark, DocumentSource } from '@/lib/store/types';

/** Generous for a book chapter, small enough to fail fast on a mistaken upload. */
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

/** Read a requested target language off a form, ignoring anything unexpected. */
function requestedLanguage(formData: FormData): Language | null {
  const value = String(formData.get('targetLanguage') ?? '');
  return value === 'en' || value === 'ko' || value === 'es' ? value : null;
}

/**
 * Translate if asked, store, and return what to say. Shared by uploading a file
 * and photographing pages, so both routes behave identically once the text
 * exists -- including how a refused translation is explained.
 */
async function saveExtracted(
  extracted: ExtractedDocument,
  filename: string,
  target: Language | null,
  source: DocumentSource,
  m: Messages,
): Promise<UploadResult> {
  const translation = await translateDocument(extracted.blocks, target);

  const blocks = translation.blocks;
  const warnings = [...extracted.warnings, ...translation.warnings];

  const store = await documentStore();
  const document = await store.create({
    title: deriveTitle({ ...extracted, blocks }, filename, m.common.untitled),
    source,
    pageCount: extracted.pageCount,
    blocks,
    warnings,
    provenance: [...extracted.provenance, ...translation.provenance],
  });

  revalidatePath('/');

  return {
    ok: true,
    id: document.id,
    title: document.title,
    blockCount: speakableBlocks(blocks).length,
    warnings: warnings.map((w) => describeWarning(w, m)),
  };
}

/** A failure the pipeline explained, in the user's language; null otherwise. */
function explained(error: unknown, m: Messages): string | null {
  if (error instanceof ExtractionError) return describeExtractionError(error, m);
  if (error instanceof TranslationError) return describeTranslationError(error, m);
  return null;
}

export type UploadResult =
  | { ok: true; id: string; title: string; blockCount: number; warnings: string[] }
  | { ok: false; message: string };

/**
 * Every failure path returns a message written to be spoken. Build spec
 * section 2.1: a document that cannot be processed must say so, because silent
 * failure is the worst outcome in this product -- a user with no visual cue
 * that anything went wrong is left waiting for speech that will never come.
 */
export async function uploadDocument(formData: FormData): Promise<UploadResult> {
  const { m } = await getMessages();
  if (!(await getCurrentUser())) return { ok: false, message: m.common.signedOut };
  const file = formData.get('document');

  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, message: m.upload.noFile };
  }

  if (file.size > MAX_UPLOAD_BYTES) {
    return { ok: false, message: m.common.tooLarge };
  }

  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const extracted = await extractDocument({
      bytes,
      mimeType: file.type,
      filename: file.name,
    });

    return await saveExtracted(extracted, file.name, requestedLanguage(formData), 'upload', m);
  } catch (error) {
    // redirect() and notFound() work by throwing; a catch-all here turned a
    // signed-out redirect into "something went wrong".
    unstable_rethrow(error);
    const message = explained(error, m);
    if (message) return { ok: false, message };
    console.error('Upload failed', error);
    return { ok: false, message: m.upload.unexpected };
  }
}

/**
 * Save a run of pages photographed in Revo's camera.
 *
 * Pages arrive as `page-0`, `page-1` and so on, already straightened by the
 * capture step. The order they were photographed in is the reading order.
 */
export async function saveCapturedPages(formData: FormData): Promise<UploadResult> {
  const { m } = await getMessages();
  if (!(await getCurrentUser())) return { ok: false, message: m.common.signedOut };
  const images: Uint8Array[] = [];

  for (let i = 0; ; i++) {
    const entry = formData.get(`page-${i}`);
    if (!(entry instanceof File)) break;
    if (entry.size === 0) continue;
    images.push(new Uint8Array(await entry.arrayBuffer()));
  }

  if (images.length === 0) {
    return { ok: false, message: m.capture.noPhotos };
  }

  const title = String(formData.get('title') ?? '').trim();

  try {
    const extracted = await extractFromPageImages(images);
    return await saveExtracted(
      extracted,
      title.length > 0 ? title : m.capture.defaultTitle(images.length),
      requestedLanguage(formData),
      'photo',
      m,
    );
  } catch (error) {
    // redirect() and notFound() work by throwing; a catch-all here turned a
    // signed-out redirect into "something went wrong".
    unstable_rethrow(error);
    const message = explained(error, m);
    if (message) return { ok: false, message };
    console.error('Capture failed', error);
    return { ok: false, message: m.capture.unexpected };
  }
}

export type TranslateResult = { ok: true; id: string; title: string } | { ok: false; message: string };

/**
 * A copy of an existing document in another language.
 *
 * A copy rather than a change in place: the original is kept, its bookmarks
 * and position untouched, and the reader can go back to the source wording
 * whenever the translation reads oddly -- which machine translation sometimes
 * does. The copy is an ordinary document in the library, with its own
 * position and bookmarks, and says on its page that it was translated.
 */
export async function translateExistingDocument(
  id: string,
  target: Language,
): Promise<TranslateResult> {
  const { m } = await getMessages();
  if (!(await getCurrentUser())) return { ok: false, message: m.common.signedOut };
  const store = await documentStore();
  const source = await store.get(id);
  if (!source) return { ok: false, message: m.translate.failed };

  try {
    const outcome = await translateDocument(source.blocks, target);

    if (!outcome.translatedTo) {
      // Same language, unsupported pair, or translation switched off: every
      // one of those comes back as a warning written to be spoken.
      const reason = outcome.warnings[0];
      return { ok: false, message: reason ? describeWarning(reason, m) : m.translate.sameLanguage };
    }

    const copy = await store.create({
      title: m.translate.copyTitle(source.title, m.languages[target]),
      folder: source.folder,
      source: source.source === 'catalogue' ? 'upload' : source.source,
      pageCount: source.pageCount,
      blocks: outcome.blocks,
      warnings: [...source.warnings, ...outcome.warnings],
      provenance: [...source.provenance, ...outcome.provenance],
    });

    revalidatePath('/');
    return { ok: true, id: copy.id, title: copy.title };
  } catch (error) {
    // redirect() and notFound() work by throwing; a catch-all here turned a
    // signed-out redirect into "something went wrong".
    unstable_rethrow(error);
    const message = explained(error, m);
    if (message) return { ok: false, message };
    console.error('Translation failed', error);
    return { ok: false, message: m.translation.refused };
  }
}

export async function savePosition(id: string, blockIndex: number): Promise<void> {
  const store = await documentStore();
  await store.setPosition(id, blockIndex);
}

export async function createBookmark(
  id: string,
  name: string,
  blockIndex: number,
): Promise<Bookmark> {
  const [store, { m }] = await Promise.all([documentStore(), getMessages()]);
  const trimmed = name.trim();
  const bookmark = await store.addBookmark(
    id,
    trimmed.length > 0 ? trimmed.slice(0, 120) : m.bookmarks.defaultName(blockIndex + 1),
    blockIndex,
  );
  revalidatePath(`/documents/${id}`);
  return bookmark;
}

export async function deleteBookmark(id: string, bookmarkId: string): Promise<void> {
  const store = await documentStore();
  await store.removeBookmark(id, bookmarkId);
  revalidatePath(`/documents/${id}`);
}

export async function deleteDocument(id: string): Promise<void> {
  const store = await documentStore();
  await store.remove(id);
  revalidatePath('/');
}
