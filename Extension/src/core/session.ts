// The text being checked and the fixes found for it. Port of the platform-independent rules of
// Desktop/src-tauri/src/session.rs (itself a port of Android `CheckSession.kt`):
// skip text that did not change, ignore an answer for text the user has typed over since, keep
// fixes on words the user did not touch, keep dismissed fixes away, Accept / Accept all / Undo /
// Redo of Yigly's changes, and keep other fields' fixes for a while.
//
// Deviation from Desktop: Desktop runs the check on a tokio task. Here there are no timers and no
// network: the session hands out tickets and requests, and the caller (content script) runs the
// 5 s timer and the request, then hands the answer back. A ticket or request that was cancelled
// (the Rust `job.abort()`) is recognised by its job number and ignored.

import { filterAnswer, wordFromSpan } from "../../../shared/basic-check/dictionary";
import type { Correction, PossibleIssue } from "./api-types";
import {
  acceptableReplacement,
  anchor,
  issueTypeFromErrorType,
  keepsListMarkers,
  locateIn,
  replaceRange,
  rustTrim,
  rustTrimEnd,
  wordChange,
  type ReviewIssue,
} from "./issue";
import { toFieldOffsets } from "./offsets";
import type { Card, CheckStatus, SessionState as ViewSessionState, SuggestionReport } from "./types";
import { checkWindow, WINDOW_CHARS } from "./window";

/**
 * Auto-check wait after typing stops (the caller's timer). 5 s: the instant rules (basic check, about
 * 0.5 s) cover the wait, so the AI check runs less often while someone is still writing (plan step 7).
 */
export const DEBOUNCE_MS = 5_000;
/** The wait when the basic check is off: nothing covers it, so the old 3 s. */
export const DEBOUNCE_NO_BASIC_MS = 3_000;

/** How long the caller waits after typing stops before the auto-check, by the basic-check setting. */
export function autoCheckDelay(basicCheck: boolean): number {
  return basicCheck ? DEBOUNCE_MS : DEBOUNCE_NO_BASIC_MS;
}
/** Minimum text: this many characters after trimming (Rust `trim().chars().count()`). */
export const MIN_CHARS = 6;
/** How many changes Undo can step back through. */
export const MAX_HISTORY = 20;
/** Underlines drawn at most per field (Desktop `text_access/windows.rs` MAX_MARKS). */
export const MAX_MARKS = 100;
/** How many other fields keep their fixes, and for how long. */
export const PARKED_FIELDS = 10;
export const PARKED_FOR_MS = 60 * 60 * 1000;

export const TRIGGER_BUTTON = "button";
export const TRIGGER_AUTO = "auto";

export type { Card, CheckStatus, SuggestionReport };

/**
 * The session state: the UI's `SessionState` (types.ts) plus the fixes. `checkedText` is the text
 * the fixes belong to; `undoText` / `redoText` are set while Undo / Redo is on offer; `planLimit`
 * means the plan refused the check (text too long, or out of words).
 */
export interface SessionState extends ViewSessionState {
  issues: ReviewIssue[];
  /**
   * The part of `text` the last check was sent for (a long text is checked around the caret),
   * followed through Yigly's fixes and the user's typing. Feedback sends only this part.
   */
  checkedWindow: { start: number; end: number } | null;
}

export function emptyState(text = ""): SessionState {
  return {
    text,
    status: "idle",
    issues: [],
    honorific: null,
    error: null,
    errorCode: null,
    planLimit: false,
    checkedText: null,
    undoText: null,
    redoText: null,
    requestId: null,
    model: null,
    provider: null,
    checkedWindow: null,
    fallback: false,
    aiBackAt: null,
  };
}

/** `w` after [start, end) of the text was replaced by `length` units; null when the edit removed it all. */
export function shiftWindow(w: { start: number; end: number } | null, start: number, end: number, length: number): { start: number; end: number } | null {
  if (!w) return null;
  const shift = length - (end - start);
  if (end <= w.start) return { start: w.start + shift, end: w.end + shift };
  if (start >= w.end) return w;
  // The edit overlaps the window: the window keeps its start (or the edit's) and grows or shrinks with it.
  const s = Math.min(w.start, start);
  const e = Math.max(w.end + shift, start + length);
  return e > s ? { start: s, end: e } : null;
}

/**
 * The text feedback reports: the part that was checked, not the whole field (audit EXT-14). A long
 * email checked around the caret sends only that part, as the check did.
 */
export function checkedPart(state: SessionState): string {
  const w = state.checkedWindow;
  if (!w) return checkWindow(state.text, null, WINDOW_CHARS).part;
  const start = Math.max(0, Math.min(w.start, state.text.length));
  const end = Math.max(start, Math.min(w.end, state.text.length));
  return state.text.slice(start, end);
}

/** One replacement in the field: UTF-16 [start, end) of the text as it is just before this edit. */
export interface Edit {
  start: number;
  end: number;
  original: string;
  replacement: string;
}

/** A change Yigly makes to the field: from `before` to `after` by `edits`, applied in order. */
export interface Applied {
  before: string;
  after: string;
  edits: Edit[];
}

/** The smallest single edit that turns `before` into `after` (common prefix and suffix kept). */
export function diff(before: string, after: string): Applied {
  const a = before;
  const b = after;
  let p = 0;
  while (p < a.length && p < b.length && a.charCodeAt(p) === b.charCodeAt(p)) p++;
  let s = 0;
  while (s < a.length - p && s < b.length - p && a.charCodeAt(a.length - 1 - s) === b.charCodeAt(b.length - 1 - s)) s++;
  // Never split a surrogate pair.
  while (p > 0 && p < a.length && a.charCodeAt(p) >= 0xdc00 && a.charCodeAt(p) < 0xe000) p--;
  const edit: Edit = {
    start: p,
    end: a.length - s,
    original: a.slice(p, a.length - s),
    replacement: b.slice(p, b.length - s),
  };
  return { before, after, edits: a === b ? [] : [edit] };
}

/** The cards as the UI shows them: the whole word before and after. */
export function cards(state: SessionState): Card[] {
  return state.issues.map((i) => {
    const card: Card = {
      id: i.id,
      type: i.type,
      original: i.original,
      replacement: i.replacement,
      explanation: i.explanation,
      word: wordChange(i, state.text),
    };
    if (i.options) card.options = [...i.options];
    if (i.basic) card.basic = true;
    return card;
  });
}

/** Most options shown for one possible issue. */
export const MAX_OPTIONS = 5;

/** The fixes that get an underline: at most MAX_MARKS, in list order, with offsets that fit. */
export function marks(state: SessionState): ReviewIssue[] {
  return state.issues.slice(0, MAX_MARKS).filter((i) => i.start <= i.end && i.end <= state.text.length);
}

/**
 * Whether two texts are the same apart from what an editor rewrites on its own: line endings,
 * curly quotes, no-break spaces, trailing whitespace. Port of `same_text` in
 * Desktop/src-tauri/src/text_access/mod.rs.
 */
export function sameText(a: string, b: string): boolean {
  if (a === b) return true;
  const norm = (s: string): string =>
    s
      .replace(/\r\n/g, "\n")
      .replace(/\r/g, "\n")
      .replace(/[‘’ʼ]/g, "'")
      .replace(/[“”]/g, '"')
      .replace(/ /g, " ");
  return rustTrimEnd(norm(a)) === rustTrimEnd(norm(b));
}

/** Whether the text is long enough to check (6 non-blank characters, as on Desktop). */
export function longEnough(text: string): boolean {
  return Array.from(rustTrim(text)).length >= MIN_CHARS;
}

// ---------------------------------------------------------------------------------------------
// Check requests and answers
// ---------------------------------------------------------------------------------------------

/** A server error, parsed (Desktop `api::ApiError`). */
export interface CheckError {
  message: string;
  code: string | null;
  status: number | null;
  details: Record<string, unknown> | null;
}

/** The plan refused the check: text too long, or out of words for this period. */
export function isPlanLimit(code: string | null): boolean {
  return code === "TEXT_TOO_LONG_FOR_PLAN" || code === "WORD_LIMIT_REACHED";
}

/** The parts of a `/v1/grammar/check-v2` answer the session reads; missing fields default. */
export interface CheckAnswer {
  original?: string;
  corrections?: Partial<Correction>[];
  /** Tibetan rule flags: shown with their options and "Keep as is", never applied by Accept all. */
  possibleIssues?: Partial<PossibleIssue>[];
  honorificRegister?: string | null;
  meta?: { model?: string | null; provider?: string | null } | null;
  /** "rules": the AI was down and this is the server's rules-only answer (shown like the basic check). */
  fallback?: string | null;
  /** With that rules answer when Premium's fair-use limit is reached: AI is back at `resetAt`. */
  fairUse?: { limited?: boolean; resetAt?: string | null } | null;
}

export type CheckOutcome = { ok: true; response: CheckAnswer; requestId: string } | { ok: false; error: CheckError };

/** Run `runScheduled(ticket)` after autoCheckDelay(), unless a newer ticket replaced it. */
export interface AutoTicket {
  job: number;
  text: string;
}

/** Send `part` to the server, then pass the answer to `finishCheck`. */
export interface CheckRequest {
  job: number;
  text: string;
  /** Where `part` starts in `text`. */
  offset: number;
  part: string;
  trigger: string;
  /** This is the one retry with the plan's smaller window. */
  retry: boolean;
}

/**
 * The fixes of an answer that may be shown: replacement differs from the original, no hidden
 * characters, not far longer, no list bullet removed. Ids are given after filtering, as on Desktop.
 */
export function toIssues(r: CheckAnswer): ReviewIssue[] {
  const out: ReviewIssue[] = [];
  for (const c of r.corrections ?? []) {
    const original = c.original ?? "";
    const replacement = c.replacement ?? "";
    if (replacement === original || !acceptableReplacement(original, replacement) || !keepsListMarkers(original, replacement)) continue;
    out.push({
      id: out.length,
      type: issueTypeFromErrorType(c.error_type ?? ""),
      start: c.start_index ?? 0,
      end: c.end_index ?? 0,
      original,
      replacement,
      explanation: c.explanation ?? "",
      confidence: c.confidence ?? 0,
    });
  }
  // Possible issues come after the corrections (as on the web). Every option passes the same
  // safety filters as a correction's replacement; unsafe or repeated ones are dropped.
  for (const p of r.possibleIssues ?? []) {
    const original = typeof p.original === "string" ? p.original : "";
    if (!original) continue;
    const options: string[] = [];
    for (const o of Array.isArray(p.options) ? p.options : []) {
      if (typeof o !== "string" || o === original || options.includes(o)) continue;
      if (!acceptableReplacement(original, o) || !keepsListMarkers(original, o)) continue;
      options.push(o);
      if (options.length >= MAX_OPTIONS) break;
    }
    out.push({
      id: out.length,
      type: issueTypeFromErrorType(p.error_type ?? ""),
      start: p.start_index ?? 0,
      end: p.end_index ?? 0,
      original,
      replacement: options[0] ?? original,
      explanation: typeof p.explanation === "string" ? p.explanation : "",
      confidence: 0.5,
      options,
    });
  }
  return out;
}

/**
 * The fixes with offsets moved past the one edit that turns `before` into `after`: fixes after it
 * shift by its length; fixes before it stay; fixes it touches keep their offsets for anchor to
 * judge. Anchor still checks every fix against the text.
 *
 * A fix that adds text right after its words (`རེད` → `རེད།`, Harper's `Hello` → `Hello,`) is about
 * that very place, so it is dropped when the user types there: its words are still in the text and
 * anchor would keep it, and Accept would then add the shad or comma in the middle of what was typed.
 * The same for a fix that adds text right before its words and an edit there.
 */
export function followEdit(issues: ReviewIssue[], before: string, after: string): ReviewIssue[] {
  const edit = diff(before, after).edits[0];
  if (!edit) return issues;
  const touchesAddedText = (i: ReviewIssue) =>
    i.replacement.length > i.original.length &&
    ((edit.start === i.end && i.replacement.startsWith(i.original)) || (edit.end === i.start && i.replacement.endsWith(i.original)));
  const live = issues.filter((i) => !touchesAddedText(i));
  const shift = edit.replacement.length - (edit.end - edit.start);
  if (shift === 0) return live;
  return live.map((i) => (i.start >= edit.end ? { ...i, start: i.start + shift, end: i.end + shift } : i));
}

/**
 * `checkedText` after Yigly applied a fix: the new text counts as checked only when the full check
 * had checked the text before it. A fix from the basic check, or one kept on words the user did not
 * touch, leaves the rest of the text still to check, so clicking the pill checks it.
 */
function checkedAfter(s: SessionState, newText: string): string | null {
  return s.checkedText === s.text ? newText : null;
}

function keyOf(i: ReviewIssue): string {
  return i.options ? `${i.original}→?` : `${i.original}→${i.replacement}`;
}

/**
 * The fixes without those that touch a word of the user's dictionary (shared filterAnswer, on the
 * field's text): a fix that changes the word goes, a possible issue goes unless every option keeps it.
 */
export function withoutWords(issues: ReviewIssue[], text: string, words: readonly string[]): ReviewIssue[] {
  if (!words.length || !issues.length) return issues;
  const edit = (i: ReviewIssue) => ({ start_index: i.start, end_index: i.end, replacement: i.replacement, issue: i });
  const out = filterAnswer(
    text,
    {
      corrections: issues.filter((i) => !i.options).map(edit),
      possibleIssues: issues.filter((i) => i.options).map((i) => ({ ...edit(i), options: i.options })),
    },
    words,
  );
  const keep = new Set([...out.corrections, ...(out.possibleIssues ?? [])].map((e) => e.issue));
  return issues.filter((i) => keep.has(i));
}

/**
 * The word "Add to dictionary" on this fix's card would add: its words as one valid entry (possessive
 * dropped), and only when adding it would really take the fix away (a comma after "Samye" stays).
 */
export function dictionaryWordFor(issue: ReviewIssue, text: string): string | null {
  const word = wordFromSpan(issue.original);
  if (!word) return null;
  return withoutWords([issue], text, [word]).length === 0 ? word : null;
}

function maxCharsOf(e: CheckError): number | null {
  const m = e.details?.maxChars;
  return typeof m === "number" && Number.isSafeInteger(m) && m >= 0 ? m : null;
}

/**
 * A misspelt English word the basic check found (Harper's possible issue). It stays when the full
 * check answers without a fix on that word: the AI often skips obvious misspellings, and the
 * underline would vanish. Not Tibetan: the server's answer carries what its Tibetan rules say.
 * Port of `is_rule_spelling` in Desktop/src-tauri/src/session.rs (with `covers`, `wholeWord`).
 */
function isRuleSpelling(i: ReviewIssue): boolean {
  return i.basic === true && i.options !== undefined && i.type === "spelling" && !/[\u0F00-\u0FFF]/.test(i.original);
}

/** Whether the AI's fix is about the words of `rule`: they overlap, or it adds letters at an end of them. */
function covers(ai: ReviewIssue, rule: ReviewIssue): boolean {
  if (ai.start < rule.end && rule.start < ai.end) return true;
  return ai.start === ai.end && (ai.start === rule.start || ai.start === rule.end) && /\p{L}/u.test(ai.replacement);
}

/** Whether `i` is still a whole word of `text` (a word typed on to is no longer the one flagged). */
function wholeWord(i: ReviewIssue, text: string): boolean {
  return text.slice(i.start, i.end) === i.original && !/\p{L}$/u.test(text.slice(0, i.start)) && !/^\p{L}/u.test(text.slice(i.end));
}

export interface Snapshot {
  state: SessionState;
  outcomes: SuggestionReport[];
  undo: string[];
  redo: string[];
}

interface Parked {
  key: string;
  snap: Snapshot;
  dismissed: Set<string>;
  at: number;
}

export interface SessionOptions {
  /** Milliseconds clock for kept results; injectable for tests. */
  now?: () => number;
}

function cloneState(s: SessionState): SessionState {
  return { ...s, issues: s.issues.map((i) => ({ ...i })) };
}

export class CheckSession {
  private st: SessionState = emptyState();
  /** Caret position in `state.text` (UTF-16), when known. */
  private caret: number | null = null;
  /** Characters per check: the server's limit, or the plan's once a check was refused for it. */
  private maxChars = WINDOW_CHARS;
  private auto = false;
  /** The plan ran out of words: no auto-check until the user clicks the pill (audit EXT-10). */
  private autoStopped = false;
  /** The running job; bumped to cancel it (Rust `job.abort()`). */
  private job = 0;
  private dismissed = new Set<string>();
  private outcomes: SuggestionReport[] = [];
  private undoStack: string[] = [];
  private redoStack: string[] = [];
  private parked: Parked[] = [];
  /** The user's personal dictionary: no fix that touches one of these is shown. */
  private words: readonly string[] = [];
  private readonly now: () => number;

  constructor(options: SessionOptions = {}) {
    this.now = options.now ?? Date.now;
  }

  get state(): SessionState {
    return cloneState(this.st);
  }

  /** Characters per check now (shrinks after `TEXT_TOO_LONG_FOR_PLAN`). */
  get windowChars(): number {
    return this.maxChars;
  }

  setAutoCheck(on: boolean): void {
    this.auto = on;
  }

  /**
   * The personal dictionary changed (added here, in another tab or on the options page): every open
   * fix that touches one of its words goes at once, with no new check. Kept fields are filtered when
   * they come back (resume).
   */
  setDictionary(words: readonly string[]): void {
    this.words = [...words];
    this.st.issues = withoutWords(this.st.issues, this.st.text, this.words);
  }

  private cancel(): void {
    this.job++;
  }

  private spawn(): number {
    this.job++;
    return this.job;
  }

  private scheduleAuto(text: string): AutoTicket | null {
    if (this.auto && !this.autoStopped && longEnough(text)) return { job: this.spawn(), text };
    return null;
  }

  /** True while auto-check waits for a click after the plan's words ran out. */
  get autoCheckStopped(): boolean {
    return this.autoStopped;
  }

  private resetInner(): void {
    this.cancel();
    this.st = emptyState();
    this.caret = null;
    this.dismissed = new Set();
    this.outcomes = [];
    this.undoStack = [];
    this.redoStack = [];
  }

  /**
   * The user typed or switched field. Ignored when the text did not change. Returns a ticket when
   * an auto-check should run after autoCheckDelay() (any earlier ticket is void from now on).
   */
  setText(text: string, caret: number | null = null): AutoTicket | null {
    this.caret = caret;
    if (this.st.text === text) return null;
    // The editor rewrote what Yigly typed (curly apostrophe, a trailing newline): keep the
    // results and follow the editor's version of the text.
    if (sameText(text, this.st.text)) {
      const s = this.st;
      s.text = text;
      if (s.checkedText !== null) s.checkedText = text;
      s.issues = anchor(s.issues, text);
      return null;
    }
    this.cancel();
    // The user changed the text themselves: earlier versions no longer line up with it.
    this.undoStack = [];
    this.redoStack = [];
    // Fixes for words the user did not touch stay; a fix whose words were edited or are gone is
    // dropped. The new words wait for a check.
    const old = this.st;
    // Move the fixes after the user's edit by its length first, so a long paste or a paragraph
    // typed above a fix does not push it out of anchor's 40-unit search (audit EXT-15).
    const kept = old.issues.length === 0 ? [] : anchor(followEdit(old.issues, old.text, text), text);
    const change = diff(old.text, text).edits[0];
    const checkedWindow = change ? shiftWindow(old.checkedWindow, change.start, change.end, change.replacement.length) : old.checkedWindow;
    this.st =
      kept.length === 0
        ? emptyState(text)
        : {
            ...emptyState(text),
            status: "ready",
            issues: kept,
            honorific: old.honorific,
            requestId: old.requestId,
            model: old.model,
            provider: old.provider,
            checkedWindow,
          };
    return this.scheduleAuto(text);
  }

  /** Runs a check now (the pill was clicked). null when already up to date or checking. */
  check(trigger: string = TRIGGER_BUTTON): CheckRequest | null {
    // A click is the user asking: auto-check may run again after this.
    if (trigger === TRIGGER_BUTTON) this.autoStopped = false;
    const s = this.st;
    if (rustTrim(s.text) === "" || s.status === "checking") return null;
    if (s.status === "ready" && s.checkedText === s.text) return null;
    this.cancel();
    return this.begin(this.spawn(), s.text, trigger);
  }

  /** Whether `req` is still the running check for the current text. */
  isCurrent(req: CheckRequest): boolean {
    return req.job === this.job && this.st.text === req.text;
  }

  /** The auto-check timer fired. null when the ticket was replaced or the text changed. */
  runScheduled(ticket: AutoTicket): CheckRequest | null {
    if (ticket.job !== this.job) return null;
    return this.begin(ticket.job, ticket.text, TRIGGER_AUTO);
  }

  private begin(job: number, text: string, trigger: string): CheckRequest | null {
    if (this.st.text !== text) return null;
    const s = this.st;
    s.status = "checking";
    s.error = null;
    s.errorCode = null;
    s.planLimit = false;
    s.fallback = false;
    s.aiBackAt = null;
    const w = checkWindow(text, this.caret, this.maxChars);
    return { job, text, offset: w.start, part: w.part, trigger, retry: false };
  }

  /**
   * The server answered `req`. An answer for text the user has typed over since (or for a
   * cancelled job) is thrown away. Returns a second request when the plan takes fewer characters
   * than were sent: send it and pass its answer here too.
   */
  finishCheck(req: CheckRequest, outcome: CheckOutcome): CheckRequest | null {
    if (req.job !== this.job || this.st.text !== req.text) return null; // typed again while waiting
    if (!outcome.ok && !req.retry && outcome.error.code === "TEXT_TOO_LONG_FOR_PLAN") {
      // The plan takes fewer characters than the server: remember that and check a smaller
      // window around the caret instead of giving up.
      const max = maxCharsOf(outcome.error);
      if (max !== null && max > 0 && max < req.part.length) {
        this.maxChars = max;
        const w = checkWindow(req.text, this.caret, max);
        return { ...req, offset: w.start, part: w.part, retry: true };
      }
    }
    const s = this.st;
    if (outcome.ok && outcome.response.fallback === "rules") {
      // The AI was down and the server answered with its rules: shown like the basic check, and the
      // text stays unchecked (the next auto-check or Check now asks the AI again). Every fix already
      // shown stays (the basic check's may be English fixes the server's rules did not make, review
      // H1); only the server's fixes on other words are added.
      const r = outcome.response;
      const onText = toFieldOffsets(toIssues(r), req.part, r.original ?? "", req.offset);
      const shown = s.issues;
      let next = shown.reduce((m, i) => Math.max(m, i.id + 1), 0);
      const found = anchor(onText, req.text)
        .filter((i) => !this.dismissed.has(keyOf(i)))
        .filter((i) => !shown.some((f) => i.start < f.end && f.start < i.end))
        .map((i): ReviewIssue => ({ ...i, id: next++, basic: true }));
      s.status = "idle";
      s.fallback = true;
      s.aiBackAt = r.fairUse?.limited && r.fairUse.resetAt ? r.fairUse.resetAt : null;
      s.issues = withoutWords([...shown, ...found].sort((a, b) => a.start - b.start), req.text, this.words);
      return null;
    }
    if (outcome.ok) {
      const r = outcome.response;
      const onText = toFieldOffsets(toIssues(r), req.part, r.original ?? "", req.offset);
      s.status = "ready";
      const answered = anchor(onText, req.text);
      const found = answered.filter((i) => !this.dismissed.has(keyOf(i)));
      // The basic check's misspelt words the AI said nothing about stay, also outside the part
      // sent. Judged against every AI fix, so a dismissed one does not bring the underline back.
      let next = found.reduce((m, i) => Math.max(m, i.id + 1), 0);
      const kept = s.issues
        .filter((r) => isRuleSpelling(r) && wholeWord(r, req.text) && !this.dismissed.has(keyOf(r)) && !answered.some((a) => covers(a, r)))
        .map((r): ReviewIssue => ({ ...r, id: next++ }));
      s.issues = withoutWords([...found, ...kept].sort((a, b) => a.start - b.start), req.text, this.words);
      s.honorific = r.honorificRegister ?? null;
      s.checkedText = req.text;
      s.requestId = outcome.requestId;
      s.model = r.meta?.model || null;
      s.provider = r.meta?.provider || null;
      s.checkedWindow = { start: req.offset, end: req.offset + req.part.length };
    } else {
      s.status = "error";
      // The basic check's fixes did not come from the server: they stay when the full check fails.
      s.issues = s.issues.filter((i) => i.basic);
      s.planLimit = isPlanLimit(outcome.error.code);
      // Out of words: every later auto-check would be refused too, and costs a request each time.
      if (outcome.error.code === "WORD_LIMIT_REACHED") this.autoStopped = true;
      s.error = outcome.error.message;
      s.errorCode = outcome.error.code;
    }
    return null;
  }

  /**
   * The basic check (local rules) answered for `text`. Its fixes are shown until the full check
   * runs; they are thrown away when the user has typed since, while a full check runs, or when the
   * full check has already checked this text (its answer is better). Earlier basic fixes are
   * replaced; the full check's fixes stay, and a basic fix on the same words is dropped.
   * Returns whether the answer was taken.
   */
  finishBasic(text: string, answer: CheckAnswer): boolean {
    const s = this.st;
    if (s.text !== text || s.status === "checking") return false;
    if (s.checkedText === text && s.status === "ready") return false;
    const full = s.issues.filter((i) => !i.basic);
    let next = full.reduce((m, i) => Math.max(m, i.id + 1), 0);
    const found = anchor(toIssues(answer), text)
      .filter((i) => !this.dismissed.has(keyOf(i)))
      .filter((i) => !full.some((f) => i.start < f.end && f.start < i.end))
      .map((i): ReviewIssue => ({ ...i, id: next++, basic: true }));
    s.issues = withoutWords([...full, ...found], text, this.words);
    return true;
  }

  /** The basic check was turned off: its fixes go. */
  clearBasic(): void {
    this.st.issues = this.st.issues.filter((i) => !i.basic);
  }

  /** Forgets the text and results of this field. */
  reset(): void {
    this.resetInner();
  }

  /**
   * The user moved to another field: keeps this field's open fixes (in memory only) so coming
   * back shows them again without a new check, then starts empty. A field with no open fixes left
   * keeps nothing.
   */
  park(key: string): void {
    this.cancel();
    if (this.st.issues.length > 0) {
      const state = cloneState(this.st);
      // A check that was running is dropped; the fixes found before it stay.
      state.status = "ready";
      const entry: Parked = {
        key,
        snap: { state, outcomes: [...this.outcomes], undo: [...this.undoStack], redo: [...this.redoStack] },
        dismissed: new Set(this.dismissed),
        at: this.now(),
      };
      this.parked = [entry, ...this.parked.filter((p) => p.key !== key)].slice(0, PARKED_FIELDS);
    }
    this.resetInner();
  }

  /**
   * The user came to a field: brings back its kept fixes (found by field, or by the same text in a
   * field the editor recreated), re-placed on the text as it is now. null when none; otherwise the
   * auto-check ticket for any change made while away (may itself be null).
   */
  resume(key: string, text: string, caret: number | null = null): { ticket: AutoTicket | null } | null {
    const now = this.now();
    this.parked = this.parked.filter((p) => now - p.at < PARKED_FOR_MS);
    let at = this.parked.findIndex((p) => p.key === key);
    if (at < 0) at = this.parked.findIndex((p) => sameText(text, p.snap.state.text));
    if (at < 0) return null;
    const [entry] = this.parked.splice(at, 1);
    if (!entry) return null;
    this.cancel();
    this.st = entry.snap.state;
    this.outcomes = entry.snap.outcomes;
    this.undoStack = entry.snap.undo;
    this.redoStack = entry.snap.redo;
    this.dismissed = entry.dismissed;
    // A word added to the dictionary while away takes its fixes with it.
    this.st.issues = withoutWords(this.st.issues, this.st.text, this.words);
    // Follows any change made while away (and starts the auto-check for it).
    return { ticket: this.setText(text, caret) };
  }

  /** Drops a failed check's error (the user signed in since): the text waits for a new check. */
  clearError(): void {
    const s = this.st;
    if (s.status !== "error") return;
    s.status = "idle";
    s.error = null;
    s.errorCode = null;
    s.planLimit = false;
  }

  /** Signed out: forgets every field's fixes. */
  forgetAll(): void {
    this.parked = [];
    this.resetInner();
  }

  private remember(before: string): void {
    this.undoStack.push(before);
    while (this.undoStack.length > MAX_HISTORY) this.undoStack.shift();
    this.redoStack = [];
  }

  /** Logs what the user did with `issue`; the same fix decided again replaces the earlier entry. */
  private record(issue: ReviewIssue, status: SuggestionReport["status"]): void {
    // Feedback is about the full check's answer: the basic check's fixes never reached the server.
    if (issue.basic) return;
    this.outcomes = this.outcomes.filter((o) => !(o.original === issue.original && o.replacement === issue.replacement));
    this.outcomes.push({ original: issue.original, replacement: issue.replacement, type: issue.type, status });
  }

  /**
   * Applies one fix. null if that spot no longer matches (the stale fix is dropped). A possible
   * issue needs `choice`, one of its options; anything else changes nothing.
   */
  accept(id: number, choice?: string): Applied | null {
    const s = this.st;
    const found = s.issues.find((i) => i.id === id);
    if (!found) return null;
    if (found.options && (choice === undefined || !found.options.includes(choice))) return null;
    const issue: ReviewIssue = found.options ? { ...found, replacement: choice as string } : found;
    const at = locateIn(issue, s.text);
    if (!at) {
      s.issues = s.issues.filter((i) => i.id !== id);
      return null;
    }
    const [start, end] = at;
    const newText = replaceRange(s.text, start, end, issue.replacement);
    this.record(issue, "accepted");
    const shift = issue.replacement.length - (end - start);
    const remaining: ReviewIssue[] = [];
    for (const i of s.issues) {
      if (i.id === id) continue;
      if (i.start >= end) {
        const ns = i.start + shift;
        const ne = i.end + shift;
        if (ns < 0 || ne < 0) continue; // Rust `checked_add_signed` fails below zero
        remaining.push({ ...i, start: ns, end: ne });
      } else {
        remaining.push({ ...i });
      }
    }
    this.remember(s.text);
    this.st = {
      ...s,
      text: newText,
      issues: remaining,
      checkedWindow: shiftWindow(s.checkedWindow, start, end, issue.replacement.length),
      checkedText: checkedAfter(s, newText),
      undoText: s.text,
      redoText: null,
      status: "ready",
    };
    return { before: s.text, after: newText, edits: [{ start, end, original: issue.original, replacement: issue.replacement }] };
  }

  /**
   * Puts a whole new version of the text in (a Rewrite or Translate result): one smallest edit,
   * one Undo step. The old fixes no longer apply and are cleared.
   */
  replaceText(newText: string): Applied | null {
    const before = this.st.text;
    if (before === newText) return null;
    this.cancel();
    this.remember(before);
    this.st = { ...emptyState(newText), undoText: before };
    return diff(before, newText);
  }

  /**
   * The open fixes Accept all applies, last in the text first: accepting them in this order leaves
   * the offsets of the ones still to come untouched. Possible issues are left for the user.
   */
  issueIdsBackToFront(): number[] {
    return this.st.issues
      .filter((i) => !i.options)
      .map((i) => [i.start, i.id] as const)
      .sort((a, b) => b[0] - a[0] || b[1] - a[1])
      .map(([, id]) => id);
  }

  /** How many steps Undo holds now (pass to `squashUndo` after a run of accepts). */
  undoDepth(): number {
    return this.undoStack.length;
  }

  /** Turns the steps added since `depth` into one, so Undo after "Accept all" puts back the text from before it in one go. */
  squashUndo(depth: number): void {
    if (this.undoStack.length <= depth + 1) return;
    this.undoStack.length = depth + 1;
    this.st.undoText = this.undoStack[this.undoStack.length - 1] ?? null;
  }

  /** Applies every fix at once (back to front, so each edit's offsets hold when it is made). */
  acceptAll(): Applied | null {
    const s = this.st;
    if (s.issues.length === 0) return null;
    const ordered = [...s.issues].sort((a, b) => b.start - a.start);
    let text = s.text;
    const edits: Edit[] = [];
    const unapplied: ReviewIssue[] = [];
    for (const issue of ordered) {
      if (issue.options) {
        unapplied.push(issue); // a possible issue: the user decides
        continue;
      }
      const at = locateIn(issue, s.text);
      const last = edits[edits.length - 1];
      if (at && (!last || at[1] <= last.start)) {
        const [start, end] = at;
        text = replaceRange(text, start, end, issue.replacement);
        edits.push({ start, end, original: issue.original, replacement: issue.replacement });
        this.record(issue, "accepted");
      } else {
        unapplied.push(issue);
      }
    }
    if (edits.length === 0) return null;
    unapplied.sort((a, b) => a.id - b.id);
    this.remember(s.text);
    // Edits run back to front, so each one's offsets hold on the window as moved by the ones before.
    let checkedWindow = s.checkedWindow;
    for (const ed of edits) checkedWindow = shiftWindow(checkedWindow, ed.start, ed.end, ed.replacement.length);
    this.st = { ...s, checkedWindow, text, issues: unapplied, checkedText: checkedAfter(s, text), undoText: s.text, redoText: null, status: "ready" };
    return { before: s.text, after: text, edits };
  }

  /** Dismisses a fix; returns it (its words count toward the dictionary offer), or null. */
  dismiss(id: number): ReviewIssue | null {
    const issue = this.st.issues.find((i) => i.id === id);
    if (issue) {
      this.dismissed.add(keyOf(issue));
      this.record(issue, "dismissed");
    }
    this.st.issues = this.st.issues.filter((i) => i.id !== id);
    return issue ? { ...issue } : null;
  }

  /** Puts back the text from before the last change, one step at a time. */
  undo(): { applied: Applied; ticket: AutoTicket | null } | null {
    const previous = this.undoStack.pop();
    if (previous === undefined) return null;
    const current = this.st.text;
    this.cancel();
    this.redoStack.push(current);
    const undoText = this.undoStack[this.undoStack.length - 1] ?? null;
    this.st = { ...emptyState(previous), undoText, redoText: current };
    const ticket = this.scheduleAuto(previous);
    return { applied: diff(current, previous), ticket };
  }

  /** Brings back the text the last `undo` took away. */
  redo(): { applied: Applied; ticket: AutoTicket | null } | null {
    const next = this.redoStack.pop();
    if (next === undefined) return null;
    const current = this.st.text;
    this.cancel();
    this.undoStack.push(current);
    const redoText = this.redoStack[this.redoStack.length - 1] ?? null;
    this.st = { ...emptyState(next), undoText: current, redoText };
    const ticket = this.scheduleAuto(next);
    return { applied: diff(current, next), ticket };
  }

  /** Everything but a running check, to put back if writing a change into the field failed. */
  snapshot(): Snapshot {
    return { state: cloneState(this.st), outcomes: [...this.outcomes], undo: [...this.undoStack], redo: [...this.redoStack] };
  }

  restore(snap: Snapshot): void {
    this.cancel();
    this.st = cloneState(snap.state);
    this.outcomes = [...snap.outcomes];
    this.undoStack = [...snap.undo];
    this.redoStack = [...snap.redo];
  }

  /** Every suggestion of the current check and what the user did with it. */
  suggestionReport(): SuggestionReport[] {
    const pending: SuggestionReport[] = this.st.issues.filter((i) => !i.basic).map((i) => ({
      original: i.original,
      replacement: i.replacement,
      type: i.type,
      status: "pending",
    }));
    return [...pending, ...this.outcomes];
  }
}
