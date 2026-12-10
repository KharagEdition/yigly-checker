/**
 * Where the time of one AI request went, so the `api_request` analytics event
 * (middleware/analytics.middleware.ts) can split its total `latency_ms` into stages:
 *
 *   quota_ms      the word-quota check (plan lookup + Firestore transaction)
 *   before_ai_ms  request start -> first model call starts (auth, rate limit, quota, cache, AI queue)
 *   ai_ms         time spent inside model calls, failed attempts included
 *   ai_calls      model calls made (the model chain can make up to 3; Tibetan grammar can add a choice call)
 *   after_ai_ms   last model call ends -> response finished (parsing, rules, diff, sending)
 *
 * Docs: docs/ai-models/LATENCY-AND-TRANSLATION-2026-12.md.
 *
 * PRIVACY: numbers only. Never a text, a prompt, a reply or a user id. Keyed by the request id.
 *
 * Bounded and short-lived, like analytics/ai-failure-meta.ts: only requests the analytics middleware
 * began are kept (other ids are ignored), an entry nobody takes is dropped after a few minutes or when
 * the map is full.
 */

export interface RequestTimingSummary {
  quota_ms: number | null;
  before_ai_ms: number | null;
  ai_ms: number;
  ai_calls: number;
  after_ai_ms: number | null;
}

interface Entry {
  startedAt: number;
  quotaMs: number | null;
  firstAiStart: number | null;
  lastAiEnd: number | null;
  aiMs: number;
  aiCalls: number;
  expiresAt: number;
}

const TTL_MS = 5 * 60 * 1000;
const MAX_ENTRIES = 5_000;
const MAX_ID_LENGTH = 64;

/** Insertion-ordered, so the first key is always the oldest. */
const store = new Map<string, Entry>();

function live(requestId: string | undefined): Entry | undefined {
  if (!requestId) return undefined;
  const e = store.get(requestId);
  if (!e) return undefined;
  if (e.expiresAt < Date.now()) {
    store.delete(requestId);
    return undefined;
  }
  return e;
}

const ms = (n: number): number => Math.max(0, Math.round(n));

export const requestTimings = {
  /** Starts timing a request. Only begun requests collect timings. */
  begin(requestId: string | undefined, at = Date.now()): void {
    if (!requestId || requestId === 'unknown' || requestId.length > MAX_ID_LENGTH) return;
    store.delete(requestId);
    store.set(requestId, { startedAt: at, quotaMs: null, firstAiStart: null, lastAiEnd: null, aiMs: 0, aiCalls: 0, expiresAt: Date.now() + TTL_MS });
    while (store.size > MAX_ENTRIES) store.delete(store.keys().next().value as string);
  },

  /** The word-quota check took this long. */
  quota(requestId: string | undefined, durationMs: number): void {
    const e = live(requestId);
    if (e) e.quotaMs = (e.quotaMs ?? 0) + durationMs;
  },

  /** One model call ran from `startedAt` to `endedAt` (failed or not). */
  aiCall(requestId: string | undefined, startedAt: number, endedAt = Date.now()): void {
    const e = live(requestId);
    if (!e) return;
    e.aiCalls += 1;
    e.aiMs += Math.max(0, endedAt - startedAt);
    if (e.firstAiStart === null || startedAt < e.firstAiStart) e.firstAiStart = startedAt;
    if (e.lastAiEnd === null || endedAt > e.lastAiEnd) e.lastAiEnd = endedAt;
  },

  /** The stages of a request, removed from the map. `endedAt` is when the response finished. */
  take(requestId: string | undefined, endedAt = Date.now()): RequestTimingSummary | undefined {
    const e = live(requestId);
    if (!e || !requestId) return undefined;
    store.delete(requestId);
    return {
      quota_ms: e.quotaMs === null ? null : ms(e.quotaMs),
      before_ai_ms: e.firstAiStart === null ? null : ms(e.firstAiStart - e.startedAt),
      ai_ms: ms(e.aiMs),
      ai_calls: e.aiCalls,
      after_ai_ms: e.lastAiEnd === null ? null : ms(endedAt - e.lastAiEnd),
    };
  },

  _sizeForTests(): number {
    return store.size;
  },
  _clearForTests(): void {
    store.clear();
  },
};
