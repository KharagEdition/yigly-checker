// The one silent repeat of an AI action (timeout plan Step 1; Desktop api.rs with_one_retry).
// A request that got no answer (no connection, dropped, this extension's time limit) or a server
// answer that the AI failed or was slow (502/503/504, AI_* codes) is sent once more after
// AI_RETRY_MS, with the same Idempotency-Key and the same body, so the server does not charge it
// twice. Never more than once, never after the user's plan, quota, sign-in or text was refused.
// A new user action (including "Try again") gets a new key.

import type { WorkerError, WorkerResult } from "../bg/wire";
import { t } from "../i18n";

/** How long to wait before the one repeat (Desktop api.rs RETRY_AFTER). */
export const AI_RETRY_MS = 1500;

/** The AI provider failed or was slow: the server's codes for it. */
const AI_SLOW_CODES = new Set(["AI_PROVIDER_ERROR", "AI_INVALID_RESPONSE", "AI_UNAVAILABLE", "AI_TIMEOUT"]);

/** What kind of hiccup a failure is, if it is one: what the user is told when the repeat fails too. */
export type FailureKind = "network" | "ai_slow";

export function failureKind(e: WorkerError): FailureKind | null {
  if (e.kind === "network") return "network";
  if (e.kind !== "server") return null;
  if (e.code !== undefined && AI_SLOW_CODES.has(e.code)) return "ai_slow";
  // A gateway error (Heroku's router, no JSON body) or the server's generic code on one.
  if ((e.code === undefined || e.code === "REQUEST_FAILED") && e.status !== undefined && e.status >= 502 && e.status <= 504) return "ai_slow";
  return null;
}

/** The message for a hiccup whose repeat failed too; null for any other error (shown as before). */
export function hiccupText(e: WorkerError): string | null {
  const kind = failureKind(e);
  if (kind === "network") return t("error.network");
  if (kind === "ai_slow") return t("error.aiSlow");
  return null;
}

/** A random Idempotency-Key (UUID v4), never made from the text. */
export function newIdempotencyKey(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = ((b[6] ?? 0) & 0x0f) | 0x40;
  b[8] = ((b[8] ?? 0) & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/**
 * Sends `attempt(key)` and, after a hiccup, once more with the same key after AI_RETRY_MS, unless
 * `goOn()` says the answer is no longer wanted (the user typed or left). `hiccup` decides what is
 * worth one more try (default: a failure with a failureKind).
 */
export async function withOneRetry<T>(
  attempt: (key: string) => Promise<WorkerResult<T>>,
  opts: { goOn?: () => boolean; hiccup?: (res: WorkerResult<T>) => boolean } = {},
): Promise<WorkerResult<T>> {
  const key = newIdempotencyKey();
  const hiccup = opts.hiccup ?? ((r: WorkerResult<T>) => !r.ok && failureKind(r.error) !== null);
  const first = await attempt(key);
  if (!hiccup(first)) return first;
  await new Promise((r) => setTimeout(r, AI_RETRY_MS));
  if (opts.goOn && !opts.goOn()) return first;
  return attempt(key);
}
