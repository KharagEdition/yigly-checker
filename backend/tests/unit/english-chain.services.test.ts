/**
 * The English chain through the real grammar, tone and humanize services (AI providers are
 * fakes, no network): which model answers, what happens when a model fails or returns broken
 * JSON, that Tibetan never reaches the English chain (the Tibetan chain is off in this file), and that premium users get the same models.
 */

type Behavior = string | Error;

const behaviors: Record<string, Behavior[]> = {};
const calls: string[] = [];
const factoryArgs: Array<{ model: string; options: unknown }> = [];
const legacyInvoke = jest.fn();

jest.mock('../../src/providers/ai/ai.factory', () => ({
  getAiProvider: jest.fn(() => ({ invoke: legacyInvoke, stream: jest.fn(), model: {} })),
  getAiProviderForTask: jest.fn(() => ({ invoke: legacyInvoke, stream: jest.fn(), model: {} })),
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
        if (b instanceof Error) throw b;
        return b ?? '';
      }),
    };
  }),
  initAiProvider: jest.fn(),
  resetAiProvider: jest.fn(),
}));

jest.mock('../../src/config/firebase', () => ({
  firestoreDb: {},
  firebaseAuth: {},
  firebaseMessaging: {},
}));

jest.mock('../../src/repositories/token-quota.repository', () => ({
  tokenQuotaRepository: { recordUsage: jest.fn() },
}));

jest.mock('../../src/config/env', () => ({
  env: {
    PORT: '3000',
    NODE_ENV: 'test',
    JWT_SECRET: 'test_jwt_secret_minimum_32_chars_here',
    AI_PROVIDER: 'gemini',
    GEMINI_API_KEY: 'test-key',
    GEMINI_MODEL: 'gemini-2.5-flash-lite',
    OPENAI_API_KEY: 'test-key',
    OPENAI_MODEL: 'gpt-4o',
    ANTHROPIC_API_KEY: 'test-key',
    ANTHROPIC_MODEL: 'claude-opus-4-6',
    OPENROUTER_API_KEY: 'test-openrouter-key',
    AI_ENGLISH_CHAIN_ENABLED: true,
    AI_CHAIN_RETRY_DELAY_MS: '0',
    AI_FALLBACK_ENABLED: false,
    REDIS_URL: undefined,
  },
}));

import { grammarService } from '../../src/modules/grammar/grammar.service';
import { toneService } from '../../src/modules/tone/tone.service';
import { humanizeService } from '../../src/modules/humanize/humanize.service';
import { AppError } from '../../src/middleware/error.middleware';

const LING = 'inclusionai/ling-3.0-flash';
const DS_FLASH = 'deepseek/deepseek-v4-flash';
const DS_FLASH_41 = 'deepseek/deepseek-v4.1-flash';
const GEMINI = 'gemini-2.5-flash-lite';

const grammarJson = (fixed: string) => JSON.stringify({ fixed_text: fixed, honorific_register: 'unknown' });
const toneJson = (...v: string[]) => JSON.stringify({ variations: v });
const boom = (m: string) => new Error(m);

let n = 0;
/** A different sentence for every test, so no cached result can leak between tests. */
const unique = (base: string) => `${base} (case ${++n})`;

beforeEach(() => {
  calls.length = 0;
  factoryArgs.length = 0;
  Object.keys(behaviors).forEach(k => delete behaviors[k]);
  legacyInvoke.mockReset();
});

// ── grammar ───────────────────────────────────────────────────────────────────

describe('grammar (English)', () => {
  it('is answered by ling-3.0-flash and says so in meta', async () => {
    const text = unique('She go to school every day by bus.');
    behaviors[LING] = [grammarJson(unique('She goes to school every day by bus.'))];

    const result = await grammarService.check({ text, language: 'en' });

    expect(calls).toEqual([LING]);
    expect(result.corrected).toContain('She goes to school');
    expect(result.meta).toMatchObject({ model: LING, provider: 'openrouter' });
  });

  it('broken JSON from ling moves on to deepseek-v4-flash', async () => {
    const text = unique('He dont like apples.');
    behaviors[LING] = ['Sure! Here is the corrected text: He does not like apples.'];
    behaviors[DS_FLASH] = [grammarJson('He does not like apples.')];

    const result = await grammarService.check({ text, language: 'en' });

    expect(calls).toEqual([LING, DS_FLASH]);
    expect(result.corrected).toBe('He does not like apples.');
    expect(result.meta).toMatchObject({ model: DS_FLASH, provider: 'openrouter' });
  });

  it('ling error, deepseek-v4-flash error, then Gemini answers as the third and last call', async () => {
    const text = unique('Me and him goes home.');
    behaviors[LING] = [boom('503 service unavailable')];
    behaviors[DS_FLASH] = [boom('429 rate limit'), boom('429 rate limit')];
    behaviors[GEMINI] = [grammarJson('He and I go home.')];

    const result = await grammarService.check({ text, language: 'en' });

    expect(calls).toEqual([LING, DS_FLASH, GEMINI]);
    expect(result.meta.model).toBe(GEMINI);
  });

  it('every model failing gives the user a clean error, not a crash', async () => {
    const text = unique('This are wrong.');
    behaviors[LING] = [boom('provider error')];
    behaviors[DS_FLASH] = [boom('provider error')];
    behaviors[DS_FLASH_41] = [boom('provider error')];
    behaviors[GEMINI] = [boom('provider error')];

    await expect(grammarService.check({ text, language: 'en' })).rejects.toBeInstanceOf(AppError);
    expect(calls).toEqual([LING, DS_FLASH, GEMINI]);
  });

  it('OpenRouter down: Gemini answers as the last resort and the response says so', async () => {
    const text = unique('This are wrong too.');
    behaviors[LING] = [boom('openrouter down')];
    behaviors[DS_FLASH] = [boom('openrouter down')];
    behaviors[DS_FLASH_41] = [boom('openrouter down')];
    behaviors[GEMINI] = [grammarJson('This is wrong too.')];

    const result = await grammarService.check({ text, language: 'en' });

    expect(result.corrected).toBe('This is wrong too.');
    expect(result.meta).toMatchObject({ model: GEMINI, provider: 'gemini' });
  });

  it('language auto-detected as English also uses the chain', async () => {
    const text = unique('Their going to the market tomorow.');
    behaviors[LING] = [grammarJson("They're going to the market tomorrow.")];

    const result = await grammarService.check({ text, language: 'auto' });

    expect(result.language).toBe('en');
    expect(calls).toEqual([LING]);
  });
});

describe('grammar (Tibetan, with the Tibetan chain off, keeps the default model)', () => {
  it('goes to the default Gemini path and never touches the chain', async () => {
    const original = 'ཁྱེད་རངསྐུ་གཟགས་བདེ་པོ་ཡིན་ནམ།';
    legacyInvoke.mockResolvedValue(grammarJson('ཁྱེད་རང་སྐུ་གཟུགས་བདེ་པོ་ཡིན་ནམ།'));

    const result = await grammarService.check({ text: original, language: 'auto' });

    expect(result.language).toBe('bo');
    expect(calls).toEqual([]);
    expect(legacyInvoke).toHaveBeenCalledTimes(1);
    expect(result.meta).toMatchObject({ model: 'gemini-2.5-flash-lite', provider: 'gemini' });
  });
});

describe('a client that labels Tibetan text as English', () => {
  it('still gets the default model: the text decides, not the label', async () => {
    legacyInvoke.mockResolvedValue(grammarJson('ཁྱེད་རང་སྐུ་གཟུགས་བདེ་པོ་ཡིན་ནམ།'));

    await grammarService.check({ text: 'ཁྱེད་རངསྐུ་གཟགས་བདེ་པོ་ཡིན་ནམ།', language: 'en' });

    expect(calls).toEqual([]);
    expect(legacyInvoke).toHaveBeenCalledTimes(1);
  });

  it('applies to tone and humanize too', async () => {
    legacyInvoke.mockResolvedValue(toneJson('ཞུ་གནང་བ་ཡིན།'));
    await toneService.adjust({ text: 'གྲོགས་པོ་ཁྱེད་རང་ག་དུ་འགྲོ་གི་ཡོད།', tone: 'formal', language: 'en', variations: 1 });
    legacyInvoke.mockResolvedValue('འདི་ནི་བོད་ཡིག་བརྡ་སྤྲོད་ཞིབ་བཤེར་མཉེན་ཆས་ཤིག་ཡིན།');
    await humanizeService.humanize({ text: 'འདི་ནི་བོད་ཡིག་བརྡ་སྤྲོད་ཞིབ་བཤེར་མཉེན་ཆས་ཤིག་ཡིན། མཉེན་ཆས་འདིས་ཁྱེད་རང་གི་ཡི་གེ་ལེགས་སུ་གཏོང་ཐུབ།', voice: 'natural', language: 'en' });

    expect(calls).toEqual([]);
  });
});

describe('premium and free users', () => {
  const tracking = (uid: string) => ({ uid, reservationId: 'r1', dateKey: '2026-10-26', estimatedTokens: 500 });

  it('get the same models: premium, free and signed-out all start with ling-3.0-flash', async () => {
    // A plausible correction: replies under half the input's length are rejected (audit BE-11).
    behaviors[LING] = [grammarJson('Fine, all good.')];

    await grammarService.check({ text: unique('Fine one.'), language: 'en' }, 'req-1', tracking('premium-user'));
    await grammarService.check({ text: unique('Fine two.'), language: 'en' }, 'req-2', tracking('free-user'));
    await grammarService.check({ text: unique('Fine three.'), language: 'en' }, 'req-3');

    expect(calls).toEqual([LING, LING, LING]);
  });

  it('quota tracking still follows the user through every model that is called', async () => {
    behaviors[LING] = [boom('down')];
    behaviors[DS_FLASH] = [grammarJson('Fine, all good.')];

    await grammarService.check({ text: unique('Fine four.'), language: 'en' }, 'req-4', tracking('premium-user'));

    expect(factoryArgs.map(a => a.model)).toEqual([LING, DS_FLASH]);
    factoryArgs.forEach(a => expect(a.options).toMatchObject({ uid: 'premium-user' }));
  });
});

// ── tone ──────────────────────────────────────────────────────────────────────

describe('tone (English)', () => {
  it('is answered by ling-3.0-flash', async () => {
    behaviors[LING] = [toneJson('I would be grateful if you could review this report.')];

    const result = await toneService.adjust({ text: unique('Check this report pls.'), tone: 'formal', language: 'en', variations: 1 });

    expect(calls).toEqual([LING]);
    expect(result.variations).toHaveLength(1);
    expect(result.meta).toMatchObject({ model: LING, provider: 'openrouter' });
  });

  it('a reply without the variations JSON moves on to the next model', async () => {
    behaviors[LING] = ['Here you go: I would be grateful if you could review this report.'];
    behaviors[DS_FLASH] = [toneJson('Kindly review this report.')];

    const result = await toneService.adjust({ text: unique('Look at this report.'), tone: 'formal', language: 'en', variations: 1 });

    expect(calls).toEqual([LING, DS_FLASH]);
    expect(result.variations).toEqual(['Kindly review this report.']);
    expect(result.meta.model).toBe(DS_FLASH);
  });

  it('Tibetan tone keeps the default model', async () => {
    legacyInvoke.mockResolvedValue(toneJson('ཞུ་གནང་བ་ཡིན།'));

    const result = await toneService.adjust({ text: 'གྲོགས་པོ་ཁྱེད་རང་ག་དུ་འགྲོ་གི་ཡོད།', tone: 'formal', language: 'auto', variations: 1 });

    expect(result.language).toBe('bo');
    expect(calls).toEqual([]);
    expect(result.meta).toMatchObject({ model: 'gemini-2.5-flash-lite', provider: 'gemini' });
  });
});

// ── humanize ──────────────────────────────────────────────────────────────────

describe('humanize (English)', () => {
  it('is answered by ling-3.0-flash', async () => {
    behaviors[LING] = ['This tool helps writers find their way around grammar.'];

    const result = await humanizeService.humanize({
      text: unique('Moreover, this tool plays a pivotal role in helping writers navigate grammar.'),
      voice: 'natural',
      language: 'en',
    });

    expect(calls).toEqual([LING]);
    expect(result.humanized).toBe('This tool helps writers find their way around grammar.');
    expect(result.meta).toMatchObject({ model: LING, provider: 'openrouter' });
  });

  it('an empty rewrite from ling moves on to the next model', async () => {
    behaviors[LING] = ['   '];
    behaviors[DS_FLASH] = ['A plain, natural rewrite.'];

    const result = await humanizeService.humanize({
      text: unique('Moreover, it is crucial to leverage seamless synergies going forward.'),
      voice: 'natural',
      language: 'en',
    });

    expect(calls).toEqual([LING, DS_FLASH]);
    expect(result.humanized).toBe('A plain, natural rewrite.');
    expect(result.meta.model).toBe(DS_FLASH);
  });
});
