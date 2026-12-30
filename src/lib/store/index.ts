/**
 * The document store, bound to whoever is signed in.
 *
 * This is the only way application code obtains a store. Going through
 * requireUser() means there is no path to a document that skips authentication,
 * and no way to construct an unscoped store by accident.
 */

import { requireUser } from '@/lib/auth/session';
import { MySqlDocumentStore } from './mysql-store';
import type { DocumentStore } from './types';

export async function documentStore(): Promise<DocumentStore> {
  const user = await requireUser();
  return new MySqlDocumentStore(user.id);
}
