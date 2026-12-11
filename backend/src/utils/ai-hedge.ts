/**
 * Hedged second attempt (timeout plan Step 2). Design and recommended values: backend/docs/AI-HEDGING.md.
 *
 * When the first model of a chain has not answered within a "slow" threshold, the next model of the
 * chain starts too. The first valid answer wins and the other call is aborted. Three parts:
 *
 *   latencyStats   rolling p90 of recent first-attempt times per task + model + length bucket, the
 *                  threshold is max(floor, p90) (a default until enough answers were seen);
 *   hedgeBudget    a token bucket: every chain request adds AI_HEDGE_BUDGET_RATIO of a token, a hedge
 *                  costs one, so an outage cannot double the AI spend;
 *   raceHedged     runs the first attempt, and at the threshold (if allowed) the second, and settles
 *                  on the first success, aborting the loser;
 *   hedgedStream   the same for a stream, decided before the first chunk only: after a chunk has been
 *                  passed on, one stream runs to the client and nothing is hedged.
 *
 * PRIVACY: numbers and our own model names only. Never a text, a prompt or a reply.
 */

import { env } from '../config/env';

// -- Config ------------------------------------------------------------------------------------------

export interface HedgeConfig {
  enabled: boolean;
  floorMs: number;
  defaultMs: number;
  minSamples: number;
  budgetRatio: number;
  budgetBurst: number;
  minRemainingMs: number;
}

export function hedgeConfig(): HedgeConfig {
  return {
    enabled: env.AI_HEDGE_ENABLED === true,
    floorMs: env.AI_HEDGE_FLOOR_MS,
    defaultMs: env.AI_HEDGE_DEFAULT_MS,
    minSamples: env.AI_HEDGE_MIN_SAMPLES,
    budgetRatio: env.AI_HEDGE_BUDGET_RATIO,
    budgetBurst: env.AI_HEDGE_BUDGET_BURST,
    minRemainingMs: env.AI_HEDGE_MIN_REMAINING_MS,
  };
}

// -- Threshold: rolling p90 ----------------------------------------------------------------------------

/** Answers kept per key. */
export const LATENCY_WINDOW = 200;
/** The threshold is at most this share of the first attempt's time limit. */
export const HEDGE_MAX_SHARE = 0.6;
/** Keys kept (task x model x length bucket is far fewer; this only bounds memory). */
const MAX_KEYS = 200;

/** Same steps as the AI time budget (utils/ai.error.ts calcAiTimeout) and `length_bucket` in analytics. */
export function hedgeLengthBucket(chars: number): string {
  if (chars <= 100) return 'short';
  if (chars <= 500) return 'medium';
  if (chars <= 1500) return 'long';
  return 'xlong';
}

export function latencyKey(task: string | undefined, model: string, textLength: number): string {
  return `${task ?? 'default'}|${model}|${hedgeLengthBucket(textLength)}`;
}

/** Ring buffer of durations per key. Insertion-ordered map, so the first key is the oldest. */
const windows = new Map<string, { samples: number[]; next: number }>();

/** p-th percentile (0..1) by nearest rank. */
export function percentile(values: readonly number[], p: number): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.ceil(p * sorted.length);
  return sorted[Math.min(sorted.length - 1, Math.max(0, rank - 1))];
}

export const latencyStats = {
  /** A first attempt took `ms` (it answered, or it was still running when the hedge won). */
  record(key: string, ms: number): void {
    if (!Number.isFinite(ms) || ms < 0) return;
    let w = windows.get(key);
    if (!w) {
      w = { samples: [], next: 0 };
      windows.set(key, w);
      while (windows.size > MAX_KEYS) windows.delete(windows.keys().next().value as string);
    }
    if (w.samples.length < LATENCY_WINDOW) w.samples.push(Math.round(ms));
    else w.samples[w.next] = Math.round(ms);
    w.next = (w.next + 1) % LATENCY_WINDOW;
  },

  /** The "slow" threshold for a key: max(floor, p90), or max(floor, default) with too few answers. */
  threshold(key: string, cfg: HedgeConfig = hedgeConfig()): number {
    const samples = windows.get(key)?.samples ?? [];
    const base = samples.length >= cfg.minSamples ? percentile(samples, 0.9) : cfg.defaultMs;
    return Math.max(cfg.floorMs, base);
  },

  /**
   * The threshold for one call: the key's threshold, but at most HEDGE_MAX_SHARE of the first attempt's
   * time limit (never below the floor), so the hedge starts while the first attempt still has time left.
   * A threshold at or past the limit would never fire: the first attempt would time out first.
   */
  thresholdFor(key: string, attemptTimeoutMs: number, cfg: HedgeConfig = hedgeConfig()): number {
    const cap = Math.max(cfg.floorMs, Math.round(attemptTimeoutMs * HEDGE_MAX_SHARE));
    return Math.min(latencyStats.threshold(key, cfg), cap);
  },

  _samplesForTests(key: string): number[] {
    return [...(windows.get(key)?.samples ?? [])];
  },
  _clearForTests(): void {
    windows.clear();
  },
};

// -- Budget: token bucket ---------------------------------------------------------------------------

let tokens: number | null = null;

export const hedgeBudget = {
  /** One chain request that could hedge: adds `ratio` of a token, up to `burst`. */
  noteRequest(cfg: HedgeConfig = hedgeConfig()): void {
    const cap = Math.max(cfg.budgetBurst, 1);
    if (tokens === null) tokens = cfg.budgetBurst;
    tokens = Math.min(cap, tokens + cfg.budgetRatio);
  },

  /** Takes one token if there is one. */
  tryTake(cfg: HedgeConfig = hedgeConfig()): boolean {
    if (tokens === null) tokens = cfg.budgetBurst;
    // The epsilon: ten requests at ratio 0.1 add 0.9999999999999999, which is one token.
    if (tokens < 1 - 1e-9) return false;
    tokens = Math.max(0, tokens - 1);
    return true;
  },

  _tokensForTests(): number | null {
    return tokens;
  },
  _resetForTests(): void {
    tokens = null;
  },
};

// -- The race ---------------------------------------------------------------------------------------

export type AttemptOutcome<T> =
  | { ok: true; value: T; ms: number }
  | { ok: false; error: unknown; ms: number; /** We aborted it because the other attempt won. */ aborted: boolean };

export interface HedgeRaceResult<T> {
  /** Which attempt answered; null when every attempt that started failed. */
  winner: 'first' | 'second' | null;
  value?: T;
  hedgeFired: boolean;
  first: AttemptOutcome<T>;
  /** Present only when the hedge fired. */
  second?: AttemptOutcome<T>;
}

export interface HedgeRaceOptions<T> {
  /** Starts the first attempt. It must honour the controller (abort = stop and reject). */
  first: (controller: AbortController) => Promise<T>;
  /** Starts the hedge. Same contract. */
  second: (controller: AbortController) => Promise<T>;
  /** When to consider the first attempt slow (ms after it started). */
  thresholdMs: number;
  /** Asked once, at the threshold, if the first attempt is still running: may the hedge start? */
  mayHedge: () => boolean;
  /** Called when the hedge starts (for logs and timings). */
  onHedgeStart?: () => void;
}

/**
 * Runs `first`; if it is still running after `thresholdMs` and `mayHedge()` says yes, runs `second` too.
 * Resolves with the first success (the other attempt is aborted), or, when every attempt that started
 * failed, with winner null and each outcome. Never rejects.
 */
export function raceHedged<T>(opts: HedgeRaceOptions<T>): Promise<HedgeRaceResult<T>> {
  return new Promise(resolve => {
    const firstCtl = new AbortController();
    const secondCtl = new AbortController();
    const firstStart = Date.now();
    let secondStart = 0;
    let firstOutcome: AttemptOutcome<T> | undefined;
    let secondOutcome: AttemptOutcome<T> | undefined;
    let hedgeFired = false;
    let done = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const finish = (winner: 'first' | 'second' | null, value?: T): void => {
      if (done) return;
      done = true;
      if (timer) clearTimeout(timer);
      const now = Date.now();
      if (winner === 'first' && hedgeFired && !secondOutcome) {
        secondOutcome = { ok: false, error: new Error('hedge lost'), ms: now - secondStart, aborted: true };
        secondCtl.abort();
      }
      if (winner === 'second' && !firstOutcome) {
        firstOutcome = { ok: false, error: new Error('hedge won'), ms: now - firstStart, aborted: true };
        firstCtl.abort();
      }
      resolve({
        winner,
        value,
        hedgeFired,
        first: firstOutcome as AttemptOutcome<T>,
        ...(hedgeFired ? { second: secondOutcome as AttemptOutcome<T> } : {}),
      });
    };

    const settleIfAllFailed = (): void => {
      if (done) return;
      const firstFailed = firstOutcome && !firstOutcome.ok;
      const secondFailedOrNone = !hedgeFired || (secondOutcome && !secondOutcome.ok);
      // Before the threshold the hedge can still start; a failed first attempt ends the race at once
      // (the chain's ordinary fallback takes over), so the timer is cleared in finish().
      if (firstFailed && secondFailedOrNone) finish(null);
    };

    Promise.resolve()
      .then(() => opts.first(firstCtl))
      .then(
        value => {
          if (done) return;
          firstOutcome = { ok: true, value, ms: Date.now() - firstStart };
          finish('first', value);
        },
        error => {
          if (done) return;
          firstOutcome = { ok: false, error, ms: Date.now() - firstStart, aborted: false };
          settleIfAllFailed();
        },
      );

    timer = setTimeout(() => {
      timer = undefined;
      if (done || firstOutcome) return;
      if (!opts.mayHedge()) return;
      hedgeFired = true;
      secondStart = Date.now();
      opts.onHedgeStart?.();
      Promise.resolve()
        .then(() => opts.second(secondCtl))
        .then(
          value => {
            if (done) return;
            secondOutcome = { ok: true, value, ms: Date.now() - secondStart };
            finish('second', value);
          },
          error => {
            if (done) return;
            secondOutcome = { ok: false, error, ms: Date.now() - secondStart, aborted: false };
            settleIfAllFailed();
          },
        );
    }, Math.max(0, opts.thresholdMs));
  });
}

// -- Streams: hedge before the first chunk only ------------------------------------------------------

export interface HedgedStreamOptions {
  first: (signal: AbortSignal) => AsyncIterable<string>;
  second: (signal: AbortSignal) => AsyncIterable<string>;
  thresholdMs: number;
  mayHedge: () => boolean;
  /** Told which stream is passed on to the client, once, and whether a hedge started. */
  onDecided?: (info: { winner: 'first' | 'second'; hedgeFired: boolean; firstChunkMs: number }) => void;
}

type Pulled = { which: 'first' | 'second'; result: IteratorResult<string> } | { which: 'first' | 'second'; error: unknown };

/**
 * A stream that may be hedged before its first chunk. Until a chunk (or the end) arrives, the
 * first stream can be joined by a second one at the threshold; the first to produce a chunk is passed
 * on and the other is aborted. After that only the chosen stream runs: two streams never reach the
 * client, and nothing is hedged once a byte has been sent.
 */
export async function* hedgedStream(opts: HedgedStreamOptions): AsyncGenerator<string> {
  const ctl = { first: new AbortController(), second: new AbortController() };
  const its: Partial<Record<'first' | 'second', AsyncIterator<string>>> = {};
  const started = Date.now();
  const pending = new Map<'first' | 'second', Promise<Pulled>>();
  let hedgeFired = false;

  const pull = (which: 'first' | 'second'): Promise<Pulled> =>
    (its[which] as AsyncIterator<string>).next().then(
      result => ({ which, result }),
      error => ({ which, error }),
    );

  its.first = opts.first(ctl.first.signal)[Symbol.asyncIterator]();
  pending.set('first', pull('first'));

  let timer: ReturnType<typeof setTimeout> | undefined;
  const hedgeTick = new Promise<'tick'>(resolve => {
    timer = setTimeout(() => resolve('tick'), Math.max(0, opts.thresholdMs));
  });

  let chosen: 'first' | 'second' | null = null;
  let firstChunk: IteratorResult<string> | null = null;
  let lastError: unknown;
  let tickUsed = false;

  try {
    while (!chosen) {
      if (!pending.size) throw lastError ?? new Error('no stream');
      const racers: Promise<Pulled | 'tick'>[] = [...pending.values()];
      if (!tickUsed) racers.push(hedgeTick);
      const got = await Promise.race(racers);
      if (got === 'tick') {
        tickUsed = true;
        if (!hedgeFired && opts.mayHedge()) {
          hedgeFired = true;
          its.second = opts.second(ctl.second.signal)[Symbol.asyncIterator]();
          pending.set('second', pull('second'));
        }
        continue;
      }
      pending.delete(got.which);
      if ('error' in got) {
        lastError = got.error;
        continue;
      }
      chosen = got.which;
      firstChunk = got.result;
    }
  } finally {
    if (timer) clearTimeout(timer);
  }

  const loser = chosen === 'first' ? 'second' : 'first';
  if (its[loser]) {
    ctl[loser].abort();
    void its[loser]!.return?.()?.catch?.(() => undefined);
    pending.get(loser)?.catch(() => undefined);
  }
  opts.onDecided?.({ winner: chosen, hedgeFired, firstChunkMs: Date.now() - started });

  if (!firstChunk || firstChunk.done) return;
  const it = its[chosen] as AsyncIterator<string>;
  let ended = false;
  try {
    if (firstChunk.value) yield firstChunk.value;
    while (true) {
      const next = await it.next();
      if (next.done) {
        ended = true;
        return;
      }
      if (next.value) yield next.value;
    }
  } finally {
    // The consumer stopped early (client gone, break) or the stream threw: stop the provider stream
    // too, so it does not keep generating, and billing, until the provider ends it.
    if (!ended) {
      ctl[chosen].abort();
      void Promise.resolve(it.return?.()).catch(() => undefined);
    }
  }
}
