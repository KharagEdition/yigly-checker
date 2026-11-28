// The personal dictionary in the service worker (docs/engineering/PERSONAL-DICTIONARY-PLAN.md §3.1,
// §3.4). The worker is the only writer of the stored list and the dismissal counts, and the only part
// that talks to the account (content scripts never hold a token).
//
// Sync is by operations, never by overwriting: a change made here is applied to the copy at once
// (optimistic) and queued; the queue goes to POST /v1/user/dictionary when signed in, in batches of
// at most 100 adds and 100 removes, and the account's answer becomes the copy (with anything still
// queued applied on top). Signed out, the list is this device's only. On sign-in the device's words
// are added to the account (a union: nothing is removed). Signing out clears the copy (the account
// keeps its words) and the dismissal counts, so the next person to sign in on this browser does
// not get them.
//
// The words are user data: never logged, sent only to our backend (to sync, and with a check only
// those in its text: worker.ts).

import { importDictionaryWords, type HarperWordList } from "../../../shared/basic-check/harper-words";
import {
  answerOffer as answerOfferState,
  applyListOps,
  DICTIONARY_LIMITS,
  noteDismissal as noteDismissalState,
  shouldOffer,
  validateWord,
  type DismissalState,
} from "../../../shared/basic-check/dictionary";
import {
  cleanWords,
  DICTIONARY_KEY,
  DISMISSALS_KEY,
  emptyDictionary,
  parseDictionary,
  parseDismissals,
  type DictionaryProblem,
  type OfferAnswer,
  type StoredDictionary,
} from "../dictionary";
import type { ApiClient } from "./api";
import { ENDPOINTS } from "./api";
import type { TokenStore } from "./tokens";
import type { WorkerResult } from "./wire";

/** The copy is read from the account again before a check when it is older than this. */
export const SYNC_TTL_MS = 10 * 60_000;
/** A failed read is not tried again before a check for this long (the check must not wait on it each time). */
export const RETRY_AFTER_MS = 60_000;

export interface StorageArea {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(key: string | string[]): Promise<void>;
}

export interface DictionaryDeps {
  area: StorageArea;
  api: Pick<ApiClient, "call">;
  store: Pick<TokenStore, "refresh" | "access">;
  now?: () => number;
}

export type ChangeResult = { ok: true; data: { word: string } } | { ok: false; error: { kind: "bad_request"; code: DictionaryProblem } };

interface ServerList {
  words: string[];
  version: number;
}

/** The account's answer: `{ words, version }` with valid words only. Null for anything else. */
export function parseServerList(data: unknown): ServerList | null {
  if (!data || typeof data !== "object") return null;
  const r = data as Record<string, unknown>;
  if (!Array.isArray(r.words) || typeof r.version !== "number" || !Number.isSafeInteger(r.version) || r.version < 0) return null;
  return { words: cleanWords(r.words), version: r.version };
}

const without = (list: readonly string[], word: string) => list.filter((w) => w !== word);

/** `words` with the queued changes applied (removes, then adds), as the account will have them. */
function withPending(words: readonly string[], pending: StoredDictionary["pending"]): string[] {
  return applyListOps(words, pending).words;
}

export function createDictionary(deps: DictionaryDeps) {
  const now = deps.now ?? Date.now;
  let cached: StoredDictionary | null = null;
  let dismissCache: DismissalState | null = null;
  let triedAt = 0;
  // One change at a time: tabs and the options page send changes at once, and each is read-modify-write.
  let chain: Promise<unknown> = Promise.resolve();
  const serial = <T>(fn: () => Promise<T>): Promise<T> => {
    const run = chain.then(fn);
    chain = run.catch(() => undefined);
    return run;
  };

  const signedIn = async () => Boolean((await deps.store.refresh()) || (await deps.store.access()));

  async function load(): Promise<StoredDictionary> {
    if (cached) return cached;
    try {
      cached = parseDictionary((await deps.area.get(DICTIONARY_KEY))[DICTIONARY_KEY]);
    } catch {
      cached = emptyDictionary();
    }
    return cached;
  }

  async function save(d: StoredDictionary): Promise<void> {
    cached = d;
    await deps.area.set({ [DICTIONARY_KEY]: d });
  }

  async function loadDismissals(): Promise<DismissalState> {
    if (dismissCache) return dismissCache;
    try {
      dismissCache = parseDismissals((await deps.area.get(DISMISSALS_KEY))[DISMISSALS_KEY]);
    } catch {
      dismissCache = parseDismissals(null);
    }
    return dismissCache;
  }

  async function saveDismissals(s: DismissalState): Promise<void> {
    dismissCache = s;
    await deps.area.set({ [DISMISSALS_KEY]: s });
  }

  /** Sends the queue (in batches). Stops at the first failure and keeps what was not sent. Inside `serial`. */
  async function flushInner(): Promise<boolean> {
    let d = await load();
    while (d.pending.add.length || d.pending.remove.length) {
      if (!(await signedIn())) return false;
      const add = d.pending.add.slice(0, DICTIONARY_LIMITS.maxOpsPerSync);
      const remove = d.pending.remove.slice(0, DICTIONARY_LIMITS.maxOpsPerSync);
      const body: { add?: string[]; remove?: string[] } = {};
      if (add.length) body.add = add;
      if (remove.length) body.remove = remove;
      const res = await deps.api.call<unknown>(ENDPOINTS.dictionary, "POST", body);
      const rest = { add: d.pending.add.slice(add.length), remove: d.pending.remove.slice(remove.length) };
      if (!res.ok) {
        // A batch the server refused as invalid (422) can never go through: drop it, keep the rest.
        // Any other 4xx (a 404 from a server without the dictionary yet, say) is tried again later,
        // so the words still reach the account.
        if (res.error.kind === "bad_request" && res.error.code === "VALIDATION_ERROR") {
          d = { ...d, pending: rest };
          await save(d);
          continue;
        }
        return false; // signed out, network, rate limit: try again later
      }
      const list = parseServerList(res.data);
      if (!list) return false;
      d = { words: withPending(list.words, rest), version: list.version, pending: rest, syncedAt: now() };
      await save(d);
    }
    return true;
  }

  /** Reads the account's list (after sending the queue). Inside `serial`. */
  async function pullInner(): Promise<void> {
    triedAt = now();
    if (!(await signedIn())) return;
    if (!(await flushInner())) return;
    const res = await deps.api.call<unknown>(ENDPOINTS.dictionary, "GET");
    if (!res.ok) return;
    const list = parseServerList(res.data);
    if (!list) return;
    const d = await load();
    await save({ words: withPending(list.words, d.pending), version: list.version, pending: d.pending, syncedAt: now() });
  }

  /** Sends the queue in the background; the caller does not wait for the account. */
  function flushSoon(): void {
    void serial(flushInner).catch(() => undefined);
  }

  async function change(raw: string, op: "add" | "remove"): Promise<ChangeResult> {
    const check = validateWord(raw);
    if (!check.ok) return { ok: false, error: { kind: "bad_request", code: check.problem } };
    const word = check.word;
    const result = await serial(async (): Promise<ChangeResult> => {
      const d = await load();
      const next = applyListOps(d.words, op === "add" ? { add: [word] } : { remove: [word] });
      const refused = next.rejected[0];
      if (refused) return { ok: false, error: { kind: "bad_request", code: refused.problem } };
      // Signed out the copy is the whole list: on sign-in all of it goes to the account (signedIn below).
      const queue = await signedIn();
      const pending = !queue
        ? d.pending
        : op === "add"
          ? { add: d.pending.add.includes(word) ? d.pending.add : [...d.pending.add, word], remove: without(d.pending.remove, word) }
          : { add: without(d.pending.add, word), remove: d.pending.remove.includes(word) ? d.pending.remove : [...d.pending.remove, word] };
      await save({ ...d, words: next.words, pending });
      return { ok: true, data: { word } };
    });
    if (result.ok) flushSoon();
    return result;
  }

  return {
    /** The list as this device has it now (with changes not yet sent). */
    async words(): Promise<string[]> {
      return (await load()).words;
    },

    add: (word: string) => change(word, "add"),
    remove: (word: string) => change(word, "remove"),

    /**
     * Reads the account's list when signed in: always with `force`, else only when the copy is older
     * than SYNC_TTL_MS (and the last try is older than RETRY_AFTER_MS). Never throws.
     */
    async refresh(force = false): Promise<void> {
      if (!force) {
        const d = await load();
        const t = now();
        if (t - d.syncedAt < SYNC_TTL_MS || t - triedAt < RETRY_AFTER_MS) return;
      }
      await serial(pullInner).catch(() => undefined);
    },

    /** Signed in: the device's words go to the account (union), then the account's list is read. */
    async signedIn(): Promise<void> {
      await serial(async () => {
        const d = await load();
        const add = [...new Set([...d.pending.add, ...d.words])];
        await save({ ...d, version: 0, syncedAt: 0, pending: { add, remove: [] } });
        await pullInner();
      }).catch(() => undefined);
    },

    /** Signed out: the account's words and the dismissal counts leave this browser. */
    async signedOut(): Promise<void> {
      await serial(async () => {
        cached = emptyDictionary();
        dismissCache = parseDismissals(null);
        triedAt = 0;
        await deps.area.remove([DICTIONARY_KEY, DISMISSALS_KEY]);
      }).catch(() => undefined);
    },

    /** A card on `span` was dismissed (or reported wrong) in the text `textKey`. Returns whether to offer adding it now. */
    async noteDismissal(span: string, textKey: string): Promise<WorkerResult<{ offer: boolean }>> {
      return serial(async () => {
        const next = noteDismissalState(await loadDismissals(), span, textKey, now());
        await saveDismissals(next);
        return { ok: true as const, data: { offer: shouldOffer(next, span) } };
      });
    },

    /** The user answered "You often keep X": add it, ask again after more dismissals, or never ask again. */
    async answerOffer(word: string, answer: OfferAnswer): Promise<WorkerResult<{ word: string } | null>> {
      await serial(async () => saveDismissals(answerOfferState(await loadDismissals(), word, answer, now())));
      if (answer !== "add") return { ok: true, data: null };
      return change(word, "add");
    },
  };
}

export type Dictionary = ReturnType<typeof createDictionary>;

/**
 * Harper with the user's words (shared harper-words.ts): before each lint the linter is brought to
 * the current list. One update at a time; a failed update is tried again on the next lint.
 */
export function withUserWords<L extends HarperWordList>(harper: L, words: () => Promise<readonly string[]>) {
  let has: readonly string[] = [];
  let updating: Promise<void> = Promise.resolve();
  const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((w, i) => w === b[i]);
  return async function sync(): Promise<void> {
    const run = updating.then(async () => {
      const want = [...(await words())];
      if (same(want, has)) return;
      await importDictionaryWords(harper, want, has);
      has = want;
    });
    updating = run.catch(() => undefined);
    await run;
  };
}
