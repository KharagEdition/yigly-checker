/**
 * LIVE test of the English model chain: real OpenRouter servers, real prompts, the app's own
 * code (OpenRouterProvider, executeAiCall, the grammar/tone/humanize services). It costs a
 * fraction of a cent and is skipped unless you ask for it:
 *
 *     RUN_LIVE_AI=1 npx jest tests/eval/english-chain.live.test.ts --runInBand
 *
 * Needs backend/.env with OPENROUTER_API_KEY (and GEMINI_API_KEY for the Tibetan check).
 * Only Firestore is faked (usage budget), so nothing is written to the database.
 *
 * What it proves:
 *  1. ling-3.0-flash really answers English grammar, tone and humanize through the chain.
 *  2. Prompt caching works: repeated requests are billed less than the same tokens uncached.
 *  3. The fallback chain works against real servers: when ling's host fails, deepseek-v4-flash
 *     answers; when that fails too, deepseek-v4.1-flash answers.
 *  4. Tibetan still goes to Gemini.
 */

import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../.env'), override: true });

const LIVE = process.env.RUN_LIVE_AI === '1' && !!(process.env.OPENROUTER_API_KEY || process.env.OpenRouter_API_KEY);

const usageCalls: Array<{ provider: string; model: string; inputTokens: number; outputTokens: number; costUsd: number }> = [];

jest.mock('../../src/config/firebase', () => ({ firestoreDb: {}, firebaseAuth: {}, firebaseMessaging: {} }));
jest.mock('../../src/repositories/ai-usage.repository', () => ({
  aiUsageRepository: {
    initializeBudget: jest.fn().mockResolvedValue(undefined),
    assertBudgetNotExceeded: jest.fn().mockResolvedValue(undefined),
    recordUsage: jest.fn(async (provider: string, model: string, inputTokens: number, outputTokens: number, costUsd: number) => {
      usageCalls.push({ provider, model, inputTokens, outputTokens, costUsd });
    }),
  },
}));
jest.mock('../../src/repositories/token-quota.repository', () => ({ tokenQuotaRepository: { recordUsage: jest.fn() } }));

import { env } from '../../src/config/env';
import { MODEL_REGISTRY } from '../../src/config/models';
import { calculateCostUsd } from '../../src/providers/ai/ai.pricing';
import { resetAiProvider } from '../../src/providers/ai/ai.factory';
import { grammarService } from '../../src/modules/grammar/grammar.service';
import { toneService } from '../../src/modules/tone/tone.service';
import { humanizeService } from '../../src/modules/humanize/humanize.service';

const LING = 'inclusionai/ling-3.0-flash';
const DS_FLASH = 'deepseek/deepseek-v4-flash';
const DS_FLASH_41 = 'deepseek/deepseek-v4.1-flash';

const stamp = Date.now().toString(36);
let n = 0;
/** Unique text per call so the app's own result cache never answers instead of the model. */
const uniq = (base: string) => `${base} [${stamp}-${++n}]`;

const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

(LIVE ? describe : describe.skip)('English model chain (live)', () => {
  jest.setTimeout(120_000);

  const registryBackup = JSON.parse(JSON.stringify(MODEL_REGISTRY)) as typeof MODEL_REGISTRY;

  beforeAll(() => {
    env.OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY || process.env.OpenRouter_API_KEY;
    env.AI_ENGLISH_CHAIN_ENABLED = true;
  });

  afterEach(() => {
    // Undo any host sabotage and drop cached provider instances.
    for (const id of [LING, DS_FLASH, DS_FLASH_41]) MODEL_REGISTRY[id].openrouter = registryBackup[id].openrouter;
    resetAiProvider();
  });

  it('1. grammar: ling-3.0-flash corrects English text', async () => {
    const result = await grammarService.check({ text: uniq('She go to school every day by the bus, and he dont like it.'), language: 'en' });

    console.log('grammar ->', JSON.stringify({ model: result.meta.model, ms: result.meta.processingTimeMs, corrected: result.corrected }));
    expect(result.meta).toMatchObject({ model: LING, provider: 'openrouter' });
    expect(result.isCorrect).toBe(false);
    expect(result.corrected.toLowerCase()).toContain('she goes');
    expect(result.corrections.length).toBeGreaterThanOrEqual(1);
  });

  it('2. tone: ling-3.0-flash rewrites English text in the requested tone', async () => {
    const result = await toneService.adjust({ text: uniq('hey can u send me the report asap thx'), tone: 'formal', language: 'en', variations: 1 });

    console.log('tone ->', JSON.stringify({ model: result.meta.model, variation: result.variations[0] }));
    expect(result.meta).toMatchObject({ model: LING, provider: 'openrouter' });
    expect(result.variations).toHaveLength(1);
    expect(result.variations[0].length).toBeGreaterThan(10);
  });

  it('3. humanize: ling-3.0-flash rewrites machine-sounding English text', async () => {
    const result = await humanizeService.humanize({
      text: uniq('Moreover, it is crucial to note that this tool plays a pivotal role in helping writers navigate the landscape of grammar.'),
      voice: 'natural',
      language: 'en',
    });

    console.log('humanize ->', JSON.stringify({ model: result.meta.model, humanized: result.humanized }));
    expect(result.meta).toMatchObject({ model: LING, provider: 'openrouter' });
    expect(result.humanized.length).toBeGreaterThan(10);
    expect(result.humanized).not.toMatch(/^moreover/i);
  });

  it('4. prompt cache: repeated requests cost less than the same tokens uncached', async () => {
    usageCalls.length = 0;
    // Same system prompt every time; only the user text changes. Pause so the host can fill its cache.
    for (let i = 0; i < 6; i++) {
      await grammarService.check({ text: uniq(`Their going to the market tomorow, and she dont know why number ${i}.`), language: 'en' });
      await wait(1200);
    }
    await wait(500);

    const lingCalls = usageCalls.filter(c => c.model === LING);
    const rows = lingCalls.map(c => ({
      in: c.inputTokens,
      out: c.outputTokens,
      billed: c.costUsd,
      uncached: calculateCostUsd(LING, c.inputTokens, c.outputTokens, 0),
    }));
    console.log('cache ->', JSON.stringify(rows.map(r => ({ in: r.in, out: r.out, billed: +(r.billed * 1e6).toFixed(2), uncached: +(r.uncached * 1e6).toFixed(2) }))), '(micro-dollars)');

    expect(lingCalls.length).toBeGreaterThanOrEqual(5);
    // At least one request was served partly from the host's prompt cache (billed below the uncached price).
    expect(rows.some(r => r.billed < r.uncached * 0.98)).toBe(true);
  });

  it('5. fallback: when ling-3.0-flash fails, deepseek-v4-flash answers', async () => {
    // DeepInfra returns "Provider returned error" for ling with the app prompts: a real failure.
    MODEL_REGISTRY[LING].openrouter = { providerOrder: ['deepinfra/bf16'] };
    resetAiProvider();

    const result = await grammarService.check({ text: uniq('He dont like apples and she go home.'), language: 'en' });

    console.log('fallback 1 ->', JSON.stringify({ model: result.meta.model, ms: result.meta.processingTimeMs }));
    expect(result.meta.model).toBe(DS_FLASH);
    expect(result.corrected.toLowerCase()).toMatch(/does not|doesn't/);
  });

  it('6. final fallback: when ling and deepseek-v4-flash both fail, deepseek-v4.1-flash answers', async () => {
    MODEL_REGISTRY[LING].openrouter = { providerOrder: ['no-such-host/x'] };
    MODEL_REGISTRY[DS_FLASH].openrouter = { providerOrder: ['no-such-host/y'] };
    resetAiProvider();

    const result = await grammarService.check({ text: uniq('Me and him goes to the shop every days.'), language: 'en' });

    console.log('fallback 2 ->', JSON.stringify({ model: result.meta.model, ms: result.meta.processingTimeMs }));
    expect(result.meta.model).toBe(DS_FLASH_41);
    expect(result.corrected.length).toBeGreaterThan(10);
  });

  it('7. Tibetan still goes to Gemini, not the chain', async () => {
    if (!process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY.startsWith('test-')) return;
    env.GEMINI_API_KEY = process.env.GEMINI_API_KEY;

    // No cache-busting tag here: Latin letters would stop it being recognised as Tibetan.
    const result = await grammarService.check({ text: 'ཁྱེད་རངསྐུ་གཟགས་བདེ་པོ་ཡིན་ནམ།', language: 'auto' });

    console.log('tibetan ->', JSON.stringify({ model: result.meta.model, provider: result.meta.provider }));
    expect(result.language).toBe('bo');
    expect(result.meta).toMatchObject({ model: 'gemini-2.5-flash-lite', provider: 'gemini' });
  });
});
