// ============================================
// useReview — checks the document as the user writes.
//
// To keep word usage low:
//   - a paragraph is checked only when it is new or changed: after a pause in typing (PAUSE_MS, the
//     paragraph being typed in too, as in the desktop app), or soon after the user finished a sentence
//     in it or moved to another paragraph;
//   - paragraphs are batched into one request (up to the plan's characters per request);
//   - accepting or dismissing a suggestion never triggers a new check;
//   - results are kept on this device per paragraph text, so reloading the page or
//     reopening a document shows them again without a new check.
// ============================================

import { useCallback, useEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import type { Node as PMNode } from "@tiptap/pm/model";
import type { Transaction } from "@tiptap/pm/state";
import { apiClient, ApiError } from "@/lib/api-client";
import type { Correction, PossibleIssue, ReportedSuggestion } from "@/lib/api-types";
import { languageOf, track, uuid } from "@/lib/analytics";
import type { FeedbackTarget } from "@/lib/feedback";
import { composeAnswer, createWebRulesUploader, EDITOR_FIELD_ID } from "@/lib/rulesUpload";
import { countWords } from "@/lib/words";
import type { IssueType, Severity } from "@/lib/writing-scores";
import { filterAnswer, wordsInText } from "../../../../../shared/basic-check/dictionary";
import type { BasicAnswer } from "../../../../../shared/basic-check/basic";
import type { DeviceAi } from "@/lib/device-ai";
import { DEVICE_MODEL } from "@/lib/device-ai/chrome-model";
import { basicToStored } from "./basic-issues";
import { highlightKey, type DrawnIssue } from "./highlights";

export interface ReviewIssue extends DrawnIssue {
  type: IssueType;
  severity: Severity;
  original: string;
  suggestion: string;
  explanation: string;
  /** A rule is unsure here: shown as a possible issue, never part of "Accept all". */
  possible?: boolean;
  /** From the instant check on this device (grammar rules), not the AI: the AI check replaces it. */
  basic?: boolean;
  /** Possible issue: every replacement offered (the first is `suggestion`); empty = advice only. */
  options?: string[];
  /** The check that found it (absent for results restored from this device). */
  check?: Pick<FeedbackTarget, "requestId" | "model" | "provider" | "language">;
}

export type ReviewStatus = "idle" | "waiting" | "checking";

/**
 * Why a check runs. "button": Check now, every changed paragraph. "pause": PAUSE_MS without typing, every
 * changed paragraph, the one being typed in too (it was left out before, so a single paragraph without a
 * final full stop never got its AI check while the user typed; the desktop app checks it). "leave" and
 * "open": soon after moving to another paragraph or opening a document, the paragraph with the caret only
 * once a sentence in it is finished (it may still be half typed).
 */
export type RunReason = "button" | "pause" | "leave" | "open";
const REASON_RANK: Record<RunReason, number> = { open: 0, leave: 0, pause: 1, button: 2 };

/**
 * Meta set on our own edits (accepting a suggestion). A paragraph the AI had checked stays checked
 * after one; any other paragraph (never checked, or showing instant fixes) still gets its AI check.
 */
export const OWN_EDIT = "yigly-own-edit";
/** How long after the last keystroke the instant check runs (it is free and local). */
const BASIC_PAUSE_MS = 400;
/** Paragraphs the instant check reads per run; the rest are read in the next run, right after. */
export const BASIC_MAX_PER_RUN = 20;
const BASIC_SEEN_MAX = 500;

/** The grammar endpoint's own maximum. */
const ENDPOINT_MAX_CHARS = 5000;
const SEPARATOR = "\n\n";
// 5 s: the instant rules (BASIC_PAUSE_MS) cover the wait, so the AI check runs less often while the user
// is still writing (plan step 7). Leaving a paragraph still checks it soon (LEAVE_MS).
export const PAUSE_MS = 5000;
const LEAVE_MS = 300;
/**
 * The first check after the editor opens a document: soon, as before the 5 s pause. Nothing was typed,
 * and the saved suggestions of already-checked paragraphs are put back by that run.
 */
export const OPEN_MS = 1000;
const MAX_REQUESTS_PER_RUN = 3;
const SENTENCE_END = /[.!?…།༎"'”’)\]]\s*$/;

// ---------- results kept on this device ----------

/** One suggestion, relative to its paragraph. */
export interface Stored {
  type: IssueType;
  s: number;
  e: number;
  o: string;
  r: string;
  x: string;
  /** Possible issue (a rule is unsure): its options. */
  alt?: string[];
}

/**
 * The browser rule for kept AI results (same as lib/ai-result-cache.ts): kept 3 days, tied to the
 * server's meta.cacheVersion, for one signed-in user, cleared on sign-out (lib/local-user-data.ts).
 */
const CACHE_KEY = "yigly.reviewCache.v2";
/** Older format: no owner, no expiry. Removed on sight. */
const OLD_CACHE_KEY = "yigly.reviewCache.v1";
const CACHE_MAX = 400;
export const REVIEW_CACHE_MAX_AGE_MS = 3 * 24 * 3600 * 1000;

/** A paragraph's kept suggestions and when they were checked. */
interface CacheEntry {
  at: number;
  items: Stored[];
}

interface ReviewCache {
  /** The server's cacheVersion when these were checked (null until a result says). */
  version: string | null;
  entries: Map<string, CacheEntry>;
}

/** Short, stable key for a paragraph's text (cyrb53). */
function hash(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36) + text.length.toString(36);
}

/** This user's kept results that are less than 3 days old; another user's copy is never read. */
export function loadCache(uid: string | null, now = Date.now()): ReviewCache {
  const empty: ReviewCache = { version: null, entries: new Map() };
  try {
    localStorage.removeItem(OLD_CACHE_KEY);
    if (!uid) return empty;
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return empty;
    const saved = JSON.parse(raw) as { u?: string; v?: string | null; e?: [string, CacheEntry][] };
    if (saved.u !== uid || !Array.isArray(saved.e)) return empty;
    return { version: saved.v ?? null, entries: new Map(saved.e.filter(([, entry]) => now - entry.at <= REVIEW_CACHE_MAX_AGE_MS)) };
  } catch {
    return empty;
  }
}

function saveCache(uid: string | null, cache: ReviewCache) {
  if (!uid) return;
  try {
    const e = [...cache.entries.entries()].slice(-CACHE_MAX);
    localStorage.setItem(CACHE_KEY, JSON.stringify({ u: uid, v: cache.version, e }));
  } catch {
    /* storage full or unavailable: results last for this visit */
  }
}

/** A result from a newer server version (prompt, model, rules) makes the kept ones stale. */
function noteVersion(cache: ReviewCache, version: string | undefined) {
  if (!version || version === cache.version) return;
  cache.entries.clear();
  cache.version = version;
}

/**
 * The suggestions of a paragraph that do not touch a word of the user's dictionary (plan §3.2, shared
 * filterAnswer). Run on every answer before it is shown: fresh, kept on this device (it may predate the
 * word) and instant. `text` is the paragraph; offsets in `items` are relative to it.
 */
export function withoutDictionaryWords(text: string, items: Stored[], words: readonly string[]): Stored[] {
  if (!words.length || !items.length) return items;
  const kept = filterAnswer(
    text,
    {
      corrections: items.filter((st) => !st.alt).map((st) => ({ start_index: st.s, end_index: st.e, replacement: st.r, st })),
      possibleIssues: items.filter((st) => st.alt).map((st) => ({ start_index: st.s, end_index: st.e, options: st.alt, st })),
    },
    words,
  );
  const ok = new Set([...kept.corrections, ...(kept.possibleIssues ?? [])].map((x) => x.st));
  return items.filter((st) => ok.has(st));
}

/** Kept suggestions for this paragraph text, if still fresh. */
function cached(cache: ReviewCache, text: string, now = Date.now()): Stored[] | null {
  const entry = cache.entries.get(hash(text));
  if (!entry || now - entry.at > REVIEW_CACHE_MAX_AGE_MS) return null;
  return entry.items;
}

// ---------- document helpers ----------

export interface Block {
  text: string;
  pos: number;
  node: PMNode;
}

/**
 * Text of an inline leaf node: a line break (Shift+Enter) is "\n", as in editor.getText() and in the
 * text the other panels send. Without it the words on both sides of a line break were glued together.
 */
export function leafText(node: PMNode): string {
  return node.type.name === "hardBreak" ? "\n" : "";
}

/** A textblock's text, line breaks included. */
export function blockText(node: PMNode): string {
  return node.textBetween(0, node.content.size, undefined, leafText);
}

/** Characters a child of a textblock adds to blockText(). */
function unitLength(child: PMNode): number {
  return child.isText ? child.text!.length : leafText(child).length;
}

export function blocks(doc: PMNode): Block[] {
  const out: Block[] = [];
  doc.descendants((node, pos) => {
    if (node.isTextblock) {
      out.push({ text: blockText(node), pos, node });
      return false;
    }
    return true;
  });
  return out;
}

/** Document position of a character offset inside a textblock (line breaks count as one character). */
export function posAt(block: Block, offset: number): number {
  let acc = 0;
  let result = block.pos + 1 + block.node.content.size;
  let found = false;
  block.node.forEach((child, childOffset) => {
    if (found) return;
    const len = unitLength(child);
    if (len && offset <= acc + len) {
      result = block.pos + 1 + childOffset + Math.min(offset - acc, child.nodeSize);
      found = true;
    }
    acc += len;
  });
  return result;
}

/** Character offset inside a textblock of a document position. */
export function offsetAt(block: Block, pos: number): number {
  let acc = 0;
  let result = 0;
  block.node.forEach((child, childOffset) => {
    const len = unitLength(child);
    if (!len) return;
    const start = block.pos + 1 + childOffset;
    if (pos >= start && pos <= start + child.nodeSize) result = acc + Math.min(pos - start, len);
    acc += len;
  });
  return result;
}

const SEVERITY: Record<IssueType, Severity> = {
  spelling: "medium",
  grammar: "medium",
  honorific: "medium",
  punctuation: "low",
  word_choice: "low",
};

function signature(c: { type: string; original: string; suggestion: string }): string {
  return `${c.type}|${c.original}|${c.suggestion}`;
}

/** Paragraph texts grouped into requests of at most `limit` characters (joined by SEPARATOR). */
function toBatches(texts: string[], limit: number): string[][] {
  const batches: string[][] = [];
  for (const text of texts) {
    const last = batches[batches.length - 1];
    const size = last ? last.join(SEPARATOR).length + SEPARATOR.length + text.length : Infinity;
    if (last && size <= limit) last.push(text);
    else batches.push([text]);
  }
  return batches;
}

/**
 * True for a misspelt English word the instant check found (a possible issue) that no AI suggestion in
 * `ai` is about: it stays when the AI answers, which often skips obvious misspellings. An AI suggestion
 * is about it when they overlap, or it adds letters at an end of it. Same rule as the extension and the
 * desktop app (Extension/src/core/session.ts isRuleSpelling).
 */
function keptSpelling(i: ReviewIssue, ai: ReviewIssue[]): boolean {
  if (!i.basic || !i.possible || i.type !== "spelling" || /[\u0F00-\u0FFF]/.test(i.original)) return false;
  return !ai.some((a) => (a.from < i.to && i.from < a.to) || (a.from === a.to && (a.from === i.from || a.from === i.to) && /\p{L}/u.test(a.suggestion)));
}

let nextId = 0;

function toIssue(block: Block, st: Stored, check?: ReviewIssue["check"], basic?: boolean): ReviewIssue {
  return {
    check,
    basic: basic || undefined,
    id: `i${++nextId}`,
    from: posAt(block, st.s),
    to: posAt(block, st.e),
    kind: st.type === "word_choice" || st.alt ? "clarity" : "correctness",
    possible: st.alt ? true : undefined,
    options: st.alt,
    type: st.type,
    severity: SEVERITY[st.type] ?? "medium",
    original: st.o,
    suggestion: st.r,
    explanation: st.x,
  };
}

/**
 * Puts suggestions in the text in one transaction: from the end of the document backwards so earlier
 * positions stay valid, skipping one that overlaps one already applied. Marks the edit as Yigly's own
 * (OWN_EDIT) so it is not checked again. The one apply path for Review and for selection assist's Fix.
 * Returns the suggestions applied.
 */
export function applyIssues<T extends Pick<ReviewIssue, "from" | "to" | "suggestion">>(tr: Transaction, issues: T[]): T[] {
  const chosen = [...issues].sort((a, b) => b.from - a.from);
  const applied: T[] = [];
  let lastStart = Infinity;
  for (const i of chosen) {
    if (i.to > lastStart) continue; // overlaps one already applied; skip
    if (i.suggestion) tr.insertText(i.suggestion, i.from, i.to);
    else tr.delete(i.from, i.to);
    lastStart = i.from;
    applied.push(i);
  }
  if (applied.length) tr.setMeta(OWN_EDIT, applied[applied.length - 1].from);
  return applied;
}

export interface ReviewOptions {
  /** Characters per request for the user's plan; null = no plan cap. */
  maxChars: number | null;
  /** Called with the words a request was charged. */
  onCharged: (words: number) => void;
  /** Called after a run that sent requests (to refresh the quota). */
  onRunFinished: () => void;
  /** The AI check may run (false: the plan's words are used up). The instant rules run either way. */
  enabled: boolean;
  /** Check by itself while typing (the "Check while I type" preference). Check now always works. */
  auto: boolean;
  /** Message for unexpected failures, in the interface language. */
  failedMessage: string;
  /** The signed-in user: kept results are stored for this user only (null = not kept). */
  uid: string | null;
  /**
   * The user's personal dictionary. No suggestion that changes one of these words is shown; those in
   * a request's text are sent with it (`dictionary`), the instant check gets them all (on the device).
   */
  words?: readonly string[];
  /**
   * The on-device AI check (lib/device-ai, behind NEXT_PUBLIC_DEVICE_AI): English requests go to it first;
   * it answers null when it cannot (no model, Tibetan, too long, an error) and the server is asked. Its
   * checks use no words; what it was asked and answered is sent to the server for analytics (and
   * training with consent). Absent: the server only, as before.
   */
  deviceAi?: DeviceAi | null;
}

/**
 * The AI's suggestions still shown, as text for feedback on the check. Instant (rules) suggestions are
 * left out: they are not the AI's output.
 */
export function pendingOutputText(issues: ReviewIssue[]): string {
  return issues.filter((i) => !i.basic).map((i) => `${i.type}: "${i.original}" → "${i.suggestion}"`).join("\n") || "(no suggestions)";
}

/** Analytics props of a suggestion: `source: "rules"` marks one from the instant check, not the AI. */
function suggestionProps(i: ReviewIssue) {
  return { type: i.type, language: i.check?.language ?? languageOf(i.original + i.suggestion), ...(i.basic ? { source: "rules" } : {}) };
}

/** What the user saw for a check, as text for a reviewer: one line per suggestion. */
function describeCorrections(corrections: Correction[]): string {
  const real = corrections.filter((c) => c.original !== c.replacement);
  if (!real.length) return "(no suggestions)";
  return real.map((c) => `${c.error_type}: "${c.original}" → "${c.replacement}"${c.explanation ? ` — ${c.explanation}` : ""}`).join("\n");
}

export function useReview(editor: Editor | null, options: ReviewOptions) {
  const [issues, setIssues] = useState<ReviewIssue[]>([]);
  /** The issues of the last render, for code that runs after an await (applyResult). */
  const issuesNow = useRef(issues);
  issuesNow.current = issues;
  const [activeId, setActiveId] = useState<string | null>(null);
  const [status, setStatus] = useState<ReviewStatus>("idle");
  const [error, setError] = useState<ApiError | null>(null);
  const [tooLong, setTooLong] = useState(0);
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);
  /** The last run got the server's rules answer (the AI was down) for some paragraphs: they show basic fixes only. */
  const [aiUnavailable, setAiUnavailable] = useState(false);
  /**
   * When AI is back (ISO) if the rules answered because Premium's fair-use limit is reached (owner's
   * request 2026-11-26: say so with the time, not "AI unavailable"). Null otherwise.
   */
  const [aiBackAt, setAiBackAt] = useState<string | null>(null);
  /** The last check that went to the server: what the thumbs under the summary rate. */
  const [lastCheck, setLastCheck] = useState<FeedbackTarget | null>(null);

  const checked = useRef(new Set<string>());
  /** Suggestions the user accepted or dismissed in this document (for a full report on the check). */
  const history = useRef<ReportedSuggestion[]>([]);
  const dismissed = useRef(new Set<string>());
  const cache = useRef<ReviewCache | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const persistTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const running = useRef(false);
  /** A run was asked for while one was in flight: run again when it ends, for the strongest reason asked. */
  const rerun = useRef<RunReason | null>(null);
  /** The plan's characters per request as last reported by the server (413 details.maxChars). */
  const serverMax = useRef<number | null>(null);
  const stopped = useRef(false);
  /** Paragraph texts the instant check has already read (it reads each text once). */
  const basicSeen = useRef(new Set<string>());
  const basicSeq = useRef(0);
  const lastBlock = useRef<number | null>(null);
  const opts = useRef(options);
  opts.current = options;
  const words = () => opts.current.words ?? [];
  /**
   * Rules results upload (lib/rulesUpload.ts): the instant check's answers per paragraph text, and the
   * uploader that sends the document's final rules-read text once it settles (signed in and online only).
   */
  const rulesRead = useRef(new Map<string, BasicAnswer>());
  const uploader = useRef<ReturnType<typeof createWebRulesUploader> | null>(null);
  uploader.current ??= createWebRulesUploader({ isSignedIn: () => !!opts.current.uid });
  const settleRules = (trigger: "blur" | "ai_check" | "accept" | "close") => void uploader.current!.settle(EDITOR_FIELD_ID, trigger);

  const getCache = () => (cache.current ??= loadCache(opts.current.uid));
  const persist = () => {
    if (cache.current) saveCache(opts.current.uid, cache.current);
  };

  // Keep issues on the right words while the user types; drop the ones whose text changed.
  useEffect(() => {
    if (!editor) return;
    const onTx = ({ transaction: tr }: { transaction: Transaction }) => {
      if (!tr.docChanged) return;
      // Our own edit (an accepted fix) is not a reason to check again, but only where the AI had read the
      // paragraph: a paragraph stays AI-checked only if its text before the edit was checked. One that
      // was never checked, or shows instant fixes (the AI has not read it), still gets its AI check.
      if (tr.getMeta(OWN_EDIT) !== undefined) {
        tr.before.descendants((node, pos) => {
          if (!node.isTextblock) return true;
          if (checked.current.has(blockText(node))) {
            const mapped = tr.mapping.mapResult(pos, 1);
            const after = mapped.deleted ? null : tr.doc.nodeAt(mapped.pos);
            if (after?.isTextblock) checked.current.add(blockText(after));
          }
          return false;
        });
      }
      setIssues((prev) =>
        prev
          .map((i) => ({ ...i, from: tr.mapping.map(i.from, -1), to: tr.mapping.map(i.to, 1) }))
          .filter((i) => i.to >= i.from && tr.doc.textBetween(i.from, i.to, "\n", leafText) === i.original),
      );
    };
    editor.on("transaction", onTx);
    return () => {
      editor.off("transaction", onTx);
    };
  }, [editor]);

  // Draw the underlines, and remember each checked paragraph's current suggestions.
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    editor.view.dispatch(editor.state.tr.setMeta(highlightKey, { issues, activeId }).setMeta("addToHistory", false));

    if (persistTimer.current) clearTimeout(persistTimer.current);
    persistTimer.current = setTimeout(() => {
      if (editor.isDestroyed) return;
      const c = getCache();
      for (const b of blocks(editor.state.doc)) {
        if (!b.text.trim() || !checked.current.has(b.text)) continue;
        const end = b.pos + b.node.nodeSize;
        // Instant (rules) suggestions are never saved as the AI's answer.
        const mine = issues.filter((i) => !i.basic && i.from > b.pos && i.to < end);
        const key = hash(b.text);
        const at = c.entries.get(key)?.at ?? Date.now(); // expiry counts from the check, not from this save
        c.entries.delete(key); // re-insert so recently used paragraphs are kept longest
        c.entries.set(key, {
          at,
          // A possible issue keeps its options (`alt`), or it comes back as a normal fix after a reload.
          items: mine.map((i) => ({ type: i.type, s: offsetAt(b, i.from), e: offsetAt(b, i.to), o: i.original, r: i.suggestion, x: i.explanation, ...(i.possible ? { alt: i.options ?? [] } : {}) })),
        });
      }
      persist();
    }, 500);
  }, [editor, issues, activeId]);

  const run = useCallback(
    async (reason: RunReason) => {
      const force = reason === "button";
      if (!editor || !opts.current.enabled) return;
      if (running.current) {
        // Asked again while a check is in flight (Check now, or edits during the request): run once more
        // when it ends, so nothing typed meanwhile is left unchecked.
        const was = rerun.current;
        rerun.current = was && REASON_RANK[was] >= REASON_RANK[reason] ? was : reason;
        return;
      }
      if (stopped.current && !force) return;
      let limit = Math.min(opts.current.maxChars ?? ENDPOINT_MAX_CHARS, serverMax.current ?? ENDPOINT_MAX_CHARS, ENDPOINT_MAX_CHARS);
      const { from: cursor } = editor.state.selection;
      const c = getCache();

      let skippedLong = 0;
      const restored: ReviewIssue[] = [];
      const restoredBlocks: Block[] = [];
      const pending = blocks(editor.state.doc).filter((b) => {
        const text = b.text;
        if (!text.trim() || checked.current.has(text)) return false;
        const saved = cached(c, text);
        if (saved) {
          // Checked before (on this device): show the saved suggestions, no request.
          checked.current.add(text);
          restoredBlocks.push(b);
          // The kept answer may predate a word the user added since: filtered like a fresh one.
          for (const st of withoutDictionaryWords(text, saved, words())) if (!dismissed.current.has(signature({ type: st.type, original: st.o, suggestion: st.r }))) restored.push(toIssue(b, st));
          return false;
        }
        if (text.length > limit) {
          skippedLong++;
          return false;
        }
        const inBlock = cursor > b.pos && cursor <= b.pos + b.node.nodeSize - 1;
        return force || reason === "pause" || !inBlock || SENTENCE_END.test(text);
      });
      setTooLong(skippedLong);
      if (restoredBlocks.length) {
        // The AI's saved answer replaces any instant-check suggestions in the same paragraphs, also when
        // it had no suggestions at all (as a fresh answer with none does).
        const inRestored = (i: ReviewIssue) => restoredBlocks.some((b) => i.from > b.pos && i.to < b.pos + b.node.nodeSize);
        setIssues((prev) => [...prev.filter((i) => !(i.basic && inRestored(i)) || keptSpelling(i, restored)), ...restored].sort((a, b) => a.from - b.from));
        setCheckedAt((d) => d ?? new Date());
      }
      if (!pending.length) {
        setStatus("idle");
        return;
      }

      // An AI check of this text starts: what the rules read is final now (sent once, if signed in and online).
      settleRules("ai_check");
      let queue = toBatches(pending.map((b) => b.text), limit);

      running.current = true;
      setStatus("checking");
      setError(null);
      const allText = queue.slice(0, MAX_REQUESTS_PER_RUN).map((b) => b.join(SEPARATOR)).join(SEPARATOR);
      track("check_requested", { trigger: force ? "button" : "auto", language: languageOf(allText), text_chars: allText.length });
      let sent = 0;
      let shown = 0;
      /** Requests the AI answered (on the server or this device), and requests answered by the server's rules (the AI was down). */
      let aiAnswered = 0;
      let fallbacks = 0;
      let backAt: string | null = null;
      let language = "";
      const inputs: string[] = [];
      const outputs: string[] = [];
      let last: FeedbackTarget | null = null;
      try {
        let requests = 0;
        while (queue.length && requests < MAX_REQUESTS_PER_RUN) {
          const batch = queue.shift()!;
          const text = batch.join(SEPARATOR);
          requests++;
          // English on this device's model first (no words used); null: the server answers as before.
          const device = opts.current.deviceAi;
          const local = device && languageOf(text) === "en" ? await device.check(text).catch(() => null) : null;
          if (local) {
            const check = { requestId: uuid(), model: DEVICE_MODEL, provider: "device", language: "en" };
            shown += applyResult(editor, batch, text, local.corrections, check, [], undefined, false, true);
            aiAnswered++;
            batch.forEach((t) => checked.current.add(t));
            device!.record(text, local, reason);
            continue;
          }
          let result: Awaited<ReturnType<typeof apiClient.checkGrammar>>;
          try {
            // Whole paragraphs: when the AI is down the server may answer with its rules (fallback).
            // Only the dictionary words that occur in this text go with it (none: the field is left out,
            // so the request, and the browser's kept answer for it, are as before).
            const dictionary = wordsInText(text, words());
            result = await apiClient.checkGrammar({ text, language: "auto", allowRulesFallback: true, ...(dictionary.length ? { dictionary } : {}) });
          } catch (e) {
            // The plan allows fewer characters than we assumed (the quota had not loaded yet):
            // batch again under the server's limit instead of stopping.
            const max = e instanceof ApiError && e.code === "TEXT_TOO_LONG_FOR_PLAN" ? Number(e.details?.maxChars) : NaN;
            if (Number.isFinite(max) && max > 0 && max < limit) {
              limit = max;
              serverMax.current = max;
              const rest = [batch, ...queue].flat();
              const fits = rest.filter((t) => t.length <= limit);
              skippedLong += rest.length - fits.length;
              setTooLong(skippedLong);
              queue = toBatches(fits, limit);
              requests--; // refused before any work: does not count
              continue;
            }
            throw e;
          }
          sent++;
          // The AI was down and the server answered with its rules: shown like the instant check,
          // not saved, not charged (the server refunded the words), and the paragraphs stay unchecked.
          const fallback = result.fallback === "rules";
          if (!result.fromDevice && !fallback) opts.current.onCharged(countWords(text).billable);
          language = result.language || language;
          const check = { requestId: result.requestId, model: result.meta?.model, provider: result.meta?.provider, language: result.language };
          shown += applyResult(editor, batch, text, result.corrections, check, result.possibleIssues ?? [], result.meta?.cacheVersion, fallback);
          if (fallback) {
            fallbacks++;
            if (result.fairUse?.limited && result.fairUse.resetAt) backAt = result.fairUse.resetAt;
            continue;
          }
          aiAnswered++;
          batch.forEach((t) => checked.current.add(t));
          inputs.push(text);
          outputs.push(describeCorrections(result.corrections));
          // A run of several requests is rated as one result; the last request's id joins it to the server's record.
          last = { feature: "grammar", ...check, inputText: inputs.join(SEPARATOR), outputText: outputs.join("\n") };
        }
        // Only an AI answer makes the text "checked": a run answered only by the rules is not.
        if (aiAnswered) setCheckedAt(new Date());
        if (shown) track("suggestion_shown", { count: shown, language: language || languageOf(allText) });
      } catch (e) {
        const err = e instanceof ApiError ? e : new ApiError(opts.current.failedMessage, "ERROR", 0);
        setError(err);
        // Out of words or not allowed: stop checking automatically until the user asks.
        if (["WORD_LIMIT_REACHED", "TOKEN_QUOTA_EXCEEDED", "TEXT_TOO_LONG_FOR_PLAN"].includes(err.code)) {
          stopped.current = true;
        }
      } finally {
        running.current = false;
        setStatus("idle");
        if (sent) {
          setAiUnavailable(fallbacks > 0);
          setAiBackAt(fallbacks > 0 ? backAt : null);
        }
        if (last) setLastCheck(last);
        if (sent) opts.current.onRunFinished();
        const again = rerun.current;
        rerun.current = null;
        if (again) void runRef.current(again);
      }
    },
    // applyResult only uses refs and state setters, so it can't go stale.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [editor],
  );
  const runRef = useRef(run);
  runRef.current = run;

  /** Shows a request's suggestions; returns how many it put on screen. */
  function applyResult(ed: Editor, batch: string[], text: string, corrections: Correction[], check: ReviewIssue["check"], possible: PossibleIssue[] = [], version?: string, rulesOnly = false, untrimmed = false): number {
    // A possible issue is drawn like a correction whose replacement is its first option (or the text itself
    // when it is advice only); `alt` marks it and carries every option.
    const items: Array<Correction & { alt?: string[] }> = [
      ...corrections,
      ...possible.map((p) => ({ error_type: p.error_type, original: p.original, replacement: p.options[0] ?? p.original, start_index: p.start_index, end_index: p.end_index, explanation: p.explanation, confidence: 0.5, alt: p.options })),
    ];
    // The API trims the text; its offsets are relative to the trimmed text.
    // (`untrimmed`: the device model's offsets are relative to the text as it is.)
    const lead = untrimmed ? 0 : text.length - text.trimStart().length;
    const starts: number[] = [];
    let acc = 0;
    for (const t of batch) {
      starts.push(acc);
      acc += t.length + SEPARATOR.length;
    }

    const current = blocks(ed.state.doc);
    const used = new Set<number>();
    const found: ReviewIssue[] = [];
    /** Every suggestion of the answer, dismissed ones too. */
    const answered: ReviewIssue[] = [];
    const c = getCache();
    if (!rulesOnly) noteVersion(c, version);
    const now = Date.now();

    batch.forEach((paraText, i) => {
      const segStart = starts[i];
      const segEnd = segStart + paraText.length;
      const stored: Stored[] = [];

      for (const corr of items) {
        let s = corr.start_index + lead;
        let e = corr.end_index + lead;
        if (s < segStart || e > segEnd) continue;
        s -= segStart;
        e -= segStart;
        if (paraText.slice(s, e) !== corr.original) {
          const at = corr.original ? paraText.indexOf(corr.original) : -1;
          if (at < 0) continue;
          s = at;
          e = at + corr.original.length;
        }
        if (corr.original === corr.replacement && !corr.alt) continue;
        stored.push({ type: (corr.error_type ?? "grammar") as IssueType, s, e, o: corr.original, r: corr.replacement, x: corr.explanation, ...(corr.alt ? { alt: corr.alt } : {}) });
      }
      if (!rulesOnly) {
        c.entries.delete(hash(paraText));
        c.entries.set(hash(paraText), { at: now, items: stored });
      }

      const bi = current.findIndex((b, idx) => !used.has(idx) && b.text === paraText);
      if (bi < 0) return; // edited while we were checking; it will be checked again
      used.add(bi);
      // The server filters too; this is the guarantee for every answer shown (a word added meanwhile).
      for (const st of withoutDictionaryWords(paraText, stored, words())) {
        answered.push(toIssue(current[bi], st));
        if (dismissed.current.has(signature({ type: st.type, original: st.o, suggestion: st.r }))) continue;
        found.push(rulesOnly ? toIssue(current[bi], st, undefined, true) : toIssue(current[bi], st, check));
      }
    });
    if (!rulesOnly) persist();

    if (rulesOnly) {
      // The AI was down: the suggestions already shown stay (the instant check's may be English fixes
      // the server's rules did not make), and only the server's fixes on other words are added.
      const overlaps = (list: ReviewIssue[]) => (f: ReviewIssue) => list.some((i) => f.from < i.to && i.from < f.to);
      const fresh = found.filter((f) => !overlaps(issuesNow.current)(f));
      setIssues((prev) => [...prev, ...fresh.filter((f) => !overlaps(prev)(f))].sort((a, b) => a.from - b.from));
      return fresh.length;
    }
    const covered = (pos: number) => batch.some((t) => current.find((b) => b.text === t && pos > b.pos && pos < b.pos + b.node.nodeSize));
    setIssues((prev) => [...prev.filter((i) => !covered(i.from) || keptSpelling(i, answered)), ...found].sort((a, b) => a.from - b.from));
    return found.length;
  }

  // Schedule checks: after a pause in typing, and soon after leaving a paragraph.
  useEffect(() => {
    if (!editor) return;
    const schedule = (ms: number, reason: RunReason) => {
      if (!opts.current.auto) return;
      if (timer.current) clearTimeout(timer.current);
      setStatus((s) => (s === "checking" ? s : "waiting"));
      timer.current = setTimeout(() => run(reason), ms);
    };
    const onUpdate = () => schedule(PAUSE_MS, "pause");
    const onSelection = () => {
      const $from = editor.state.selection.$from;
      const blockStart = $from.depth ? $from.before($from.depth) : 0;
      if (lastBlock.current !== null && lastBlock.current !== blockStart) schedule(LEAVE_MS, "leave");
      lastBlock.current = blockStart;
    };
    editor.on("update", onUpdate);
    editor.on("selectionUpdate", onSelection);
    schedule(OPEN_MS, "open");
    return () => {
      editor.off("update", onUpdate);
      editor.off("selectionUpdate", onSelection);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [editor, run]);

  // The instant check: after a short pause, English and Tibetan grammar rules read each new or changed
  // paragraph on this device (no request, no words used). The AI check replaces them for the paragraph.
  // It uses no words, so it goes on when the plan's words are used up (`enabled` stops the AI check only).
  useEffect(() => {
    if (!editor) return;
    const seq = basicSeq;
    let timer: ReturnType<typeof setTimeout> | null = null;
    /** The document's rules-read text now, to the uploader (it sends only once the text settles). */
    const noteRules = () => {
      if (editor.isDestroyed) return;
      const answer = composeAnswer(blocks(editor.state.doc).map((b) => b.text), rulesRead.current);
      if (answer) uploader.current!.update(EDITOR_FIELD_ID, answer.original, answer);
    };
    const runBasic = async () => {
      if (editor.isDestroyed || !opts.current.auto) return;
      const seq = ++basicSeq.current;
      const unseen = blocks(editor.state.doc).filter((b) => b.text.trim() && !checked.current.has(b.text) && !basicSeen.current.has(b.text));
      const texts = [...new Set(unseen.map((b) => b.text))];
      if (!texts.length) {
        noteRules(); // e.g. a paragraph deleted: the pending text follows the document
        return;
      }
      // Loaded on first use: the Tibetan engine and the word lists are not in the page's first download.
      let lib: typeof import("@/lib/basic-check");
      try {
        lib = await import("@/lib/basic-check");
      } catch {
        return; // the chunk did not load (offline); the AI check still works
      }
      let read = 0;
      for (const text of texts.slice(0, BASIC_MAX_PER_RUN)) {
        let answer;
        try {
          answer = await lib.basicCheckText(text, words());
        } catch {
          continue; // Harper could not load (offline on a first visit): read again after its back-off. The AI check still works.
        }
        if (editor.isDestroyed || seq !== basicSeq.current) return; // a newer pause supersedes this run
        read++;
        if (basicSeen.current.size >= BASIC_SEEN_MAX) basicSeen.current.clear();
        // Mixed text whose English Harper could not read: its Tibetan results are shown, and it is read again later.
        if (!answer.englishSkipped) {
          basicSeen.current.add(text);
          // Only a complete reading is uploaded (englishSkipped: read again later).
          if (rulesRead.current.size >= BASIC_SEEN_MAX) rulesRead.current.delete(rulesRead.current.keys().next().value as string);
          rulesRead.current.set(text, answer);
        }
        if (checked.current.has(text)) continue; // AI-checked while the rules ran
        // Every paragraph with this text now (they may have moved or been edited while the rules ran):
        // two paragraphs with the same text both get the suggestions.
        const targets = blocks(editor.state.doc).filter((x) => x.text === text);
        if (!targets.length) continue;
        // Filtered again: a word may have been added while the rules ran.
        const stored = withoutDictionaryWords(text, basicToStored(text, answer), words()).filter((st) => !dismissed.current.has(signature({ type: st.type, original: st.o, suggestion: st.r })));
        const fresh = targets.flatMap((t) => stored.map((st) => toIssue(t, st, undefined, true)));
        const inTargets = (i: ReviewIssue) => targets.some((t) => i.from > t.pos && i.to < t.pos + t.node.nodeSize);
        setIssues((prev) => {
          // An AI suggestion still shown on the same words wins: no second card for one mistake.
          const ai = prev.filter((i) => !i.basic);
          const kept = fresh.filter((f) => !ai.some((i) => f.from < i.to && i.from < f.to));
          return [...prev.filter((i) => !(i.basic && inTargets(i))), ...kept].sort((a, c) => a.from - c.from);
        });
      }
      if (seq === basicSeq.current) noteRules();
      // More paragraphs than one run reads: read the next ones right after (not if nothing could be read).
      if (texts.length > BASIC_MAX_PER_RUN && read > 0 && seq === basicSeq.current) schedule();
    };
    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void runBasic(), BASIC_PAUSE_MS);
    };
    const warm = () => {
      if (opts.current.auto) void import("@/lib/basic-check").then((lib) => lib.warmUpBasicCheck(), () => undefined);
    };
    editor.on("update", schedule);
    editor.on("focus", warm);
    schedule();
    return () => {
      editor.off("update", schedule);
      editor.off("focus", warm);
      if (timer) clearTimeout(timer);
      seq.current++;
    };
  }, [editor]);

  // The rules-read text is final when the editor loses focus or the page is hidden or closed.
  useEffect(() => {
    if (!editor) return;
    const up = uploader.current!;
    const onBlur = () => void up.settle(EDITOR_FIELD_ID, "blur");
    const onHide = () => void up.settleAll("close");
    const onVisibility = () => {
      if (document.visibilityState === "hidden") onHide();
    };
    editor.on("blur", onBlur);
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      editor.off("blur", onBlur);
      window.removeEventListener("pagehide", onHide);
      document.removeEventListener("visibilitychange", onVisibility);
      onHide(); // the editor goes away (another page in the app)
    };
  }, [editor]);

  // Signed out or another user: nothing pending or remembered from the previous session is sent.
  const uid = options.uid;
  const lastUid = useRef(uid);
  useEffect(() => {
    if (lastUid.current === uid) return;
    const previous = lastUid.current;
    lastUid.current = uid;
    uploader.current!.forget();
    // Not when the page's first sign-in arrives (null -> user): the queue of this user's offline checks
    // from an earlier visit must survive it (the queue never sends another account's items anyway).
    if (previous !== null) opts.current.deviceAi?.forget();
    rulesRead.current.clear();
  }, [uid]);

  const accept = useCallback(
    (id: string, choice?: string) => {
      const issue = issues.find((i) => i.id === id);
      if (!editor || !issue) return;
      settleRules("accept"); // the text the rules read, before the fix changes it
      track("suggestion_accepted", suggestionProps(issue));
      const { from, to } = issue;
      // A possible issue offers several replacements; `choice` is the one picked.
      const suggestion = choice ?? issue.suggestion;
      editor
        .chain()
        .command(({ tr }) => {
          applyIssues(tr, [{ from, to, suggestion }]);
          return true;
        })
        .run();
      // The report on the AI check lists the AI's suggestions only.
      if (!issue.basic) history.current.push({ original: issue.original, replacement: suggestion, type: issue.type, status: "accepted" });
      setIssues((prev) => prev.filter((i) => i.id !== id));
      setActiveId(null);
    },
    [editor, issues],
  );

  const acceptAll = useCallback(
    (ids: string[]) => {
      if (!editor) return;
      // From the end of the document backwards so earlier positions stay valid.
      // Possible issues are never applied in bulk: the user decides each one.
      const chosen = issues.filter((i) => ids.includes(i.id) && !i.possible).sort((a, b) => b.from - a.from);
      ids = chosen.map((i) => i.id);
      if (chosen.length) settleRules("accept");
      for (const i of chosen) track("suggestion_accepted", { ...suggestionProps(i), bulk: true });
      // Which edited paragraphs stay AI-checked is decided per paragraph by the transaction listener
      // (only those whose text was checked before the edit).
      editor
        .chain()
        .command(({ tr }) => {
          applyIssues(tr, chosen);
          return true;
        })
        .run();
      for (const i of chosen) if (!i.basic) history.current.push({ original: i.original, replacement: i.suggestion, type: i.type, status: "accepted" });
      setIssues((prev) => prev.filter((i) => !ids.includes(i.id)));
      setActiveId(null);
    },
    [editor, issues],
  );

  const dismiss = useCallback((id: string) => {
    setIssues((prev) => {
      const issue = prev.find((i) => i.id === id);
      if (issue) {
        dismissed.current.add(signature({ type: issue.type, original: issue.original, suggestion: issue.suggestion }));
        track("suggestion_rejected", suggestionProps(issue));
        if (!issue.basic) history.current.push({ original: issue.original, replacement: issue.suggestion, type: issue.type, status: "dismissed" });
      }
      return prev.filter((i) => i.id !== id);
    });
    setActiveId(null);
  }, []);

  /**
   * The user added `added` to their dictionary: every suggestion shown that changes one of them goes at
   * once (no new check, nothing charged). Returns them, for Undo (restore).
   */
  const dropTouching = useCallback(
    (added: readonly string[]): ReviewIssue[] => {
      if (!editor || !added.length) return [];
      const list = blocks(editor.state.doc);
      const touching = issuesNow.current.filter((i) => {
        const b = list.find((x) => i.from > x.pos && i.to < x.pos + x.node.nodeSize);
        if (!b) return false;
        const st: Stored = { type: i.type, s: offsetAt(b, i.from), e: offsetAt(b, i.to), o: i.original, r: i.suggestion, x: i.explanation, ...(i.possible ? { alt: i.options ?? [] } : {}) };
        return withoutDictionaryWords(b.text, [st], added).length === 0;
      });
      if (!touching.length) return [];
      const gone = new Set(touching.map((i) => i.id));
      setIssues((prev) => prev.filter((i) => !gone.has(i.id)));
      setActiveId((id) => (id && gone.has(id) ? null : id));
      return touching;
    },
    [editor],
  );

  /** Undo of an add: the suggestions it took away come back where their text is unchanged. */
  const restore = useCallback(
    (back: ReviewIssue[]) => {
      if (!editor || !back.length) return;
      const doc = editor.state.doc;
      const ok = back.filter((i) => i.to <= doc.content.size && i.from <= i.to && doc.textBetween(i.from, i.to, "\n", leafText) === i.original);
      setIssues((prev) => {
        const ids = new Set(prev.map((i) => i.id));
        return [...prev, ...ok.filter((i) => !ids.has(i.id))].sort((a, b) => a.from - b.from);
      });
    },
    [editor],
  );

  const checkNow = useCallback(() => {
    stopped.current = false;
    if (timer.current) clearTimeout(timer.current);
    run("button");
  }, [run]);

  /** Forget what is shown (e.g. before opening another document); saved results stay. */
  const reset = useCallback(() => {
    // The user leaves this document: its rules-read text is final.
    void uploader.current!.settle(EDITOR_FIELD_ID, "blur");
    rulesRead.current.clear();
    checked.current.clear();
    basicSeen.current.clear();
    history.current = [];
    setIssues([]);
    setActiveId(null);
    setError(null);
    setCheckedAt(null);
    setTooLong(0);
    setLastCheck(null);
  }, []);

  /** The paragraph a suggestion is in (sent with "Wrong suggestion?"). */
  const paragraphOf = useCallback(
    (id: string): string => {
      const issue = issues.find((i) => i.id === id);
      if (!editor || !issue) return "";
      return blockText(editor.state.doc.resolve(Math.min(issue.from, editor.state.doc.content.size)).parent);
    },
    [editor, issues],
  );

  /** Every AI suggestion of this document's checks: still shown (pending), accepted or dismissed. Instant (rules) ones are left out. */
  const reportedSuggestions = useCallback(
    (): ReportedSuggestion[] => [
      ...issues.filter((i) => !i.basic).map((i) => ({ original: i.original, replacement: i.suggestion, type: i.type, status: "pending" as const })),
      ...history.current,
    ],
    [issues],
  );

  return { issues, activeId, setActiveId, status, error, tooLong, checkedAt, aiUnavailable, aiBackAt, lastCheck, accept, acceptAll, dismiss, checkNow, reset, paragraphOf, reportedSuggestions, dropTouching, restore };
}
