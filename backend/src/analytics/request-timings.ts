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
 * and, for the model chain, which model went first, how long it took, whether a hedged second attempt
 * ran and who answered (hedge_fired, hedge_won, hedge_count, first_provider, first_model,
 * first_attempt_ms, threshold_ms, answered_provider, answered_model: backend/docs/AI-HEDGING.md).
 * With a hedge, two calls overlap, so ai_ms (the sum of call times) can exceed the wall time.
 *
 * Long texts (backend/docs/LONG-TEXT-CHUNKING.md), set only when they happened:
 *   chunk_count             pieces a long text was split into (null: sent whole)
 *   chunk_cache_hits        pieces answered from the response cache
 *   time_to_first_chunk_ms  request start -> first piece answered, or first streamed text sent
 *   streamed                the answer was streamed (server-sent events)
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
  chunk_count: number | null;
  chunk_cache_hits: number | null;
  time_to_first_chunk_ms: number | null;
  streamed: boolean;
  /**
   * Model chain and hedging (timeout plan Step 2, utils/ai-hedge.ts). Null when the request made no
   * chain call. With several chain calls in one request (Tibetan choice call, Step 3 chunks): the
   * `first_*` and `threshold_ms` fields describe the first call, `answered_*` the last answer, and
   * `hedge_fired` / `hedge_won` are true when any call hedged / was answered by its hedge.
   */
  hedge_fired: boolean | null;
  hedge_won: boolean | null;
  hedge_count: number | null;
  first_provider: string | null;
  first_model: string | null;
  first_attempt_ms: number | null;
  threshold_ms: number | null;
  answered_provider: string | null;
  answered_model: string | null;
}

/** What one chain call reports (see RequestTimingSummary). Names and numbers only. */
export interface ChainCallNote {
  firstProvider: string;
  firstModel: string;
  /** How long the first attempt ran: until it answered, failed or was aborted for the hedge. */
  firstAttemptMs: number | null;
  /** The "slow" threshold used; null when hedging is off or the chain had no model to hedge with. */
  thresholdMs: number | null;
  hedgeFired: boolean;
  hedgeWon: boolean;
  answeredProvider: string | null;
  answeredModel: string | null;
}

interface Entry {
  startedAt: number;
  quotaMs: number | null;
  firstAiStart: number | null;
  lastAiEnd: number | null;
  aiMs: number;
  aiCalls: number;
  chunkCount: number | null;
  chunkCacheHits: number | null;
  firstChunkAt: number | null;
  streamed: boolean;
  chain: {
    first: ChainCallNote;
    hedgeFired: boolean;
    hedgeWon: boolean;
    hedgeCount: number;
    answeredProvider: string | null;
    answeredModel: string | null;
  } | null;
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
    store.set(requestId, { startedAt: at, quotaMs: null, firstAiStart: null, lastAiEnd: null, aiMs: 0, aiCalls: 0, chain: null, chunkCount: null, chunkCacheHits: null, firstChunkAt: null, streamed: false, expiresAt: Date.now() + TTL_MS });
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

  /** A long text was split into `count` pieces, `cacheHits` of them answered from the cache. */
  chunks(requestId: string | undefined, count: number, cacheHits: number): void {
    const e = live(requestId);
    if (!e) return;
    e.chunkCount = count;
    e.chunkCacheHits = cacheHits;
  },

  /** The first piece of the answer is ready (a chunk answered, or the first streamed text sent). */
  firstChunk(requestId: string | undefined, at = Date.now()): void {
    const e = live(requestId);
    if (e && (e.firstChunkAt === null || at < e.firstChunkAt)) e.firstChunkAt = at;
  },

  /** The answer is streamed as server-sent events. */
  streamed(requestId: string | undefined): void {
    const e = live(requestId);
    if (e) e.streamed = true;
  },

  /** One model-chain call ended (answered or not): who went first, whether it hedged, who answered. */
  chainCall(requestId: string | undefined, note: ChainCallNote): void {
    const e = live(requestId);
    if (!e) return;
    if (!e.chain) {
      e.chain = { first: { ...note }, hedgeFired: false, hedgeWon: false, hedgeCount: 0, answeredProvider: null, answeredModel: null };
    }
    if (note.hedgeFired) {
      e.chain.hedgeFired = true;
      e.chain.hedgeCount += 1;
    }
    if (note.hedgeWon) e.chain.hedgeWon = true;
    if (note.answeredModel) {
      e.chain.answeredProvider = note.answeredProvider;
      e.chain.answeredModel = note.answeredModel;
    }
  },

  /** The stages of a request, removed from the map. `endedAt` is when the response finished. */
  take(requestId: string | undefined, endedAt = Date.now()): RequestTimingSummary | undefined {
    const e = live(requestId);
    if (!e || !requestId) return undefined;
    store.delete(requestId);
    const c = e.chain;
    return {
      quota_ms: e.quotaMs === null ? null : ms(e.quotaMs),
      before_ai_ms: e.firstAiStart === null ? null : ms(e.firstAiStart - e.startedAt),
      ai_ms: ms(e.aiMs),
      ai_calls: e.aiCalls,
      after_ai_ms: e.lastAiEnd === null ? null : ms(endedAt - e.lastAiEnd),
      chunk_count: e.chunkCount,
      chunk_cache_hits: e.chunkCacheHits,
      time_to_first_chunk_ms: e.firstChunkAt === null ? null : ms(e.firstChunkAt - e.startedAt),
      streamed: e.streamed,
      hedge_fired: c ? c.hedgeFired : null,
      hedge_won: c ? c.hedgeWon : null,
      hedge_count: c ? c.hedgeCount : null,
      first_provider: c ? c.first.firstProvider : null,
      first_model: c ? c.first.firstModel : null,
      first_attempt_ms: c && c.first.firstAttemptMs !== null ? ms(c.first.firstAttemptMs) : null,
      threshold_ms: c && c.first.thresholdMs !== null ? ms(c.first.thresholdMs) : null,
      answered_provider: c ? c.answeredProvider : null,
      answered_model: c ? c.answeredModel : null,
    };
  },

  _sizeForTests(): number {
    return store.size;
  },
  _clearForTests(): void {
    store.clear();
  },
};
