/**
 * The user's personal dictionary: one Firestore document per user at
 * `users/{uid}/settings/dictionary`, `{ words: string[], version, updatedAt }`.
 *
 * Under `users/{uid}`, so account deletion's recursiveDelete removes it (account.service.ts).
 * The words are user data (they can be people's names): never log them.
 */
import { firestoreDb } from '../config/firebase';
import { withDbTimeout, withTransactionTimeout } from '../utils/database';
import { applyListOps, DICTIONARY_LIMITS, type ListRejection } from '../utils/basic-check/dictionary';

export interface DictionaryState {
  words: string[];
  version: number;
}

export interface DictionaryUpdate extends DictionaryState {
  rejected: { word: string; problem: ListRejection }[];
}

interface DictionaryDoc {
  words?: unknown;
  version?: unknown;
  updatedAt?: string;
}

/** The dictionary document of one user. Exported for the account-deletion test. */
export function dictionaryRef(uid: string) {
  return firestoreDb.collection('users').doc(uid).collection('settings').doc('dictionary');
}

/** Reads a stored doc defensively: a missing or malformed doc is an empty list at version 0. */
function stateOf(data: DictionaryDoc | undefined): DictionaryState {
  const words = Array.isArray(data?.words) ? data!.words.filter((w): w is string => typeof w === 'string') : [];
  const version = typeof data?.version === 'number' && Number.isFinite(data.version) ? data.version : 0;
  return { words, version };
}

/** Same words, whatever the order (removing and re-adding a word is not a change). */
function sameWords(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const set = new Set(a);
  return b.every((w) => set.has(w));
}

export const dictionaryRepository = {
  async get(uid: string): Promise<DictionaryState> {
    const snap = await withDbTimeout(dictionaryRef(uid).get(), { operation: 'dictionary.get' });
    return stateOf(snap.exists ? (snap.data() as DictionaryDoc) : undefined);
  },

  /**
   * Removes then adds words as set operations, in a transaction so two devices never undo each
   * other. The version goes up only when the list changed; nothing is written otherwise.
   */
  async update(uid: string, ops: { add?: readonly string[]; remove?: readonly string[] }): Promise<DictionaryUpdate> {
    const ref = dictionaryRef(uid);
    return withTransactionTimeout(
      () =>
        firestoreDb.runTransaction(async (tx) => {
          const snap = await tx.get(ref);
          const current = stateOf(snap.exists ? (snap.data() as DictionaryDoc) : undefined);
          const { words, rejected } = applyListOps(current.words, ops, DICTIONARY_LIMITS.maxWords);
          if (sameWords(words, current.words)) return { ...current, rejected };
          const version = current.version + 1;
          tx.set(ref, { words, version, updatedAt: new Date().toISOString() });
          return { words, version, rejected };
        }),
      { operation: 'dictionary.update' },
    );
  },
};
