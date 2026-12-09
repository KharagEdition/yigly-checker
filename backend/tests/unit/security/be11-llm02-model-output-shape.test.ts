// Security audit 2026-11-04 — BE-11 / LLM-2 (merged), fixed. Flipped copy of the audit's proof test.
//
// Each task's model reply is checked against a zod schema (utils/ai-output.ts) inside parseAiJson.
// A reply of the wrong shape, an empty or implausible fixed_text, is AI_INVALID_RESPONSE (502): in
// the model chain it is a rejected reply (the next model gets a turn), and nothing is cached.

jest.mock('../../../src/config/firebase', () => ({ firestoreDb: {}, firebaseAuth: {}, firebaseMessaging: {} }));

// Every model call answers from this queue (both the chain and the default path).
const replies: string[] = [];
const calledModels: string[] = [];
const nextReply = async () => {
  const r = replies.shift();
  if (r === undefined) throw new Error('no reply queued');
  return r;
};
jest.mock('../../../src/providers/ai/ai.factory', () => ({
  getAiProvider: jest.fn(() => ({ invoke: nextReply })),
  getAiProviderForTask: jest.fn(() => ({ invoke: nextReply })),
  getAiProviderForModel: jest.fn((model: string) => ({
    invoke: async () => {
      calledModels.push(model);
      return nextReply();
    },
  })),
}));

// A cache that records writes: nothing a rejected reply produced may be stored.
const cacheWrites: { service: string; params: Record<string, unknown> }[] = [];
jest.mock('../../../src/utils/cache', () => ({
  withCache: async (
    service: string,
    params: Record<string, unknown>,
    fn: () => Promise<unknown>,
    options: { bypass?: boolean } = {},
  ) => {
    const result = await fn();
    if (!options.bypass) cacheWrites.push({ service, params });
    return result;
  },
  cacheVersion: () => 'test',
}));

jest.mock('../../../src/config/env', () => ({
  env: {
    NODE_ENV: 'test',
    JWT_SECRET: 'test_jwt_secret_minimum_32_chars_here',
    AI_PROVIDER: 'gemini',
    GEMINI_API_KEY: 'test-key',
    GEMINI_MODEL: 'gemini-2.5-flash-lite',
    OPENROUTER_API_KEY: 'test-openrouter-key',
    AI_ENGLISH_CHAIN_ENABLED: true,
    AI_TIBETAN_CHAIN_ENABLED: false,
    AI_CHAIN_RETRY_DELAY_MS: '0',
    AI_FALLBACK_ENABLED: false,
    TIBETAN_RULES_ENABLED: false,
    TIBETAN_PROMPT_HINTS_ENABLED: false,
    LANGUAGETOOL_ENABLED: false,
    REDIS_URL: undefined,
  },
}));

import { JsonOutputParser } from '@langchain/core/output_parsers';
import { computeCorrections } from '../../../src/utils/grammar-diff';
import { parseAiJson } from '../../../src/utils/ai-executor';
import { grammarOutputSchema, toneOutputSchema, translationOutputSchema } from '../../../src/utils/ai-output';
import { grammarService } from '../../../src/modules/grammar/grammar.service';
import { toneService } from '../../../src/modules/tone/tone.service';
import { translationService } from '../../../src/modules/translation/translation.service';
import { humanizeService } from '../../../src/modules/humanize/humanize.service';

const INVALID = { code: 'AI_INVALID_RESPONSE', statusCode: 502 };
const TEXT = 'Ths sentense has a few mistaks in it.';

beforeEach(() => {
  replies.length = 0;
  calledModels.length = 0;
  cacheWrites.length = 0;
});

describe('BE-11 / LLM-2: parseAiJson validates the reply against the task schema', () => {
  const parser = new JsonOutputParser();
  const schema = grammarOutputSchema('Hello wrld');

  it.each([
    ['{"fixed_text": 42}'],
    ['{"fixed_text": ""}'],
    ['{"fixed_text": "   "}'],
    ['{"fixed_text": {"a": 1}, "honorific_register": 42}'],
    ['"ok"'],
    ['null'],
    ['[]'],
    ['{}'],
  ])('rejects %s as AI_INVALID_RESPONSE', async (reply) => {
    await expect(parseAiJson(parser, reply, 'grammar', 'req', schema)).rejects.toMatchObject(INVALID);
  });

  it('accepts a plausible correction and maps an unknown register to "unknown"', async () => {
    await expect(
      parseAiJson(parser, '{"fixed_text": "Hello world", "honorific_register": "royal"}', 'grammar', 'req', schema),
    ).resolves.toEqual({ fixed_text: 'Hello world', honorific_register: 'unknown' });
  });

  it('accepts a fix that removes a stutter (more than half the text)', () => {
    const input = 'I I I I I I I I I I I I think so.';
    expect(grammarOutputSchema(input).safeParse({ fixed_text: 'I think so.' }).success).toBe(true);
  });

  it('rejects a fixed_text under a third or over twice (+100) the input', () => {
    const s = grammarOutputSchema(TEXT);
    expect(s.safeParse({ fixed_text: 'Ths.' }).success).toBe(false);
    expect(s.safeParse({ fixed_text: 'x'.repeat(TEXT.length * 2 + 101) }).success).toBe(false);
    expect(s.safeParse({ fixed_text: 'This sentence has a few mistakes in it.' }).success).toBe(true);
  });

  it('tone: needs 1+ non-empty, bounded versions; extras are cut off, far too many rejected', () => {
    const s = toneOutputSchema('Make this nicer.', 3);
    expect(s.safeParse({ variations: [] }).success).toBe(false);
    expect(s.safeParse({ variations: [''] }).success).toBe(false);
    expect(s.safeParse({ variations: ['x'.repeat(10_000)] }).success).toBe(false);
    expect(s.safeParse({ variations: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] }).success).toBe(false);
    const extra = s.safeParse({ variations: ['a', 'b', 'c', 'd'] });
    expect(extra.success && extra.data.variations).toEqual(['a', 'b', 'c']);
  });

  it('translation: non-empty string; a bad note is dropped, not fatal', () => {
    const s = translationOutputSchema('Hello');
    expect(s.safeParse({ translated_text: '' }).success).toBe(false);
    expect(s.safeParse({ translated_text: 7 }).success).toBe(false);
    const ok = s.safeParse({ translated_text: 'Bonjour', notes: 42 });
    expect(ok.success && ok.data).toEqual({ translated_text: 'Bonjour', notes: null });
  });

  it('translation: a 4x-longer zh -> en translation passes, whitespace is kept', () => {
    const zh = '我'.repeat(1000);
    expect(translationOutputSchema(zh).safeParse({ translated_text: 'w'.repeat(4000) }).success).toBe(true);
    const kept = translationOutputSchema('Hello').safeParse({ translated_text: ' Bonjour ' });
    expect(kept.success && kept.data.translated_text).toBe(' Bonjour ');
  });
});

describe('BE-11: computeCorrections never deletes the whole text for a blank reply', () => {
  it("computeCorrections('Hello wrld', '', 'en') is no correction", () => {
    expect(computeCorrections('Hello wrld', '', 'en')).toEqual([]);
  });

  it('a non-string fixed_text (42) is no correction', () => {
    expect(computeCorrections('Hello wrld', 42 as unknown as string, 'en')).toEqual([]);
  });

  it('a real deletion is still reported', () => {
    expect(computeCorrections('Hello the the world', 'Hello the world', 'en')).toHaveLength(1);
  });
});

describe('BE-11: services reject bad replies and cache nothing', () => {
  it.each([
    ['""'],
    ['null'],
    ['[]'],
    ['"ok"'],
    ['{"fixed_text": ""}'],
    ['{"fixed_text": 1}'],
    [JSON.stringify({ fixed_text: 'x'.repeat(20_000) })],
  ])('grammar (default model): reply %s -> 502, not cached', async (reply) => {
    replies.push(reply);
    await expect(grammarService.check({ text: TEXT, language: 'fr' })).rejects.toMatchObject({ statusCode: 502 });
    expect(cacheWrites).toEqual([]);
  });

  it('grammar (English chain): an empty fixed_text is a rejected reply, the next model answers', async () => {
    replies.push('{"fixed_text": ""}', JSON.stringify({ fixed_text: 'This sentence has a few mistakes in it.' }));
    const result = await grammarService.check({ text: TEXT, language: 'en' });
    expect(calledModels).toHaveLength(2);
    expect(result.corrected).toBe('This sentence has a few mistakes in it.');
    expect(result.corrections.length).toBeGreaterThan(0);
    expect(cacheWrites).toHaveLength(1);
  });

  it('grammar (English chain): bad replies stop at the rejected-reply cap with 502 and no cache write', async () => {
    replies.push('{"fixed_text": ""}', '{"fixed_text": 42}', '{"fixed_text": null}');
    await expect(grammarService.check({ text: TEXT, language: 'en' })).rejects.toMatchObject(INVALID);
    expect(calledModels).toHaveLength(2);
    expect(cacheWrites).toEqual([]);
  });

  it('tone: a reply without variations -> 502, not cached', async () => {
    replies.push('{"variations": []}');
    await expect(
      toneService.adjust({ text: 'Bonjour mes amis, comment allez-vous?', tone: 'formal', language: 'fr', variations: 3, fresh: false }),
    ).rejects.toMatchObject(INVALID);
    expect(cacheWrites).toEqual([]);
  });

  it('translation: an empty translation -> 502, not cached', async () => {
    replies.push('{"translated_text": ""}');
    await expect(
      translationService.translate({ text: 'Hello my friend.', sourceLang: 'en', targetLang: 'fr' }),
    ).rejects.toMatchObject(INVALID);
    expect(cacheWrites).toEqual([]);
  });

  it('humanize: a runaway rewrite -> 502, not cached', async () => {
    replies.push('x'.repeat(5_000));
    await expect(
      humanizeService.humanize({ text: 'Bonjour mes amis, comment allez-vous?', voice: 'natural', language: 'fr' }),
    ).rejects.toMatchObject(INVALID);
    expect(cacheWrites).toEqual([]);
  });
});

describe('BE-11 variant: the LanguageTool path gets the same plausibility check', () => {
  const realFetch = global.fetch;
  afterEach(async () => {
    global.fetch = realFetch;
    const { env } = await import('../../../src/config/env');
    (env as Record<string, unknown>).LANGUAGETOOL_ENABLED = false;
  });

  it('a LanguageTool fix that empties most of the text falls through to the LLM', async () => {
    const { env } = await import('../../../src/config/env');
    Object.assign(env, { LANGUAGETOOL_ENABLED: true, LANGUAGETOOL_API_URL: 'http://localhost:8010' });
    global.fetch = jest.fn(async () => ({
      ok: true,
      json: async () => ({
        matches: [{ offset: 0, length: TEXT.length - 1, replacements: [{ value: '' }], rule: { id: 'r' }, message: 'm' }],
      }),
    })) as unknown as typeof fetch;
    replies.push(JSON.stringify({ fixed_text: 'This sentence has a few mistakes in it.' }));

    const result = await grammarService.check({ text: TEXT, language: 'en' });
    expect(result.meta.provider).not.toBe('languagetool');
    expect(result.corrected).toBe('This sentence has a few mistakes in it.');
  });
});
