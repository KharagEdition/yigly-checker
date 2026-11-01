/**
 * The English model chain, end to end through executeAiCall: which model is called, how many
 * times, and when the next model gets a turn. The providers are fakes; no network.
 *
 * Chain under test: ling-3.0-flash (1 attempt) -> deepseek-v4-flash (2 attempts)
 *                   -> deepseek-v4.1-flash (1 attempt) -> Gemini (1 attempt, last resort)
 */

import type { BaseMessage } from '@langchain/core/messages';
import { AppError } from '../../src/middleware/error.middleware';

// Mock Firebase to prevent real initialization in tests
jest.mock('../../src/config/firebase', () => ({
  firestoreDb: {},
  firebaseAuth: {},
  firebaseMessaging: {},
}));

type Behavior = string | Error | 'hang';

/** What each model does on its Nth call. A string is a good reply, an Error is a failure. */
const behaviors: Record<string, Behavior[]> = {};
const calls: string[] = [];
const factoryArgs: Array<{ model: string; options: unknown }> = [];
const mockLegacyInvoke = jest.fn();

jest.mock('../../src/providers/ai/ai.factory', () => ({
  getAiProvider: jest.fn(),
  getAiProviderForTask: jest.fn(() => ({ invoke: mockLegacyInvoke, stream: jest.fn(), model: {} })),
  getAiProviderForModel: jest.fn((model: string, options?: unknown) => {
    factoryArgs.push({ model, options });
    return {
      model: {},
      stream: jest.fn(),
      invoke: jest.fn(async () => {
        calls.push(model);
        const seen = calls.filter(c => c === model).length;
        const list = behaviors[model] ?? [];
        const b = list[Math.min(seen - 1, list.length - 1)];
        if (b === 'hang') return new Promise<string>(() => undefined);
        if (b instanceof Error) throw b;
        return b ?? 'default reply';
      }),
    };
  }),
  resetAiProvider: jest.fn(),
}));

import { env } from '../../src/config/env';
import { executeAiCall, type AiCallResult } from '../../src/utils/ai-executor';

const LING = 'inclusionai/ling-3.0-flash';
const DS_FLASH = 'deepseek/deepseek-v4-flash';
const DS_FLASH_41 = 'deepseek/deepseek-v4.1-flash';
const GEMINI = 'gemini-2.5-flash-lite';

const messages = [{ content: 'system' }, { content: 'text' }] as unknown as BaseMessage[];
const boom = (msg: string): Error => new Error(msg);

function run(extra: Partial<Parameters<typeof executeAiCall>[0]> = {}) {
  return executeAiCall({ service: 'grammar', messages, textLength: 40, task: 'grammar', language: 'en', ...extra });
}

describe('English model chain', () => {
  const original = {
    key: env.OPENROUTER_API_KEY,
    enabled: env.AI_ENGLISH_CHAIN_ENABLED,
    delay: env.AI_CHAIN_RETRY_DELAY_MS,
    gemini: env.GEMINI_API_KEY,
  };

  beforeEach(() => {
    env.OPENROUTER_API_KEY = 'test-openrouter-key';
    env.AI_ENGLISH_CHAIN_ENABLED = true;
    env.AI_CHAIN_RETRY_DELAY_MS = '0';
    env.GEMINI_API_KEY = 'test-gemini-key';
    calls.length = 0;
    factoryArgs.length = 0;
    Object.keys(behaviors).forEach(k => delete behaviors[k]);
    mockLegacyInvoke.mockReset().mockResolvedValue('legacy reply');
  });

  afterAll(() => {
    env.OPENROUTER_API_KEY = original.key;
    env.AI_ENGLISH_CHAIN_ENABLED = original.enabled;
    env.AI_CHAIN_RETRY_DELAY_MS = original.delay;
    env.GEMINI_API_KEY = original.gemini;
  });

  // ── the happy path ─────────────────────────────────────────────────────────

  it('uses ling-3.0-flash first and stops there when it answers', async () => {
    behaviors[LING] = ['ling reply'];
    let result: AiCallResult | undefined;

    await expect(run({ onResult: r => { result = r; } })).resolves.toBe('ling reply');

    expect(calls).toEqual([LING]);
    expect(result).toEqual({ model: LING, provider: 'openrouter', attempts: 1, fallbackUsed: false });
  });

  // ── the fallback chain: attempts per model ─────────────────────────────────

  it('ling fails once -> deepseek-v4-flash answers on its first try', async () => {
    behaviors[LING] = [boom('503 unavailable')];
    behaviors[DS_FLASH] = ['deepseek reply'];
    let result: AiCallResult | undefined;

    await expect(run({ onResult: r => { result = r; } })).resolves.toBe('deepseek reply');

    expect(calls).toEqual([LING, DS_FLASH]);
    expect(result).toEqual({ model: DS_FLASH, provider: 'openrouter', attempts: 2, fallbackUsed: true });
  });

  it('ling is tried exactly 1 time; deepseek-v4-flash gets a second try before the final fallback', async () => {
    behaviors[LING] = [boom('provider error')];
    behaviors[DS_FLASH] = [boom('429 rate limit'), 'second try works'];

    await expect(run()).resolves.toBe('second try works');

    expect(calls).toEqual([LING, DS_FLASH, DS_FLASH]);
    expect(calls.filter(c => c === LING)).toHaveLength(1);
    expect(calls).not.toContain(DS_FLASH_41);
  });

  it('after ling (1) and deepseek-v4-flash (2) fail, deepseek-v4.1-flash is the last OpenRouter fallback', async () => {
    behaviors[LING] = [boom('down')];
    behaviors[DS_FLASH] = [boom('down'), boom('down')];
    behaviors[DS_FLASH_41] = ['final fallback reply'];
    let result: AiCallResult | undefined;

    await expect(run({ onResult: r => { result = r; } })).resolves.toBe('final fallback reply');

    expect(calls).toEqual([LING, DS_FLASH, DS_FLASH, DS_FLASH_41]);
    expect(result).toEqual({ model: DS_FLASH_41, provider: 'openrouter', attempts: 4, fallbackUsed: true });
  });

  it('when every OpenRouter model fails, Gemini gets one last attempt and answers', async () => {
    behaviors[LING] = [boom('openrouter is down')];
    behaviors[DS_FLASH] = [boom('openrouter is down')];
    behaviors[DS_FLASH_41] = [boom('openrouter is down')];
    behaviors[GEMINI] = ['gemini reply'];
    let result: AiCallResult | undefined;

    await expect(run({ onResult: r => { result = r; } })).resolves.toBe('gemini reply');

    expect(calls).toEqual([LING, DS_FLASH, DS_FLASH, DS_FLASH_41, GEMINI]);
    expect(result).toEqual({ model: GEMINI, provider: 'gemini', attempts: 5, fallbackUsed: true });
  });

  it('Gemini is tried once; when every model fails it throws a clean AppError after exactly 5 calls', async () => {
    behaviors[LING] = [boom('provider error')];
    behaviors[DS_FLASH] = [boom('provider error')];
    behaviors[DS_FLASH_41] = [boom('provider error')];
    behaviors[GEMINI] = [boom('provider error')];

    const err = await run().catch(e => e);

    expect(err).toBeInstanceOf(AppError);
    expect(calls).toEqual([LING, DS_FLASH, DS_FLASH, DS_FLASH_41, GEMINI]);
    expect(calls.filter(c => c === GEMINI)).toHaveLength(1);
  });

  it('without a Gemini key the chain ends at deepseek-v4.1-flash and keeps the OpenRouter error', async () => {
    env.GEMINI_API_KEY = undefined;
    behaviors[LING] = [boom('provider error')];
    behaviors[DS_FLASH] = [boom('provider error')];
    behaviors[DS_FLASH_41] = [boom('provider error')];

    const err = await run().catch(e => e);

    expect(err).toBeInstanceOf(AppError);
    expect(calls).toEqual([LING, DS_FLASH, DS_FLASH, DS_FLASH_41]);
  });

  it('does not use Gemini while an OpenRouter model can still answer', async () => {
    behaviors[LING] = [boom('down')];
    behaviors[DS_FLASH] = ['deepseek reply'];

    await run();

    expect(calls).not.toContain(GEMINI);
  });

  // ── bad replies count as failures ──────────────────────────────────────────

  it('a reply that fails validation (broken JSON) moves on to the next model', async () => {
    behaviors[LING] = ['not json at all'];
    behaviors[DS_FLASH] = ['{"fixed_text":"ok"}'];
    const validate = jest.fn((raw: string) => {
      JSON.parse(raw);
    });

    await expect(run({ validate })).resolves.toBe('{"fixed_text":"ok"}');

    expect(calls).toEqual([LING, DS_FLASH]);
    expect(validate).toHaveBeenCalledTimes(2);
  });

  it('a rejected reply counts as one of the attempts of that model', async () => {
    behaviors[LING] = ['bad'];
    behaviors[DS_FLASH] = ['bad', 'good'];
    const validate = (raw: string) => {
      if (raw === 'bad') throw new Error('invalid');
    };

    await expect(run({ validate })).resolves.toBe('good');

    expect(calls).toEqual([LING, DS_FLASH, DS_FLASH]);
  });

  // ── errors no other model can fix ──────────────────────────────────────────

  it('stops at once when the AI budget is exhausted: no point trying other models', async () => {
    behaviors[LING] = [new AppError('AI_BUDGET_EXCEEDED', 'AI limit reached from YigLy Checker server', 429)];

    await expect(run()).rejects.toMatchObject({ code: 'AI_BUDGET_EXCEEDED', statusCode: 429 });

    expect(calls).toEqual([LING]);
  });

  // ── time ───────────────────────────────────────────────────────────────────

  describe('timeouts', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it('a model that hangs is cut off after its share of the time, and the next model answers', async () => {
      behaviors[LING] = ['hang'];
      behaviors[DS_FLASH] = ['deepseek reply'];

      const promise = run({ timeoutMs: 10_000 });
      await jest.advanceTimersByTimeAsync(4_000); // one attempt may use 40% of 10 s

      await expect(promise).resolves.toBe('deepseek reply');
      expect(calls).toEqual([LING, DS_FLASH]);
    });

    it('never runs past the overall deadline, however many models are left', async () => {
      behaviors[LING] = ['hang'];
      behaviors[DS_FLASH] = ['hang', 'hang'];
      behaviors[DS_FLASH_41] = ['hang'];

      const promise = run({ timeoutMs: 10_000 }).catch(e => e);
      await jest.advanceTimersByTimeAsync(10_000);
      const err = await promise;

      expect(err).toBeInstanceOf(AppError);
      // ling 4 s + first deepseek try 4 s + 2 s left for the second try: the final model never starts
      expect(calls).toEqual([LING, DS_FLASH, DS_FLASH]);
    });
  });

  // ── premium and free users ─────────────────────────────────────────────────

  describe('premium and free users', () => {
    it('get the same chain; only quota tracking differs', async () => {
      behaviors[LING] = [boom('down')];
      behaviors[DS_FLASH] = [boom('down'), boom('down')];
      behaviors[DS_FLASH_41] = ['reply'];

      await run({ usageOptions: { uid: 'premium-user', estimatedTokens: 500 } });
      const premiumCalls = [...calls];

      calls.length = 0;
      await run({ usageOptions: { uid: 'free-user', estimatedTokens: 500 } });
      const freeCalls = [...calls];

      calls.length = 0;
      await run(); // no user (public free try)
      const anonymousCalls = [...calls];

      expect(premiumCalls).toEqual([LING, DS_FLASH, DS_FLASH, DS_FLASH_41]);
      expect(freeCalls).toEqual(premiumCalls);
      expect(anonymousCalls).toEqual(premiumCalls);
    });

    it('passes the user tracking options to every model it calls', async () => {
      behaviors[LING] = [boom('down')];
      behaviors[DS_FLASH] = ['reply'];

      await run({ usageOptions: { uid: 'premium-user', estimatedTokens: 500 } });

      expect(factoryArgs.map(a => a.model)).toEqual([LING, DS_FLASH]);
      factoryArgs.forEach(a => expect(a.options).toMatchObject({ uid: 'premium-user', task: 'grammar' }));
    });

    it('without user tracking, passes no options (so the provider instance can be shared)', async () => {
      behaviors[LING] = ['reply'];
      await run();
      expect(factoryArgs[0].options).toBeUndefined();
    });
  });

  // ── what does NOT use the chain ────────────────────────────────────────────

  describe('requests outside the chain keep the default model', () => {
    it('Tibetan content goes to the default path (Gemini), not a chain', async () => {
      await expect(run({ language: 'bo', task: 'content', service: 'content' })).resolves.toBe('legacy reply');
      expect(calls).toEqual([]);
      expect(mockLegacyInvoke).toHaveBeenCalledTimes(1);
    });

    it.each(['translation', 'content', 'general'] as const)('English %s is not part of the chain', async task => {
      await expect(run({ task, service: task })).resolves.toBe('legacy reply');
      expect(calls).toEqual([]);
    });

    it('without OPENROUTER_API_KEY, English falls back to the default path', async () => {
      env.OPENROUTER_API_KEY = undefined;
      await expect(run()).resolves.toBe('legacy reply');
      expect(calls).toEqual([]);
    });

    it('with the kill switch off, English falls back to the default path', async () => {
      env.AI_ENGLISH_CHAIN_ENABLED = false;
      await expect(run()).resolves.toBe('legacy reply');
      expect(calls).toEqual([]);
    });

    it('reports the default model through onResult', async () => {
      let result: AiCallResult | undefined;
      await run({ language: 'fr', onResult: r => { result = r; } });
      expect(result).toMatchObject({ model: 'gemini-2.5-flash-lite', provider: 'gemini', attempts: 1, fallbackUsed: false });
    });
  });
});

describe('Tibetan model chain', () => {
  const DS_1017 = 'deepseek/deepseek-v4.1-flash-1017';
  const HY3 = 'tencent/hy3';
  const GEMINI = 'gemini-2.5-flash-lite';
  const original = {
    key: env.OPENROUTER_API_KEY,
    gemini: env.GEMINI_API_KEY,
    enabled: env.AI_TIBETAN_CHAIN_ENABLED,
    delay: env.AI_CHAIN_RETRY_DELAY_MS,
  };

  beforeEach(() => {
    env.OPENROUTER_API_KEY = 'test-openrouter-key';
    env.GEMINI_API_KEY = 'test-gemini-key';
    env.AI_TIBETAN_CHAIN_ENABLED = true;
    env.AI_CHAIN_RETRY_DELAY_MS = '0';
    calls.length = 0;
    factoryArgs.length = 0;
    Object.keys(behaviors).forEach(k => delete behaviors[k]);
    mockLegacyInvoke.mockReset().mockResolvedValue('legacy reply');
  });

  afterAll(() => {
    env.OPENROUTER_API_KEY = original.key;
    env.GEMINI_API_KEY = original.gemini;
    env.AI_TIBETAN_CHAIN_ENABLED = original.enabled;
    env.AI_CHAIN_RETRY_DELAY_MS = original.delay;
  });

  const runBo = (extra: Partial<Parameters<typeof executeAiCall>[0]> = {}) => run({ language: 'bo', ...extra });

  it('uses deepseek-v4.1-flash-1017 first and stops there when it answers', async () => {
    behaviors[DS_1017] = ['1017 reply'];
    let result: AiCallResult | undefined;

    await expect(runBo({ onResult: r => { result = r; } })).resolves.toBe('1017 reply');

    expect(calls).toEqual([DS_1017]);
    expect(result).toEqual({ model: DS_1017, provider: 'openrouter', attempts: 1, fallbackUsed: false });
  });

  it('falls back in order: 1017 -> v4.1-flash -> hy3 -> Gemini, one attempt each', async () => {
    behaviors[DS_1017] = [boom('down')];
    behaviors[DS_FLASH_41] = [boom('down')];
    behaviors[HY3] = [boom('down')];
    behaviors[GEMINI] = ['gemini reply'];
    let result: AiCallResult | undefined;

    await expect(runBo({ onResult: r => { result = r; } })).resolves.toBe('gemini reply');

    expect(calls).toEqual([DS_1017, DS_FLASH_41, HY3, GEMINI]);
    expect(result).toEqual({ model: GEMINI, provider: 'gemini', attempts: 4, fallbackUsed: true });
  });

  it('a rejected reply (broken JSON) moves on to the next model', async () => {
    behaviors[DS_1017] = ['not json'];
    behaviors[DS_FLASH_41] = ['{"ok":true}'];

    const validate = (raw: string) => { JSON.parse(raw); };
    await expect(runBo({ validate })).resolves.toBe('{"ok":true}');
    expect(calls).toEqual([DS_1017, DS_FLASH_41]);
  });

  it.each(['tone', 'humanize', 'translation'] as const)('Tibetan %s uses the same chain', async task => {
    behaviors[DS_1017] = [boom('down')];
    behaviors[DS_FLASH_41] = ['flash reply'];
    await expect(runBo({ task, service: task })).resolves.toBe('flash reply');
    expect(calls).toEqual([DS_1017, DS_FLASH_41]);
  });

  it('with the kill switch off, Tibetan grammar goes to the default path', async () => {
    env.AI_TIBETAN_CHAIN_ENABLED = false;
    await expect(runBo()).resolves.toBe('legacy reply');
    expect(calls).toEqual([]);
  });
});
