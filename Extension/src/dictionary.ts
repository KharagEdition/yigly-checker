// The personal dictionary as the extension stores it (docs/engineering/PERSONAL-DICTIONARY-PLAN.md
// §3.1, §3.4). Two keys in storage.local, written only by the service worker (src/bg/dictionary.ts)
// so tabs never race each other; content scripts and the options page read and watch them. The
// words, what is still to send to the account, and the dismissal counts (device only). No token,
// no user text.
//
// The matcher, the word rules and the dismissal logic are the shared module's (one copy for every app).

import {
  DICTIONARY_LIMITS,
  DISMISSAL_LIMITS,
  emptyDismissals,
  validateWord,
  type DismissalEntry,
  type DismissalState,
  type ListRejection,
} from "../../shared/basic-check/dictionary";
import { num, t, type MessageKey } from "./i18n";
import type { Ask } from "./ui/ask";

export const DICTIONARY_KEY = "dictionary";
export const DISMISSALS_KEY = "dictionary.dismissals";

/** What a card's "You often keep X" answer can be (shared answerOffer). */
export const OFFER_ANSWERS = ["add", "not_now", "never"] as const;
export type OfferAnswer = (typeof OFFER_ANSWERS)[number];

export interface PendingOps {
  add: string[];
  remove: string[];
}

export interface StoredDictionary {
  /** The list, normalised (validateWord), at most DICTIONARY_LIMITS.maxWords (the most any plan allows). */
  words: string[];
  /**
   * The most words the account's plan allows (the server's `limit`): local adds stop there. Until the
   * server has said, and signed out, DICTIONARY_LIMITS.defaultMaxWords. The list may be over it after
   * the plan went down: it keeps every word, only adds are refused.
   */
  limit: number;
  /** The account's version this copy was built on; 0 when never synced. */
  version: number;
  /** Changes made on this device that the account has not got yet (signed in only). */
  pending: PendingOps;
  /** When the copy was last read from the account (ms since the epoch); 0: never. */
  syncedAt: number;
}

export const emptyDictionary = (): StoredDictionary => ({
  words: [],
  limit: DICTIONARY_LIMITS.defaultMaxWords,
  version: 0,
  pending: { add: [], remove: [] },
  syncedAt: 0,
});

/** A plan's word limit from the server or storage: a whole number above 0, else null. */
export function parseLimit(v: unknown): number | null {
  return typeof v === "number" && Number.isSafeInteger(v) && v > 0 ? v : null;
}

/** Valid, normalised, unique words from `raw`, at most `max`. */
export function cleanWords(raw: unknown, max: number = DICTIONARY_LIMITS.maxWords): string[] {
  const out: string[] = [];
  if (!Array.isArray(raw)) return out;
  for (const v of raw) {
    if (out.length >= max) break;
    if (typeof v !== "string") continue;
    const check = validateWord(v);
    if (check.ok && !out.includes(check.word)) out.push(check.word);
  }
  return out;
}

const count = (v: unknown): number => (typeof v === "number" && Number.isSafeInteger(v) && v >= 0 ? v : 0);

/** Reads a stored dictionary, keeping only valid values. */
export function parseDictionary(raw: unknown): StoredDictionary {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const p = r.pending && typeof r.pending === "object" ? (r.pending as Record<string, unknown>) : {};
  return {
    words: cleanWords(r.words),
    // Stored by an older version (no limit): the default until the server says.
    limit: parseLimit(r.limit) ?? DICTIONARY_LIMITS.defaultMaxWords,
    version: count(r.version),
    // A queue longer than the list could ever be is cut: it is the device's own changes.
    pending: { add: cleanWords(p.add), remove: cleanWords(p.remove) },
    syncedAt: count(r.syncedAt),
  };
}

/** Reads stored dismissal counts, keeping only valid entries. */
export function parseDismissals(raw: unknown): DismissalState {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const state = emptyDismissals();
  if (Array.isArray(r.entries)) {
    for (const e of r.entries.slice(0, DISMISSAL_LIMITS.maxEntries)) {
      if (!e || typeof e !== "object") continue;
      const x = e as Record<string, unknown>;
      if (typeof x.word !== "string" || typeof x.lastTextKey !== "string") continue;
      const entry: DismissalEntry = { word: x.word, count: count(x.count), lastTextKey: x.lastTextKey.slice(0, 64), lastSeen: count(x.lastSeen) };
      state.entries.push(entry);
    }
  }
  if (Array.isArray(r.never)) state.never = r.never.filter((w): w is string => typeof w === "string").slice(-DISMISSAL_LIMITS.maxNever);
  return state;
}

/** A field's text key for the dismissal counts: letters, digits, - and _, at most 64 (never the text itself). */
export const TEXT_KEY = /^[A-Za-z0-9_-]{1,64}$/;

/** Why a word was refused, as the options page and the card show it. */
export type DictionaryProblem = ListRejection | "failed";

const PROBLEMS: readonly DictionaryProblem[] = ["empty", "too_long", "has_space", "mixed_script", "unsupported_character", "no_letter", "too_many_syllables", "list_full", "failed"];

/** A problem code from the worker's reply; anything unknown is "failed". */
export function parseProblem(v: unknown): DictionaryProblem {
  return (PROBLEMS as readonly unknown[]).includes(v) ? (v as DictionaryProblem) : "failed";
}

/** The text shown for a refused word, in the UI language; `max` is the account's limit (list_full). */
export function problemText(problem: DictionaryProblem, max: number): string {
  return t(`dict.problem.${problem}` as MessageKey, { max: num(max) });
}

interface StorageAreaLike {
  get(key: string): Promise<Record<string, unknown>>;
}
type ChangeListener = (changes: Record<string, { newValue?: unknown }>, area: string) => void;
interface ChangedLike {
  addListener(cb: ChangeListener): void;
  removeListener(cb: ChangeListener): void;
}

export interface DictionaryView {
  words: string[];
  /** The account's word limit (StoredDictionary.limit). */
  limit: number;
  dismissals: DismissalState;
}

/** The view before anything is read. */
export const emptyDictionaryView = (): DictionaryView => ({ words: [], limit: DICTIONARY_LIMITS.defaultMaxWords, dismissals: emptyDismissals() });

export interface DictionaryReader {
  get(): Promise<DictionaryView>;
  /** Calls `cb` whenever the words or the dismissal counts change; returns the unsubscribe. */
  watch(cb: (v: DictionaryView) => void): () => void;
}

/** What the options page needs: the list to show, and changes through the worker. */
export interface DictionaryAccess {
  reader: DictionaryReader;
  add(word: string): Promise<{ ok: true } | { ok: false; problem: DictionaryProblem }>;
  remove(word: string): Promise<boolean>;
  /** Asks the worker to read the account's list if the copy is old (no answer needed). */
  sync(): void;
}

/** The options page's access, through the worker's named actions (`ask`: src/ui/ask.ts). */
export function createDictionaryAccess(ask: Ask, reader: DictionaryReader): DictionaryAccess {
  return {
    reader,
    async add(word) {
      const res = await ask({ action: "dictionaryAdd", word });
      return res.ok ? { ok: true } : { ok: false, problem: parseProblem(res.error.code) };
    },
    async remove(word) {
      return (await ask({ action: "dictionaryRemove", word })).ok;
    },
    sync() {
      void ask({ action: "dictionarySync" });
    },
  };
}

/** Read-only access for content scripts and pages: the worker is the only writer. */
export function createDictionaryReader(area: StorageAreaLike, changed: ChangedLike, areaName = "local"): DictionaryReader {
  let last: DictionaryView = emptyDictionaryView();
  const get = async (): Promise<DictionaryView> => {
    const [d, s] = await Promise.all([area.get(DICTIONARY_KEY), area.get(DISMISSALS_KEY)]);
    const dict = parseDictionary(d[DICTIONARY_KEY]);
    last = { words: dict.words, limit: dict.limit, dismissals: parseDismissals(s[DISMISSALS_KEY]) };
    return last;
  };
  return {
    get,
    watch(cb) {
      const listener: ChangeListener = (changes, name) => {
        if (name !== areaName) return;
        if (!(DICTIONARY_KEY in changes) && !(DISMISSALS_KEY in changes)) return;
        const dict = DICTIONARY_KEY in changes ? parseDictionary(changes[DICTIONARY_KEY]?.newValue) : null;
        last = {
          words: dict ? dict.words : last.words,
          limit: dict ? dict.limit : last.limit,
          dismissals: DISMISSALS_KEY in changes ? parseDismissals(changes[DISMISSALS_KEY]?.newValue) : last.dismissals,
        };
        cb(last);
      };
      changed.addListener(listener);
      return () => changed.removeListener(listener);
    },
  };
}
