/**
 * Hedged second attempt in the model chain (timeout plan Step 2), end to end through executeAiCall.
 * Fake providers on fake timers: every call answers (or fails) after a set time and stops on abort.
 * No network.
 *
 * English chain plan (MAX_CALLS_PER_REQUEST = 3): ling-3.0-flash -> deepseek-v4-flash -> Gemini.
 * A short text (40 chars) has a 10 s budget and a 4 s limit per attempt, so the threshold is the
 * floor (2.5 s) until real answers are known.
 */

import type { BaseMessage } from '@langchain/core/messages';
import { AppError } from '../../src/middleware/error.middleware';

jest.mock('../../src/config/firebase', () => ({ firestoreDb: {}, firebaseAuth: {}, firebaseMessaging: {} }));

type Plan = { ms: number; reply: string | Error };

/** What each model does on its Nth call. */
const plans: Record<string, Plan[]> = {};
const calls: string[] = [];
const aborted: string[] = [];
const factoryArgs: Array<{ model: string; options: { onTokenUsage?: (u: unknown) => Promise<void> } | undefined }> = [];

jest.mock('../../src/providers/ai/ai.factory', () => ({
  getAiProvider: jest.fn(),
  getAiProviderForTask: jest.fn(),
  getAiProviderForModel: jest.fn((model: string, options?: { onTokenUsage?: (u: unknown) => Promise<void> }) => {
    factoryArgs.push({ model, options });
    return {
      model: {},
      stream: jest.fn(),
      invoke: jest.fn((_m: unknown, opts?: { signal?: AbortSignal }) => {
        calls.push(model);
        const seen = calls.filter(c => c === model).length;
        const list = plans[model] ?? [{ ms: 100, reply: 'default reply' }];
        const p = list[Math.min(seen - 1, list.length - 1)];
        return new Promise<string>((resolve, reject) => {
          const t = setTimeout(() => {
            if (p.reply instanceof Error) return reject(p.reply);
            // As UsageTrackingAiProvider does: usage is reported when the reply arrives.
            void options?.onTokenUsage?.({ inputTokens: 1, outputTokens: 1, totalTokens: 2, systemTokens: 0 });
            resolve(p.reply);
          }, p.ms);
          opts?.signal?.addEventListener('abort', () => {
            clearTimeout(t);
            aborted.push(model);
            reject(new Error('Request was aborted.'));
          });
        });
      }),
    };
  }),
  resetAiProvider: jest.fn(),
}));

import { env } from '../../src/config/env';
import { executeAiCall, hedgeIndex, type AiCallResult } from '../../src/utils/ai-executor';
import { hedgeBudget, latencyKey, latencyStats } from '../../src/utils/ai-hedge';
import { requestTimings } from '../../src/analytics/request-timings';
import * as aiMonitor from '../../src/utils/ai-monitor';

const LING = 'inclusionai/ling-3.0-flash';
const DS_FLASH = 'deepseek/deepseek-v4-flash';
const DS_FLASH_41 = 'deepseek/deepseek-v4.1-flash';
const GEMINI = 'gemini-2.5-flash-lite';

const messages = [{ content: 'system' }, { content: 'text' }] as unknown as BaseMessage[];

let reqN = 0;

/** Runs one request to the end on fake timers; returns the reply (or error), the result and the analytics note. */
async function run(extra: Partial<Parameters<typeof executeAiCall>[0]> = {}, advanceMs = 30_000) {
  const requestId = `req-${++reqN}`;
  requestTimings.begin(requestId, Date.now());
  let result: AiCallResult | undefined;
  const p = executeAiCall({
    service: 'grammar', messages, textLength: 40, task: 'grammar', language: 'en', requestId,
    onResult: r => { result = r; },
    ...extra,
  }).then(v => v, (e: unknown) => e);
  await jest.advanceTimersByTimeAsync(advanceMs);
  const out = await p;
  return { out, result, timings: requestTimings.take(requestId) };
}

describe('model chain with hedging', () => {
  const original = {
    key: env.OPENROUTER_API_KEY,
    enabled: env.AI_ENGLISH_CHAIN_ENABLED,
    delay: env.AI_CHAIN_RETRY_DELAY_MS,
    gemini: env.GEMINI_API_KEY,
    hedge: env.AI_HEDGE_ENABLED,
    floor: env.AI_HEDGE_FLOOR_MS,
    def: env.AI_HEDGE_DEFAULT_MS,
    ratio: env.AI_HEDGE_BUDGET_RATIO,
    burst: env.AI_HEDGE_BUDGET_BURST,
    remaining: env.AI_HEDGE_MIN_REMAINING_MS,
  };

  beforeEach(() => {
    jest.useFakeTimers();
    env.OPENROUTER_API_KEY = 'test-openrouter-key';
    env.AI_ENGLISH_CHAIN_ENABLED = true;
    env.AI_CHAIN_RETRY_DELAY_MS = '0';
    env.GEMINI_API_KEY = 'test-gemini-key';
    env.AI_HEDGE_ENABLED = true;
    env.AI_HEDGE_FLOOR_MS = 2_500;
    env.AI_HEDGE_DEFAULT_MS = 4_000;
    env.AI_HEDGE_BUDGET_RATIO = 0.1;
    env.AI_HEDGE_BUDGET_BURST = 3;
    env.AI_HEDGE_MIN_REMAINING_MS = 3_000;
    calls.length = 0;
    aborted.length = 0;
    factoryArgs.length = 0;
    Object.keys(plans).forEach(k => delete plans[k]);
    latencyStats._clearForTests();
    hedgeBudget._resetForTests();
  });

  afterEach(() => jest.useRealTimers());

  afterAll(() => {
    env.OPENROUTER_API_KEY = original.key;
    env.AI_ENGLISH_CHAIN_ENABLED = original.enabled;
    env.AI_CHAIN_RETRY_DELAY_MS = original.delay;
    env.GEMINI_API_KEY = original.gemini;
    env.AI_HEDGE_ENABLED = original.hedge;
    env.AI_HEDGE_FLOOR_MS = original.floor;
    env.AI_HEDGE_DEFAULT_MS = original.def;
    env.AI_HEDGE_BUDGET_RATIO = original.ratio;
    env.AI_HEDGE_BUDGET_BURST = original.burst;
    env.AI_HEDGE_MIN_REMAINING_MS = original.remaining;
  });

  it('picks the next planned call on another model for the hedge', () => {
    expect(hedgeIndex([{ model: 'a' }, { model: 'b' }, { model: 'c' }])).toBe(1);
    expect(hedgeIndex([{ model: 'a' }, { model: 'a' }, { model: 'c' }])).toBe(2);
    expect(hedgeIndex([{ model: 'a' }, { model: 'a' }])).toBe(-1);
    expect(hedgeIndex([{ model: 'a' }])).toBe(-1);
  });

  // ── flag off: today's behaviour ────────────────────────────────────────────

  it('flag off: a slow first model is waited for, nothing else starts', async () => {
    env.AI_HEDGE_ENABLED = false;
    plans[LING] = [{ ms: 3_900, reply: 'ling reply' }];
    const { out, result, timings } = await run();
    expect(out).toBe('ling reply');
    expect(calls).toEqual([LING]);
    expect(aborted).toEqual([]);
    expect(result).toEqual({ model: LING, provider: 'openrouter', attempts: 1, fallbackUsed: false });
    expect(timings).toMatchObject({
      hedge_fired: false, hedge_won: false, hedge_count: 0, threshold_ms: null,
      first_provider: 'openrouter', first_model: LING, first_attempt_ms: 3_900,
      answered_provider: 'openrouter', answered_model: LING,
    });
  });

  it('flag off: a first model past its time limit falls back as before (one call at a time)', async () => {
    env.AI_HEDGE_ENABLED = false;
    plans[LING] = [{ ms: 60_000, reply: 'too late' }];
    plans[DS_FLASH] = [{ ms: 500, reply: 'deepseek reply' }];
    const { out, result } = await run();
    expect(out).toBe('deepseek reply');
    expect(calls).toEqual([LING, DS_FLASH]);
    expect(result).toEqual({ model: DS_FLASH, provider: 'openrouter', attempts: 2, fallbackUsed: true });
  });

  it('flag off: the usage callback is passed through untouched', async () => {
    env.AI_HEDGE_ENABLED = false;
    const onTokenUsage = jest.fn(async () => undefined);
    await run({ usageOptions: { uid: 'u1', onTokenUsage } });
    expect(factoryArgs[0].options?.onTokenUsage).toBe(onTokenUsage);
  });

  it('flag off: callMs is the provider call alone, not validate (as before hedging)', async () => {
    env.AI_HEDGE_ENABLED = false;
    plans[LING] = [{ ms: 1_000, reply: 'ling reply' }];
    const answered = jest.spyOn(aiMonitor, 'recordAiAnswer');
    // A slow validate (500 ms) must not count as model time.
    const validate = () => new Promise<void>(resolve => setTimeout(resolve, 500));
    const { out, timings } = await run({ validate });
    expect(out).toBe('ling reply');
    expect(answered).toHaveBeenCalledWith(expect.objectContaining({ model: LING, callMs: 1_000 }));
    expect(timings?.first_attempt_ms).toBe(1_000);
    answered.mockRestore();
  });

  // ── flag on ─────────────────────────────────────────────────────────────────

  it('does not hedge before the threshold', async () => {
    plans[LING] = [{ ms: 2_499, reply: 'ling reply' }];
    const { out, timings } = await run();
    expect(out).toBe('ling reply');
    expect(calls).toEqual([LING]);
    expect(timings).toMatchObject({ hedge_fired: false, threshold_ms: 2_500, first_attempt_ms: 2_499 });
  });

  it('hedges at the threshold; the faster hedge wins and the first call is aborted', async () => {
    plans[LING] = [{ ms: 9_000, reply: 'ling reply' }];
    plans[DS_FLASH] = [{ ms: 800, reply: 'deepseek reply' }];
    const { out, result, timings } = await run();
    expect(out).toBe('deepseek reply');
    expect(calls).toEqual([LING, DS_FLASH]);
    expect(aborted).toEqual([LING]);
    expect(result).toEqual({ model: DS_FLASH, provider: 'openrouter', attempts: 2, fallbackUsed: true });
    expect(timings).toMatchObject({
      hedge_fired: true, hedge_won: true, hedge_count: 1,
      first_provider: 'openrouter', first_model: LING, first_attempt_ms: 3_300, threshold_ms: 2_500,
      answered_provider: 'openrouter', answered_model: DS_FLASH,
    });
    // The aborted first call's time so far is kept as a (lower-bound) sample.
    expect(latencyStats._samplesForTests(latencyKey('grammar', LING, 40))).toEqual([3_300]);
  });

  it('the first call still wins when it answers before the hedge; the hedge is aborted', async () => {
    plans[LING] = [{ ms: 3_000, reply: 'ling reply' }];
    plans[DS_FLASH] = [{ ms: 2_000, reply: 'deepseek reply' }];
    const { out, result, timings } = await run();
    expect(out).toBe('ling reply');
    expect(aborted).toEqual([DS_FLASH]);
    expect(result).toEqual({ model: LING, provider: 'openrouter', attempts: 2, fallbackUsed: false });
    expect(timings).toMatchObject({ hedge_fired: true, hedge_won: false, answered_model: LING, first_attempt_ms: 3_000 });
  });

  it('a reply that fails validation does not win: the other call answers', async () => {
    plans[LING] = [{ ms: 3_000, reply: 'not json' }];
    plans[DS_FLASH] = [{ ms: 2_000, reply: '{"ok":true}' }];
    const validate = (r: string) => { JSON.parse(r); };
    const { out, result } = await run({ validate });
    expect(out).toBe('{"ok":true}');
    expect(result?.model).toBe(DS_FLASH);
  });

  it('both fail: the chain goes on to its last step (Gemini), still at most 3 calls', async () => {
    plans[LING] = [{ ms: 3_000, reply: new Error('503 unavailable') }];
    plans[DS_FLASH] = [{ ms: 1_000, reply: new Error('502 bad gateway') }];
    plans[GEMINI] = [{ ms: 500, reply: 'gemini reply' }];
    const { out, result, timings } = await run();
    expect(out).toBe('gemini reply');
    expect(calls).toEqual([LING, DS_FLASH, GEMINI]);
    expect(calls).not.toContain(DS_FLASH_41);
    expect(result).toEqual({ model: GEMINI, provider: 'gemini', attempts: 3, fallbackUsed: true });
    expect(timings).toMatchObject({ hedge_fired: true, hedge_won: false, answered_model: GEMINI });
  });

  it('everything fails: the usual error', async () => {
    plans[LING] = [{ ms: 3_000, reply: new Error('503 unavailable') }];
    plans[DS_FLASH] = [{ ms: 1_000, reply: new Error('503 unavailable') }];
    plans[GEMINI] = [{ ms: 500, reply: new Error('503 unavailable') }];
    const { out, timings } = await run();
    expect(out).toBeInstanceOf(AppError);
    expect(timings).toMatchObject({ hedge_fired: true, answered_model: null });
  });

  it('a first model that fails fast falls back as before: no hedge, no budget used', async () => {
    plans[LING] = [{ ms: 300, reply: new Error('503 unavailable') }];
    plans[DS_FLASH] = [{ ms: 500, reply: 'deepseek reply' }];
    const before = hedgeBudget._tokensForTests();
    const { out, timings } = await run();
    expect(out).toBe('deepseek reply');
    expect(calls).toEqual([LING, DS_FLASH]);
    expect(timings).toMatchObject({ hedge_fired: false });
    expect(before === null || (hedgeBudget._tokensForTests() as number) >= before).toBe(true);
  });

  it('the budget caps hedges: with the bucket empty, a slow first call is waited for', async () => {
    env.AI_HEDGE_BUDGET_BURST = 1;
    env.AI_HEDGE_BUDGET_RATIO = 0;
    plans[LING] = [{ ms: 3_500, reply: 'ling reply' }];
    plans[DS_FLASH] = [{ ms: 100, reply: 'deepseek reply' }];
    const first = await run();
    expect(first.out).toBe('deepseek reply'); // the one token
    calls.length = 0;
    const second = await run();
    expect(second.out).toBe('ling reply');
    expect(calls).toEqual([LING]);
    expect(second.timings).toMatchObject({ hedge_fired: false, threshold_ms: 2_500 });
  });

  it('no hedge when too little of the deadline is left', async () => {
    plans[LING] = [{ ms: 3_500, reply: 'ling reply' }];
    plans[DS_FLASH] = [{ ms: 100, reply: 'deepseek reply' }];
    // Arrived 5 s ago (queueing): 5 s left of 10, the hedge would start with 2.5 s left (< 3 s).
    const { out } = await run({ startedAt: Date.now() - 5_000 });
    expect(out).toBe('ling reply');
    expect(calls).toEqual([LING]);
  });

  it('the threshold follows recent answers (p90), so a model that is usually slow is not hedged at once', async () => {
    const key = latencyKey('grammar', LING, 40);
    for (let i = 0; i < 30; i++) latencyStats.record(key, 2_000 + i * 50); // p90 = 3,300
    plans[LING] = [{ ms: 3_000, reply: 'ling reply' }];
    plans[DS_FLASH] = [{ ms: 100, reply: 'deepseek reply' }];
    // Short text: 4 s per attempt, so the cap keeps the threshold at the floor.
    const short = await run();
    expect(short.timings?.threshold_ms).toBe(2_500);

    // A long text has 7.2 s per attempt: the p90 of its own bucket applies.
    const longKey = latencyKey('grammar', LING, 1_000);
    for (let i = 0; i < 30; i++) latencyStats.record(longKey, 3_000 + i * 50); // p90 = 4,300 (cap 4,320)
    calls.length = 0;
    plans[LING] = [{ ms: 4_200, reply: 'ling long reply' }];
    const long = await run({ textLength: 1_000 });
    expect(long.out).toBe('ling long reply');
    expect(calls).toEqual([LING]);
    expect(long.timings?.threshold_ms).toBe(4_300);
  });

  it('only the winner\'s token usage reaches the user\'s quota', async () => {
    plans[LING] = [{ ms: 3_000, reply: 'ling reply' }];
    plans[DS_FLASH] = [{ ms: 400, reply: 'deepseek reply' }]; // 2,900 -> answers at 2,900; LING would at 3,000
    const onTokenUsage = jest.fn(async () => undefined);
    const { out } = await run({ usageOptions: { uid: 'u1', onTokenUsage } });
    expect(out).toBe('deepseek reply');
    // Both attempts got a gated callback, never the raw one.
    expect(factoryArgs.map(f => f.options?.onTokenUsage)).not.toContain(onTokenUsage);
    // Fire both callbacks, as if the loser's reply had also come back just before its abort.
    await Promise.all(factoryArgs.map(f => f.options?.onTokenUsage?.({ inputTokens: 1, outputTokens: 1, totalTokens: 2, systemTokens: 0 })));
    // The winner's real callback (from the fake) plus the winner's one above: never the loser's.
    expect(onTokenUsage).toHaveBeenCalledTimes(2);
  });

  it('a hedge refused by our own AI budget does not throw away the first model\'s answer', async () => {
    // Regression: the losing hedge's AI_BUDGET_EXCEEDED used to stop the chain after the first call
    // had answered, so the user got a 429 and was still charged for the first call's reply.
    plans[LING] = [{ ms: 3_000, reply: 'ling reply' }];
    plans[DS_FLASH] = [{ ms: 0, reply: new AppError('AI_BUDGET_EXCEEDED', 'budget', 429) }];
    const onTokenUsage = jest.fn(async () => undefined);
    const { out, result, timings } = await run({ usageOptions: { uid: 'u1', onTokenUsage } });
    expect(out).toBe('ling reply');
    expect(calls).toEqual([LING, DS_FLASH]);
    expect(result).toMatchObject({ model: LING, fallbackUsed: false });
    expect(timings).toMatchObject({ hedge_fired: true, hedge_won: false, answered_model: LING });
    expect(onTokenUsage).toHaveBeenCalledTimes(1);
  });

  it('flag on: first_attempt_ms is the provider call alone, as with the flag off', async () => {
    plans[LING] = [{ ms: 1_000, reply: 'ling reply' }];
    const validate = () => new Promise<void>(resolve => setTimeout(resolve, 500));
    const { out, timings } = await run({ validate });
    expect(out).toBe('ling reply');
    expect(timings?.first_attempt_ms).toBe(1_000);
  });

  it('our AI budget still stops the chain when no call answered', async () => {
    plans[LING] = [{ ms: 3_000, reply: new Error('provider 500') }];
    plans[DS_FLASH] = [{ ms: 0, reply: new AppError('AI_BUDGET_EXCEEDED', 'budget', 429) }];
    const { out } = await run();
    expect(out).toBeInstanceOf(AppError);
    expect((out as AppError).code).toBe('AI_BUDGET_EXCEEDED');
    expect(calls).not.toContain(GEMINI);
  });
});
