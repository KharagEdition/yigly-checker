// What the service worker and the rest of the extension say to each other (plan §5.2, §5.3).
// Content scripts and extension pages send these named actions; the worker never accepts a URL.

import { normalizeLang } from "../core/languages";
import { OFFER_ANSWERS, TEXT_KEY, type OfferAnswer } from "../dictionary";

/**
 * The content script's opaque id for a field (its random page id and a counter): the rules upload
 * (bg/rules-upload.ts) keeps each field's text apart by it. Never a URL, a host or a field's name.
 */
export const FIELD_ID = TEXT_KEY;

/** Why a field's text is final now, as a content script may say it (bg/rules-upload.ts). */
export const SETTLE_TRIGGERS = ["blur", "accept", "close"] as const;
export type SettleTrigger = (typeof SETTLE_TRIGGERS)[number];

function fieldIdOf(v: unknown): string | undefined {
  return typeof v === "string" && FIELD_ID.test(v) ? v : undefined;
}

export type WorkerErrorKind =
  | "signed_out" // no tokens, or refresh refused: show "Sign in"
  | "plan_limit" // 413 TEXT_TOO_LONG_FOR_PLAN or 429 WORD_LIMIT_REACHED: show the server's message
  | "fair_use" // 429 WORD_LIMIT_REACHED, scope "fair-use": Premium's AI pauses until resetAt
  | "rate_limited" // other 429: show the error state, no retry loop
  | "premium_required" // 403 PREMIUM_REQUIRED: the feature is Premium only (selection assist, Humanize)
  | "network" // fetch failed or timed out
  | "server" // 5xx or a body we could not read
  | "bad_request"; // 400 or a message the worker refused

export interface WorkerError {
  kind: WorkerErrorKind;
  /** The server's message when it sent one (shown to the user as text, never as HTML). */
  message?: string;
  /** Server error code, e.g. TEXT_TOO_LONG_FOR_PLAN. */
  code?: string;
  /** For TEXT_TOO_LONG_FOR_PLAN: the plan's characters per check. */
  maxChars?: number;
  /** For server: the HTTP status (a gateway's 502/503/504 counts as the AI being slow: core/retry.ts). */
  status?: number;
  /** For fair_use: when AI is back (ISO 8601, UTC). */
  resetAt?: string;
}

/**
 * Tells the content scripts that the account changed: `{ signedIn, at }` in storage.local, which
 * they can read and watch (they cannot see storage.session or the vault). It holds no token, no
 * user id and no text; `at` makes every change fire `storage.onChanged`, even the same value twice.
 */
export const AUTH_SIGNAL = "auth.signal";

export interface AuthSignal {
  signedIn: boolean;
  at: number;
}

/** Reads an AuthSignal written by `tokens`; null for anything else. */
export function parseAuthSignal(v: unknown): AuthSignal | null {
  if (!v || typeof v !== "object") return null;
  const r = v as Record<string, unknown>;
  return typeof r.signedIn === "boolean" && typeof r.at === "number" ? { signedIn: r.signedIn, at: r.at } : null;
}

export type WorkerResult<T> = { ok: true; data: T } | { ok: false; error: WorkerError };

export interface AccountUser {
  uid: string;
  email: string;
  name: string;
}

export interface QuotaWords {
  period?: string;
  used: number;
  limit: number | null;
  remaining?: number | null;
  maxChars?: number | null;
  resetAt?: string;
  isExceeded?: boolean;
}

/** The part of the new plans' `quota.allowance` the popup draws: one bar and what is left. */
export interface AllowanceMeter {
  shared: boolean;
  usedPercent: number;
  englishWords: number;
  tibetanSyllables: number;
}

export interface AccountState {
  signedIn: boolean;
  user?: AccountUser;
  plan?: string;
  words?: QuotaWords;
  /** Only when the server sends the new plans' meter in a shape we can draw. */
  allowance?: AllowanceMeter;
}

const count = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;

/**
 * The meter from a quota's `allowance`, or null when it is absent (older server, flag off) or not the
 * shape we draw. Only these four fields leave the worker.
 */
export function allowanceFrom(a: unknown): AllowanceMeter | null {
  if (!a || typeof a !== "object") return null;
  const x = a as { shared?: unknown; usedPercent?: unknown; left?: { englishWords?: unknown; tibetanSyllables?: unknown } | null };
  const left = x.left;
  if (!count(x.usedPercent) || !left || typeof left !== "object" || !count(left.englishWords) || !count(left.tibetanSyllables)) return null;
  return {
    shared: x.shared === true,
    usedPercent: Math.min(100, x.usedPercent),
    englishWords: Math.floor(left.englishWords),
    tibetanSyllables: Math.floor(left.tibetanSyllables),
  };
}

/**
 * The account's "Help improve Yigly" choice (consent.research), as the options page shows it. Only
 * these two answers leave the worker, never the rest of the profile.
 */
export interface ResearchConsent {
  research: boolean;
  /** Under 18: research is always off and cannot be turned on. */
  locked: boolean;
}

/** The choice from a `GET /v1/user/profile` answer. No profile yet: off, not locked. */
export function researchConsentFrom(profile: unknown): ResearchConsent {
  if (!profile || typeof profile !== "object") return { research: false, locked: false };
  const p = profile as { ageGroup?: unknown; consent?: { research?: unknown } | null };
  const locked = p.ageGroup === "under_18";
  return { research: !locked && p.consent?.research === true, locked };
}

/** Longest text the worker accepts for a check (the server's own limit is 5,000). */
export const MAX_CHECK_CHARS = 5000;

/** The backend takes at most this many characters for Rewrite, Translate and Humanize (their schemas). */
export const MAX_TOOL_CHARS = 3000;

/** Rewrite styles the backend accepts (tone.schema.ts), in Desktop's order. */
export const TONES = ["formal", "simple", "friendly", "shorter", "longer", "academic", "funny", "standard"] as const;
export type Tone = (typeof TONES)[number];

/** Translate targets: every language on the shared list (src/core/languages.ts). */

/**
 * Humanize voices offered (humanize.schema.ts). `custom` needs a voice sample, and the extension
 * has no UI for one (SELECTION-ASSIST.md §1.2), so it is not offered or accepted here.
 */
export const VOICES = ["natural", "scholar", "storyteller", "concise"] as const;
export type Voice = (typeof VOICES)[number];

/** A selected range: UTF-16 offsets into the text sent with it. */
export interface TextRange {
  start: number;
  end: number;
}

/** Whether the content script may use selection assist (only the answer, never the plan's name). */
export interface AssistAccess {
  /** True for Premium, false for Free and Starter, null when not known yet. */
  premium: boolean | null;
}

/** A check's answer and the X-Request-ID it was sent with (feedback points at it). */
export interface CheckReply {
  answer: unknown;
  requestId: string;
}

/** Versions of the text from Rewrite or Translate. */
export interface Versions {
  versions: string[];
  requestId: string;
}

const FEATURES = ["grammar", "tone", "translation"];
const RATINGS = ["up", "down"];
const ISSUES = ["wrong_correction", "missed_error", "wrong_translation", "changed_meaning", "unnatural", "bad_tibetan", "wrong_language", "too_slow", "offensive", "app_bug", "other"];
const STATUSES = ["pending", "accepted", "dismissed"];

/** The backend's MAX_LANGUAGE_LENGTH: "chinese (traditional)" is 21 characters. */
export const MAX_LANGUAGE_LENGTH = 40;

/** Same limits as the backend's feedback schema (its accept sizes). Longer text is cut, not refused. */
const FEEDBACK_TEXT: Record<string, number> = {
  requestId: 64,
  comment: 2000,
  inputText: 10_000,
  outputText: 20_000,
  expectedText: 20_000,
  model: 80,
  provider: 40,
  tone: 40,
  sourceLanguage: MAX_LANGUAGE_LENGTH,
  targetLanguage: MAX_LANGUAGE_LENGTH,
};

const HIGH_SURROGATE_AT_END = /[\uD800-\uDBFF]$/;

function clip(v: unknown, max: number): string | undefined {
  if (typeof v !== "string") return undefined;
  const s = v.length > max ? v.slice(0, max).replace(HIGH_SURROGATE_AT_END, "") : v;
  return s.trim() ? s : undefined;
}

function cleanSuggestion(v: unknown, withStatus: boolean): Record<string, string> | null {
  if (!v || typeof v !== "object") return null;
  const r = v as Record<string, unknown>;
  const out: Record<string, string> = {};
  const original = clip(r.original, 500);
  const replacement = clip(r.replacement, 500);
  const type = clip(r.type, 40);
  if (original) out.original = original;
  if (replacement) out.replacement = replacement;
  if (type) out.type = type;
  if (withStatus && typeof r.status === "string" && STATUSES.includes(r.status)) out.status = r.status;
  return Object.keys(out).length ? out : null;
}

/**
 * Keeps only the feedback fields the backend accepts, with its limits (feedback.schema.ts). The
 * worker adds platform, screen and appVersion itself, so a sender cannot set them.
 */
export function cleanFeedback(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.feature !== "string" || !FEATURES.includes(r.feature)) return null;
  const out: Record<string, unknown> = { feature: r.feature };
  for (const [key, max] of Object.entries(FEEDBACK_TEXT)) {
    const v = clip(r[key], max);
    if (v) out[key] = key === "comment" ? v.trim() : v;
  }
  if (typeof r.rating === "string" && RATINGS.includes(r.rating)) out.rating = r.rating;
  if (Array.isArray(r.issues)) {
    const issues = [...new Set(r.issues.filter((i): i is string => typeof i === "string" && ISSUES.includes(i)))];
    if (issues.length) out.issues = issues;
  }
  const suggestion = cleanSuggestion(r.suggestion, false);
  if (suggestion) out.suggestion = suggestion;
  if (Array.isArray(r.suggestions)) {
    const list = r.suggestions
      .slice(0, 200)
      .map((x) => cleanSuggestion(x, true))
      .filter((x): x is Record<string, string> => x !== null);
    if (list.length) out.suggestions = list;
  }
  // The backend refuses feedback with nothing to say.
  if (!out.rating && !out.comment && !out.issues) return null;
  return out;
}

function toolText(v: unknown): string | null {
  if (typeof v !== "string" || v.trim().length === 0 || v.length > MAX_TOOL_CHARS) return null;
  return v;
}

/**
 * A ranged check's `selection` (SELECTION-ASSIST.md §3.1): integers, 0 <= start < end <= length,
 * with at least one non-whitespace character between them. Anything else is refused, never sent.
 */
export function validRange(text: string, v: unknown): TextRange | null {
  if (!v || typeof v !== "object") return null;
  const { start, end } = v as Record<string, unknown>;
  if (typeof start !== "number" || typeof end !== "number" || !Number.isSafeInteger(start) || !Number.isSafeInteger(end)) return null;
  if (start < 0 || start >= end || end > text.length) return null;
  if (text.slice(start, end).trim() === "") return null;
  return { start, end };
}

export type WorkerRequest =
  | { action: "check"; text: string; selection?: TextRange; fieldId?: string; key?: string }
  | { action: "humanize"; text: string; voice: Voice; key?: string }
  | { action: "assistAccess"; fetch: boolean }
  | { action: "basic"; text: string; fieldId?: string }
  | { action: "rulesSettle"; fieldId: string; trigger: SettleTrigger }
  | { action: "rulesForget"; fieldId: string }
  | { action: "getAccount" }
  | { action: "getResearchConsent" }
  | { action: "setResearchConsent"; on: boolean }
  | { action: "signIn" }
  | { action: "signOut" }
  | { action: "font" }
  | { action: "rewrite"; text: string; tone: Tone; fresh: boolean; key?: string }
  | { action: "translate"; text: string; target: string; key?: string }
  | { action: "feedback"; payload: Record<string, unknown> }
  | { action: "dictionaryAdd"; word: string }
  | { action: "dictionaryRemove"; word: string }
  | { action: "dictionarySync" }
  | { action: "dictionaryDismissed"; word: string; textKey: string }
  | { action: "dictionaryOffer"; word: string; answer: OfferAnswer };

/**
 * Longest word a dictionary message may carry. The worker checks the word itself (validateWord: 40
 * characters English, 64 Tibetan); this only bounds what it is asked to look at. A dismissed card's
 * span can be longer than a word (it is then not counted), so it gets more room.
 */
export const MAX_DICTIONARY_WORD = 100;
export const MAX_DISMISSED_SPAN = 500;

/** Actions only the extension's own pages (popup, options, welcome) may send, never a content script. */
const PAGE_ONLY: ReadonlySet<WorkerRequest["action"]> = new Set([
  "getAccount",
  "signOut",
  "dictionarySync",
  "getResearchConsent",
  "setResearchConsent",
]);

/**
 * Whether `sender` may send `req`. A content script runs inside web pages, so a compromised page
 * renderer could send anything a content script can: it must not read the account (name, email,
 * plan) or sign the user out everywhere. Extension pages are recognised by their own origin
 * (the welcome page is a tab, so `sender.tab` alone cannot tell them apart).
 */
export function allowedSender(req: WorkerRequest, sender: { url?: string }, extensionBase: string): boolean {
  if (!PAGE_ONLY.has(req.action)) return true;
  // `extensionBase` is runtime.getURL("/"), e.g. "chrome-extension://<id>/" (with the slash, so
  // "chrome-extension://<id>evil" cannot match).
  return typeof sender.url === "string" && extensionBase.endsWith("/") && sender.url.startsWith(extensionBase);
}

/** What the worker accepts as an Idempotency-Key from a content script: a UUID v4 (core/retry.ts). */
export const IDEMPOTENCY_KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/**
 * An AI action with the sender's Idempotency-Key when it is a UUID v4 (core/retry.ts). Anything
 * else is left out and the worker makes a new key, so a bad key never refuses the action.
 */
type AiRequest = Extract<WorkerRequest, { action: "check" | "humanize" | "rewrite" | "translate" }>;
function withKey(req: AiRequest, key: unknown): AiRequest {
  return typeof key === "string" && IDEMPOTENCY_KEY.test(key) ? { ...req, key } : req;
}

/** Validates a message from our own content scripts and pages. Anything else is refused. */
export function parseWorkerRequest(raw: unknown): WorkerRequest | null {
  if (!raw || typeof raw !== "object") return null;
  const m = raw as Record<string, unknown>;
  switch (m.action) {
    case "check":
      if (typeof m.text !== "string") return null;
      if (m.text.trim().length === 0 || m.text.length > MAX_CHECK_CHARS) return null;
      if (m.selection === undefined) {
        const fieldId = fieldIdOf(m.fieldId);
        return withKey(fieldId ? { action: "check", text: m.text, fieldId } : { action: "check", text: m.text }, m.key);
      }
      {
        const selection = validRange(m.text, m.selection);
        return selection ? withKey({ action: "check", text: m.text, selection }, m.key) : null;
      }
    case "humanize": {
      const text = toolText(m.text);
      if (!text || !(VOICES as readonly unknown[]).includes(m.voice)) return null;
      return withKey({ action: "humanize", text, voice: m.voice as Voice }, m.key);
    }
    case "assistAccess":
      return { action: "assistAccess", fetch: m.fetch === true };
    case "basic":
      // The basic check runs in the extension (bg/basic.ts): the text never leaves the browser.
      if (typeof m.text !== "string") return null;
      if (m.text.trim().length === 0 || m.text.length > MAX_CHECK_CHARS) return null;
      {
        // With a field id, a signed-in worker may upload the final text it checked (bg/rules-upload.ts).
        const fieldId = fieldIdOf(m.fieldId);
        return fieldId ? { action: "basic", text: m.text, fieldId } : { action: "basic", text: m.text };
      }
    case "rulesSettle": {
      const fieldId = fieldIdOf(m.fieldId);
      if (!fieldId || !(SETTLE_TRIGGERS as readonly unknown[]).includes(m.trigger)) return null;
      return { action: "rulesSettle", fieldId, trigger: m.trigger as SettleTrigger };
    }
    case "rulesForget": {
      // Yigly was paused or turned off for the site: the field's pending text is dropped, not sent.
      const fieldId = fieldIdOf(m.fieldId);
      return fieldId ? { action: "rulesForget", fieldId } : null;
    }
    case "getResearchConsent":
      return { action: "getResearchConsent" };
    case "setResearchConsent":
      return typeof m.on === "boolean" ? { action: "setResearchConsent", on: m.on } : null;
    case "getAccount":
    case "signIn":
    case "signOut":
    case "font":
      return { action: m.action };
    case "rewrite": {
      const text = toolText(m.text);
      if (!text || !(TONES as readonly unknown[]).includes(m.tone)) return null;
      return withKey({ action: "rewrite", text, tone: m.tone as Tone, fresh: m.fresh === true }, m.key);
    }
    case "translate": {
      const text = toolText(m.text);
      if (!text || normalizeLang(m.target) === null) return null; // an old short code ("bo") still goes through
      return withKey({ action: "translate", text, target: m.target as string }, m.key);
    }
    case "feedback": {
      const payload = cleanFeedback(m.payload);
      return payload ? { action: "feedback", payload } : null;
    }
    // The personal dictionary (src/bg/dictionary.ts). One word at a time, never a list: a sender
    // cannot replace the list, and no action returns it (pages read it from storage.local).
    case "dictionaryAdd":
    case "dictionaryRemove":
      if (typeof m.word !== "string" || m.word.trim() === "" || m.word.length > MAX_DICTIONARY_WORD) return null;
      return { action: m.action, word: m.word };
    case "dictionarySync":
      return { action: "dictionarySync" };
    case "dictionaryDismissed":
      if (typeof m.word !== "string" || m.word.trim() === "" || m.word.length > MAX_DISMISSED_SPAN) return null;
      if (typeof m.textKey !== "string" || !TEXT_KEY.test(m.textKey)) return null;
      return { action: "dictionaryDismissed", word: m.word, textKey: m.textKey };
    case "dictionaryOffer":
      if (typeof m.word !== "string" || m.word.trim() === "" || m.word.length > MAX_DICTIONARY_WORD) return null;
      if (!(OFFER_ANSWERS as readonly unknown[]).includes(m.answer)) return null;
      return { action: "dictionaryOffer", word: m.word, answer: m.answer as OfferAnswer };
    default:
      return null;
  }
}
