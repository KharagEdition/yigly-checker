/**
 * The user's personal dictionary in Firestore, sharded so a list of 50,000 words (Premium) fits
 * under Firestore's 1 MiB document limit. Plan: docs/engineering/PERSONAL-DICTIONARY-PLAN.md §3.1.
 *
 *   users/{uid}/settings/dictionary               the head: { format: 2, version, count, shards, log, logFrom, updatedAt }
 *   users/{uid}/settings/dictionary/shards/{i}    { words: string[] }, i = 0 … shards-1, at most 5,000 words each
 *
 * A Tibetan word is at most 64 UTF-16 units, ~193 bytes in Firestore, so a full shard is under 1 MB.
 *
 * `log` is the last changes ({ v, add, remove } per version, at most LOG_MAX_WORDS words in all), so a
 * device that has version n gets only what changed since n (`changesSince`), not the whole list.
 *
 * The old format (before 2026-12-02) is one document at the same path, `{ words, version, updatedAt }`
 * with no `format`. It is read as it is, and turned into the new format by the first change (in the
 * same transaction), with every word kept and the same version.
 *
 * Under `users/{uid}`, so account deletion's recursiveDelete removes the head and every shard
 * (account.service.ts). The words are user data (they can be people's names): never log them.
 */
import { firestoreDb } from '../config/firebase';
import { withTransactionTimeout } from '../utils/database';
import { applyListOps, type ListChanges, type ListRejection } from '../utils/basic-check/dictionary';

/** Words in one shard document. */
export const SHARD_WORDS = 5_000;
/** Words kept in the change log (adds + removes, newest versions first); older changes are dropped. */
export const LOG_MAX_WORDS = 1_000;

const FORMAT = 2;

export interface DictionaryCounts {
  version: number;
  count: number;
}

/** The whole list. */
export interface DictionaryFull extends DictionaryCounts {
  full: true;
  words: string[];
}

/** Only what changed since the version the device has. */
export interface DictionaryDelta extends DictionaryCounts {
  full: false;
  changes: ListChanges;
}

export type DictionaryRead = DictionaryFull | DictionaryDelta;
export type DictionaryUpdate = DictionaryRead & { rejected: { word: string; problem: ListRejection }[] };

interface LogEntry {
  v: number;
  add: string[];
  remove: string[];
}

/** The head document, read defensively. */
interface Head {
  /** true: the old one-document format, its words in `legacyWords`. */
  legacy: boolean;
  legacyWords: string[];
  version: number;
  count: number;
  shards: number;
  log: LogEntry[];
  /** The log answers `since` ≥ logFrom (every change after logFrom is in it). */
  logFrom: number;
}

/** The dictionary head document of one user. Exported for the account-deletion test. */
export function dictionaryRef(uid: string) {
  return firestoreDb.collection('users').doc(uid).collection('settings').doc('dictionary');
}

/** Shard `i` of one user's dictionary. */
export function dictionaryShardRef(uid: string, i: number) {
  return dictionaryRef(uid).collection('shards').doc(String(i));
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((w): w is string => typeof w === 'string') : []);
const natural = (v: unknown): number => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : 0);

function headOf(data: Record<string, unknown> | undefined): Head {
  const version = natural(data?.version);
  if (data?.format !== FORMAT) {
    // The old format, or no document (an empty list at version 0), or a malformed one (read as empty).
    const legacyWords = strings(data?.words);
    return { legacy: true, legacyWords, version, count: legacyWords.length, shards: 0, log: [], logFrom: version };
  }
  const log = (Array.isArray(data.log) ? data.log : [])
    .filter((e): e is Record<string, unknown> => !!e && typeof e === 'object')
    .map((e) => ({ v: natural(e.v), add: strings(e.add), remove: strings(e.remove) }));
  return {
    legacy: false,
    legacyWords: [],
    version,
    count: natural(data.count),
    shards: natural(data.shards),
    log,
    logFrom: Math.min(natural(data.logFrom), version),
  };
}

/** What changed since `since`, or null when the log cannot tell (too old, or not a version of this list). */
function changesSince(head: Head, since: number): ListChanges | null {
  if (since === head.version) return { add: [], remove: [] };
  if (since > head.version || since < head.logFrom) return null;
  // The last change to each word decides whether the device must add or remove it.
  const last = new Map<string, boolean>();
  for (const e of head.log) {
    if (e.v <= since) continue;
    for (const w of e.remove) last.set(w, false);
    for (const w of e.add) last.set(w, true);
  }
  const changes: ListChanges = { add: [], remove: [] };
  for (const [w, present] of last) (present ? changes.add : changes.remove).push(w);
  return changes;
}

/** Keeps the newest log entries holding at most LOG_MAX_WORDS words; returns them and the new logFrom. */
function trimLog(log: LogEntry[], logFrom: number): { log: LogEntry[]; logFrom: number } {
  let words = 0;
  let keepFrom = log.length;
  while (keepFrom > 0) {
    const e = log[keepFrom - 1];
    if (words + e.add.length + e.remove.length > LOG_MAX_WORDS) break;
    words += e.add.length + e.remove.length;
    keepFrom -= 1;
  }
  const dropped = log.slice(0, keepFrom);
  return { log: log.slice(keepFrom), logFrom: dropped.length ? Math.max(logFrom, dropped[dropped.length - 1].v) : logFrom };
}

type Tx = FirebaseFirestore.Transaction;

/** Every shard's words, in order (empty shards stay as empty lists). */
async function readShards(tx: Tx, uid: string, head: Head): Promise<string[][]> {
  if (head.legacy) return [head.legacyWords];
  if (head.shards === 0) return [];
  const refs = Array.from({ length: head.shards }, (_, i) => dictionaryShardRef(uid, i));
  const snaps = await tx.getAll(...refs);
  return snaps.map((s) => strings(s.exists ? s.data()?.words : undefined));
}

function answer(head: Head, since: number | undefined, words: () => string[]): DictionaryRead {
  const changes = since === undefined ? null : changesSince(head, since);
  if (changes) return { full: false, version: head.version, count: head.count, changes };
  const all = words();
  return { full: true, version: head.version, count: all.length, words: all };
}

export const dictionaryRepository = {
  /**
   * The list, or (with `since`, the version the device has) only what changed since then. A device
   * that is up to date costs one small read; the shards are read only when the whole list is sent.
   */
  async get(uid: string, since?: number): Promise<DictionaryRead> {
    return withTransactionTimeout(
      () =>
        firestoreDb.runTransaction(
          async (tx) => {
            const snap = await tx.get(dictionaryRef(uid));
            const head = headOf(snap.exists ? (snap.data() as Record<string, unknown>) : undefined);
            const changes = since === undefined ? null : changesSince(head, since);
            if (changes) return { full: false as const, version: head.version, count: head.count, changes };
            const words = (await readShards(tx, uid, head)).flat();
            return { full: true as const, version: head.version, count: words.length, words };
          },
          { readOnly: true },
        ),
      { operation: 'dictionary.get' },
    );
  },

  /**
   * Removes then adds words as set operations, in a transaction so two devices never undo each
   * other. Adds stop at `limit` (the plan's): a list already over it (after a downgrade) keeps every
   * word but takes no new one until it is under. The version goes up only when the list changed;
   * nothing is written otherwise. Only the shards that changed are written.
   *
   * With `since`, the answer has only the changes since that version (this call's and any other
   * device's), when the log has them.
   */
  async update(
    uid: string,
    ops: { add?: readonly string[]; remove?: readonly string[] },
    opts: { limit: number; since?: number },
  ): Promise<DictionaryUpdate> {
    const headRef = dictionaryRef(uid);
    return withTransactionTimeout(
      () =>
        firestoreDb.runTransaction(async (tx) => {
          const snap = await tx.get(headRef);
          const head = headOf(snap.exists ? (snap.data() as Record<string, unknown>) : undefined);
          const shards = await readShards(tx, uid, head);
          const current = shards.flat();
          const { words: next, rejected } = applyListOps(current, ops, opts.limit);

          const before = new Set(current);
          const after = new Set(next);
          const added = next.filter((w) => !before.has(w));
          const removed = current.filter((w) => !after.has(w));
          if (!added.length && !removed.length) {
            return { ...answer(head, opts.since, () => current), rejected };
          }

          // Removed words leave their shard; added words fill the first shards with room, then new
          // ones. Migration: every word of the old document is placed like an add.
          const gone = new Set(removed);
          const out = (head.legacy ? [] : shards).map((s) => s.filter((w) => !gone.has(w)));
          const touched = new Set<number>();
          out.forEach((s, i) => {
            if (s.length !== shards[i].length) touched.add(i);
          });
          let i = 0;
          for (const w of head.legacy ? next : added) {
            while (i < out.length && out[i].length >= SHARD_WORDS) i += 1;
            if (i === out.length) out.push([]);
            out[i].push(w);
            touched.add(i);
          }
          // Empty shards at the end are deleted; one in the middle stays (it has room for the next adds).
          let count = out.length;
          while (count > 0 && out[count - 1].length === 0) count -= 1;
          for (let s = count; s < head.shards; s++) tx.delete(dictionaryShardRef(uid, s));
          for (const s of touched) if (s < count) tx.set(dictionaryShardRef(uid, s), { words: out[s] });

          const version = head.version + 1;
          const entry: LogEntry = { v: version, add: added, remove: removed };
          const trimmed = trimLog([...head.log, entry], head.logFrom);
          const newHead: Head = { legacy: false, legacyWords: [], version, count: next.length, shards: count, ...trimmed };
          // set (not merge): turns an old-format document into the head, without its `words` field.
          tx.set(headRef, {
            format: FORMAT,
            version,
            count: next.length,
            shards: count,
            log: trimmed.log,
            logFrom: trimmed.logFrom,
            updatedAt: new Date().toISOString(),
          });
          return { ...answer(newHead, opts.since, () => next), rejected };
        }),
      { operation: 'dictionary.update' },
    );
  },
};
