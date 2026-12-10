// ============================================
// One AI action, sent at most twice (timeout plan Step 1).
//
// Every AI action (grammar check, rewrite, humanize, translate, write, free try) gets one random
// Idempotency-Key. Each attempt has a time limit: 20 s for short text (≤ 500 characters), 30 s
// otherwise. When an attempt gets no answer (offline, dropped, time limit) or the server says the AI
// was slow or failing (502/503/504, AI_* codes), it is repeated once, silently, after 1 s with the
// same key and body, so the server charges it once. Nothing else is repeated: quota, plan, auth and
// validation errors go to the caller as before, and a "Try again" tap is a new action with a new key.
//
// If the repeat fails too, the panel says which kind of failure it was (failureMessageKey).
// ============================================

import type { MessageKey } from "./i18n";

export const SHORT_TEXT_MAX_CHARS = 500;
export const SHORT_ATTEMPT_MS = 20_000;
export const LONG_ATTEMPT_MS = 30_000;
export const REPEAT_DELAY_MS = 1_000;

/** No HTTP answer: offline, connection dropped. */
export const NETWORK_ERROR = "NETWORK_ERROR";
/** No answer within the attempt's time limit. */
export const CLIENT_TIMEOUT = "CLIENT_TIMEOUT";
/** The caller cancelled; never repeated. */
export const CANCELLED = "CANCELLED";

/** Server codes that mean the AI was slow or failing (backend utils/ai-executor.ts). */
const AI_SLOW_CODES = new Set(["AI_TIMEOUT", "AI_UNAVAILABLE", "AI_PROVIDER_ERROR", "AI_INVALID_RESPONSE"]);
/** Codes a client gives an error response it could not read (a Heroku router page has no JSON). */
const NO_SERVER_CODE = new Set(["", "REQUEST_FAILED", "ERROR"]);

export type FailureKind = "network" | "ai-slow";

/** What a failed attempt looked like: HTTP status (0 = no answer) and error code. */
export interface Failure {
  status: number;
  code: string;
}

function asFailure(e: unknown): Failure | null {
  if (!e || typeof e !== "object") return null;
  const { status, code } = e as Partial<Failure>;
  return typeof code === "string" ? { status: typeof status === "number" ? status : 0, code } : null;
}

/**
 * "network" (no answer) or "ai-slow" (the server or its AI was slow or failing); null for every other
 * failure. A 502/503/504 counts only without a code of its own (Heroku's router) or with an AI_* code:
 * RULES_BUSY, BILLING_UNAVAILABLE and the like keep their own handling and message.
 */
export function failureKind(e: unknown): FailureKind | null {
  const f = asFailure(e);
  if (!f) return null;
  if (f.code === NETWORK_ERROR || f.code === CLIENT_TIMEOUT) return "network";
  if (AI_SLOW_CODES.has(f.code)) return "ai-slow";
  if ((f.status === 502 || f.status === 503 || f.status === 504) && NO_SERVER_CODE.has(f.code)) return "ai-slow";
  return null;
}

/** The interface text for a failure of one of the two kinds; null keeps the caller's own message. */
export function failureMessageKey(e: unknown): MessageKey | null {
  const kind = failureKind(e);
  return kind === "network" ? "editor.err.network" : kind === "ai-slow" ? "editor.err.aiSlow" : null;
}

/** Characters of the user's input in a request body (`text`, or `prompt` for Write). */
export function inputLength(body: unknown): number {
  if (!body || typeof body !== "object") return 0;
  const { text, prompt } = body as { text?: unknown; prompt?: unknown };
  return typeof text === "string" ? text.length : typeof prompt === "string" ? prompt.length : 0;
}

/** One attempt's time limit: 20 s for short input, 30 s otherwise. */
export function attemptLimitMs(chars: number): number {
  return chars <= SHORT_TEXT_MAX_CHARS ? SHORT_ATTEMPT_MS : LONG_ATTEMPT_MS;
}

export interface AttemptOptions {
  /** Time limit of each attempt (attemptLimitMs). */
  limitMs: number;
  /** Builds the error thrown for NETWORK_ERROR, CLIENT_TIMEOUT and CANCELLED. */
  fail: (code: string) => Error;
  /** The caller's own cancel; a cancelled action is never repeated. */
  signal?: AbortSignal;
  delayMs?: number;
}

function isAbort(e: unknown): boolean {
  return !!e && typeof e === "object" && (e as { name?: unknown }).name === "AbortError";
}

async function oneAttempt<T>(attempt: (signal: AbortSignal) => Promise<T>, o: AttemptOptions): Promise<T> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, o.limitMs);
  const cancel = () => controller.abort();
  o.signal?.addEventListener("abort", cancel);
  try {
    return await attempt(controller.signal);
  } catch (e) {
    if (o.signal?.aborted) throw o.fail(CANCELLED);
    if (timedOut) throw o.fail(CLIENT_TIMEOUT);
    // fetch rejects with a TypeError when there is no answer (offline, DNS, dropped, CORS refusal).
    if (e instanceof TypeError || isAbort(e)) throw o.fail(NETWORK_ERROR);
    throw e;
  } finally {
    clearTimeout(timer);
    o.signal?.removeEventListener("abort", cancel);
  }
}

function pause(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(done, ms);
    signal?.addEventListener("abort", done);
    function done() {
      clearTimeout(timer);
      signal?.removeEventListener("abort", done);
      resolve();
    }
  });
}

/**
 * Runs `attempt` with a time limit, and once more after `delayMs` when it failed with no answer or an
 * AI-slow error. The caller sends the same Idempotency-Key and body both times.
 */
export async function withOneRepeat<T>(attempt: (signal: AbortSignal) => Promise<T>, o: AttemptOptions): Promise<T> {
  try {
    return await oneAttempt(attempt, o);
  } catch (e) {
    if (o.signal?.aborted || !failureKind(e)) throw e;
  }
  await pause(o.delayMs ?? REPEAT_DELAY_MS, o.signal);
  if (o.signal?.aborted) throw o.fail(CANCELLED);
  return oneAttempt(attempt, o);
}
