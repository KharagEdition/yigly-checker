"use client";

// ============================================
// The user's personal dictionary on this browser (docs/engineering/PERSONAL-DICTIONARY-PLAN.md §3.1).
//
// The account's list is the truth (GET/POST /v1/user/dictionary); this browser keeps a copy in
// localStorage so the instant check works offline and with no request. Changes are kept as operations
// (`pending`) and sent as add/remove, never as the whole list, so two devices never undo each other.
// A change that could not be sent stays pending and is sent on the next sync.
//
// The list's size limit is the account's plan's (free 100, starter 5,000, premium 50,000): the server
// says it with every answer (`limit`) and this copy keeps it; before that (and signed out) it is Free's.
// Once the copy has a version, sync asks only for what changed since it (`since`); the server answers
// with the changes, or with the whole list when it no longer has them.
//
// Signed out, the list is this device's only (`owner: null`). On sign-in its words are added to the
// account's list (a union; nothing is removed). Sign-out forgets the copy (local-user-data.ts): the
// words are the user's data and the next person on this browser must not get them.
//
// Also here: the "you often keep this word" counts (§3.4). Device only, never sent, cleared on sign-out.
// The words are rendered as React text only (never as HTML).
// ============================================

import { useEffect, useSyncExternalStore } from "react";
// api-client is loaded when a sync runs: local-user-data.ts imports this file (forgetDictionary), and
// must not pull in Firebase with it.
import type { DictionaryList } from "./api-types";
import {
  answerOffer as answerOfferState,
  applyListChanges,
  applyListOps,
  DICTIONARY_LIMITS,
  emptyDismissals,
  noteDismissal as noteDismissalState,
  normalizeWord,
  wordFromSpan,
  type DismissalState,
  type ListRejection,
} from "../../../../shared/basic-check/dictionary";

export const DICTIONARY_KEY = "yigly.dictionary";
export const DISMISSALS_KEY = "yigly.dictionaryOffers";
/** On window focus, the copy is fetched again when older than this. */
export const DICTIONARY_REFRESH_MS = 10 * 60 * 1000;

export interface PendingOps {
  add: string[];
  remove: string[];
}

export interface DictionaryState {
  /** The signed-in user this copy belongs to; null = this device's own list (signed out). */
  owner: string | null;
  words: string[];
  /** The account list's version this copy was built on (0 = never synced). */
  version: number;
  /** Changes not yet confirmed by the server. */
  pending: PendingOps;
  /** When the copy was last synced (ms since the epoch; 0 = never). */
  syncedAt: number;
  /**
   * The most words the list may hold: the server's `limit` for the account's plan, Free's before the
   * server has said (and signed out). After a downgrade the list may hold more; it then takes no new word.
   */
  limit: number;
}

export type { ListRejection };
export interface Rejected {
  word: string;
  problem: ListRejection;
}

const empty = (owner: string | null = null): DictionaryState => ({
  owner,
  words: [],
  version: 0,
  pending: { add: [], remove: [] },
  syncedAt: 0,
  limit: DICTIONARY_LIMITS.defaultMaxWords,
});

/** A limit the server (or a stored copy) gave, or `fallback` when it gave none or not a usable one. */
const limitOr = (v: unknown, fallback: number): number => (typeof v === "number" && Number.isInteger(v) && v > 0 ? Math.min(v, DICTIONARY_LIMITS.maxWords) : fallback);

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

function readState(): DictionaryState {
  try {
    const raw = storage()?.getItem(DICTIONARY_KEY);
    if (!raw) return empty();
    const v = JSON.parse(raw) as Partial<DictionaryState>;
    return {
      owner: typeof v.owner === "string" ? v.owner : null,
      words: strings(v.words).slice(0, DICTIONARY_LIMITS.maxWords),
      version: typeof v.version === "number" ? v.version : 0,
      pending: { add: strings(v.pending?.add), remove: strings(v.pending?.remove) },
      syncedAt: typeof v.syncedAt === "number" ? v.syncedAt : 0,
      limit: limitOr(v.limit, DICTIONARY_LIMITS.defaultMaxWords), // a copy stored before limits: Free's until the next sync
    };
  } catch {
    return empty();
  }
}

function readDismissals(): DismissalState {
  try {
    const raw = storage()?.getItem(DISMISSALS_KEY);
    if (!raw) return emptyDismissals();
    const v = JSON.parse(raw) as Partial<DismissalState>;
    const entries = Array.isArray(v.entries)
      ? v.entries.filter((e) => e && typeof e.word === "string" && typeof e.count === "number" && typeof e.lastTextKey === "string" && typeof e.lastSeen === "number")
      : [];
    return { entries, never: strings(v.never) };
  } catch {
    return emptyDismissals();
  }
}

interface Snapshot {
  dict: DictionaryState;
  offers: DismissalState;
  syncing: boolean;
}

let snap: Snapshot | null = null;
const listeners = new Set<() => void>();

function current(): Snapshot {
  snap ??= { dict: readState(), offers: readDismissals(), syncing: false };
  return snap;
}

function write(key: string, value: unknown) {
  try {
    storage()?.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: the list lasts for this visit */
  }
}

function set(next: Partial<Snapshot>) {
  const prev = current();
  snap = { ...prev, ...next };
  if (next.dict && next.dict !== prev.dict) write(DICTIONARY_KEY, snap.dict);
  if (next.offers && next.offers !== prev.offers) write(DISMISSALS_KEY, snap.offers);
  listeners.forEach((l) => l());
}

/** The words the checks use now: the server's copy with this device's unsent changes already applied. */
export function dictionaryWords(): string[] {
  return current().dict.words;
}

export function dictionaryState(): DictionaryState {
  return current().dict;
}

const without = (list: string[], words: string[]) => list.filter((w) => !words.includes(w));

/**
 * Add words (typed in settings, or a card's word). Applied at once on this device and queued for the
 * account. Returns the words that cannot be added and why (too long, spaces, list full…).
 */
export function addWords(raw: readonly string[]): Rejected[] {
  const d = current().dict;
  const { words, rejected } = applyListOps(d.words, { add: raw }, d.limit);
  const added = without(words, d.words);
  if (added.length) {
    set({ dict: { ...d, words, pending: { add: [...without(d.pending.add, added), ...added], remove: without(d.pending.remove, added) } } });
    void syncDictionary();
  }
  return rejected;
}

/** Remove words. Applied at once on this device and queued for the account. */
export function removeWords(raw: readonly string[]): void {
  const d = current().dict;
  const gone = raw.map(normalizeWord).filter((w) => d.words.includes(w));
  if (!gone.length) return;
  set({ dict: { ...d, words: without(d.words, gone), pending: { add: without(d.pending.add, gone), remove: [...without(d.pending.remove, gone), ...gone] } } });
  void syncDictionary();
}

/** The user dismissed (or reported as wrong) a card on `word` in the text `textKey` (a document id, never the text). */
export function noteDismissal(span: string, textKey: string, now = Date.now()): void {
  const word = wordFromSpan(span); // "Samye's" counts as "Samye"
  if (word) set({ offers: noteDismissalState(current().offers, word, textKey, now) });
}

/** The user's answer to "You often keep X. Add it to your dictionary?". `add` also adds the word. */
export function answerOffer(word: string, answer: "add" | "not_now" | "never", now = Date.now()): Rejected[] {
  set({ offers: answerOfferState(current().offers, word, answer, now) });
  return answer === "add" ? addWords([word]) : [];
}

// ---------- sync ----------

/** The signed-in user (set by useDictionary); null = signed out. */
let account: string | null = null;
let inFlight: Promise<void> | null = null;
let again = false;

/** Takes at most `n` of each kind of change: one request's worth. */
function batchOf(p: PendingOps, n = DICTIONARY_LIMITS.maxOpsPerSync): PendingOps {
  return { add: p.add.slice(0, n), remove: p.remove.slice(0, n) };
}

/** The changes still pending after `sent` was confirmed (changes made meanwhile stay). */
function afterSent(p: PendingOps, sent: PendingOps): PendingOps {
  return { add: p.add.filter((w) => !sent.add.includes(w)), remove: p.remove.filter((w) => !sent.remove.includes(w)) };
}

/** The server's list with this device's unconfirmed changes applied on top (removes first, then adds). */
function onTop(words: string[], p: PendingOps, limit: number): string[] {
  return applyListOps(words, { remove: p.remove, add: p.add }, limit).words;
}

/**
 * The server's list after an answer. A full answer is the list itself. An incremental one is the
 * changes since the version sent, applied to this copy; the adds this call sent that the server refused
 * are dropped too (this device added them already, and the server's change log never mentions them).
 * Applying them to a copy that already has the pending changes is fine: they are set operations, and
 * the pending changes are applied again on top.
 */
function serverWords(copy: string[], result: DictionaryList, sentAdds: string[]): string[] {
  if (result.full !== false && Array.isArray(result.words)) return strings(result.words); // an older server: words = the whole list
  const refused = (result.rejected ?? []).map((r) => normalizeWord(String(r.word))).filter((w) => sentAdds.includes(w));
  return applyListChanges(copy, { add: strings(result.changes?.add), remove: [...strings(result.changes?.remove), ...refused] });
}

async function syncOnce(): Promise<void> {
  const uid = account;
  if (!uid) return;
  let d = current().dict;
  if (d.owner !== uid) {
    // This device's own list (signed out) joins the account's: every word is sent as an add. A copy
    // that belonged to someone else is never sent (sign-out and a switch of account clear it anyway).
    const mine = d.owner === null ? [...new Set([...d.pending.add, ...d.words])] : [];
    d = { ...empty(uid), words: mine, pending: { add: mine, remove: [] } };
    set({ dict: d });
  }
  const { apiClient } = await import("./api-client");
  if (account !== uid) return;
  let result: DictionaryList;
  for (;;) {
    const sent = batchOf(d.pending);
    const hasOps = sent.add.length > 0 || sent.remove.length > 0;
    // Only what changed since this copy's version, once it has one (it is this account's: see above).
    const since = d.owner === uid && d.version > 0 ? d.version : undefined;
    result = hasOps ? await apiClient.updateDictionary(since ? { ...sent, since } : sent) : await apiClient.getDictionary(since);
    if (account !== uid) return; // signed out (or another account) while waiting: drop the answer
    d = current().dict;
    const pending = hasOps ? afterSent(d.pending, sent) : d.pending;
    const limit = limitOr(result.limit, d.limit); // an older server sends none: keep the one known
    const words = onTop(serverWords(d.words, result, hasOps ? sent.add : []), pending, limit);
    d = { owner: uid, words, version: Number(result.version) || 0, pending, syncedAt: Date.now(), limit };
    set({ dict: d });
    if (!hasOps || (!pending.add.length && !pending.remove.length)) break;
  }
}

/**
 * Send this device's changes and fetch the account's list. Signed out: nothing to do. A failure
 * (offline, server error) keeps the changes pending for the next sync. One sync at a time; a call
 * during one runs again after it.
 */
export function syncDictionary(): Promise<void> {
  if (!account) return Promise.resolve();
  if (inFlight) {
    again = true;
    return inFlight;
  }
  set({ syncing: true });
  inFlight = (async () => {
    try {
      do {
        again = false;
        await syncOnce();
      } while (again && account);
    } catch {
      /* kept pending: sent on the next sync (focus, next change, next sign-in) */
    } finally {
      inFlight = null;
      set({ syncing: false });
    }
  })();
  return inFlight;
}

/** Who is signed in (null = nobody). A new account syncs at once (the device's words join its list). */
export function setDictionaryAccount(uid: string | null): Promise<void> {
  const changed = uid !== account;
  account = uid;
  // No reset when uid is null: that is also "auth still loading". Sign-out clears the copy (forgetDictionary).
  return changed || !current().dict.syncedAt ? syncDictionary() : Promise.resolve();
}

/** On window focus: sync when the copy is older than 10 minutes or changes are waiting. */
export function syncIfStale(now = Date.now()): Promise<void> {
  const d = current().dict;
  const waiting = d.pending.add.length > 0 || d.pending.remove.length > 0;
  return waiting || now - d.syncedAt > DICTIONARY_REFRESH_MS ? syncDictionary() : Promise.resolve();
}

/** Forget this browser's copy and the dismissal counts (sign-out, account deletion, another account). */
export function forgetDictionary(): void {
  account = null;
  again = false;
  try {
    storage()?.removeItem(DICTIONARY_KEY);
    storage()?.removeItem(DISMISSALS_KEY);
  } catch {
    /* nothing stored */
  }
  snap = { dict: empty(), offers: emptyDismissals(), syncing: false };
  listeners.forEach((l) => l());
}

/** For tests: read localStorage again on next use. */
export function reloadDictionaryForTests(): void {
  snap = null;
  account = null;
  inFlight = null;
  again = false;
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

const serverSnap: Snapshot = { dict: empty(), offers: emptyDismissals(), syncing: false };

/**
 * The dictionary for a component. `uid` is the signed-in user (null when signed out): the list is
 * synced on load, on sign-in, and on window focus when older than 10 minutes.
 */
export function useDictionary(uid: string | null) {
  const s = useSyncExternalStore(subscribe, current, () => serverSnap);
  useEffect(() => {
    void setDictionaryAccount(uid);
  }, [uid]);
  useEffect(() => {
    const onFocus = () => void syncIfStale();
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onFocus);
    };
  }, []);
  return {
    words: s.dict.words,
    /** The most words the list may hold (the account's plan's; Free's until the server says). */
    limit: s.dict.limit,
    offers: s.offers,
    syncing: s.syncing,
    pending: s.dict.pending.add.length + s.dict.pending.remove.length,
    add: addWords,
    remove: removeWords,
    noteDismissal,
    answerOffer,
  };
}

export type Dictionary = ReturnType<typeof useDictionary>;
