/**
 * POST /v1/grammar/quick (rules only, free) and the "AI is down" fallback of /check-v2.
 * Real router, word-quota middleware, grammar service and Tibetan rules; Harper is a fake linter here
 * (Jest cannot load ES modules; the real Harper runs in quick.harper.test.ts). Mocks as in
 * grammar.selection.route.test.ts. No network.
 */

const mockUserGet = jest.fn();
const mockReserve = jest.fn();
const mockInvoke = jest.fn();
const mockWordLimits = jest.fn();
const mockRelease = jest.fn();

jest.mock('../../src/config/firebase', () => ({
  firestoreDb: { collection: () => ({ doc: () => ({ get: (...a: unknown[]) => mockUserGet(...a) }) }) },
  firebaseAuth: {},
  firebaseMessaging: {},
}));
jest.mock('../../src/config/env', () => ({
  env: {
    NODE_ENV: 'test',
    AI_PROVIDER: 'gemini',
    GEMINI_MODEL: 'gemini-2.5-flash-lite',
    OPENAI_MODEL: 'gpt-4o',
    ANTHROPIC_MODEL: 'claude-opus-4-6',
    AI_FALLBACK_ENABLED: false,
    LANGUAGETOOL_ENABLED: false,
    LANGUAGETOOL_API_URL: 'https://lt.example.com',
    TIBETAN_RULES_ENABLED: true,
    TIBETAN_PROMPT_HINTS_ENABLED: false,
  },
}));
jest.mock('../../src/providers/ai/ai.factory', () => ({
  getAiProvider: jest.fn(() => ({ invoke: mockInvoke, stream: jest.fn(), model: {} })),
  getAiProviderForTask: jest.fn(() => ({ invoke: mockInvoke, stream: jest.fn(), model: {} })),
  getAiProviderForModel: jest.fn(() => ({ invoke: mockInvoke, stream: jest.fn(), model: {} })),
  initAiProvider: jest.fn(),
  resetAiProvider: jest.fn(),
}));
jest.mock('../../src/repositories/config.repository', () => ({
  configRepository: {
    getDefaultTier: async () => 'free',
    getTokenLimitsForTier: async (t: string) =>
      t === 'free' ? { dailyTokens: 5000, maxRequestTokens: 5000 } : { dailyTokens: 999999999, maxRequestTokens: 65536 },
    getWordLimits: async () => mockWordLimits(),
  },
}));
jest.mock('../../src/repositories/group.repository', () => ({ groupRepository: { get: async () => null } }));
jest.mock('../../src/repositories/limit-override.repository', () => ({
  limitOverrideRepository: { get: async () => null },
}));
jest.mock('../../src/repositories/word-usage.repository', () => {
  const actual = jest.requireActual('../../src/repositories/word-usage.repository');
  return {
    ...actual,
    wordUsageRepository: {
      reserve: (...a: unknown[]) => mockReserve(...a),
      add: jest.fn().mockResolvedValue(undefined),
      release: (...a: unknown[]) => mockRelease(...a),
    },
  };
});
// Sign-in: the test names the user in a header; without it the request has no user.
jest.mock('../../src/middleware/auth.middleware', () => ({
  authMiddleware: (req: { headers: Record<string, string>; user?: { uid: string } }, _res: unknown, next: () => void) => {
    if (req.headers['x-test-uid']) req.user = { uid: req.headers['x-test-uid'] };
    next();
  },
}));
jest.mock('../../src/middleware/blocklist.middleware', () => ({
  blocklistMiddleware: (_req: unknown, _res: unknown, next: () => void) => next(),
}));
jest.mock('../../src/middleware/rateLimit.middleware', () => ({
  userRateLimiter: (_req: unknown, _res: unknown, next: () => void) => next(),
}));

import express from 'express';
import request from 'supertest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import grammarRouter from '../../src/modules/grammar/grammar.router';
import { errorMiddleware } from '../../src/middleware/error.middleware';
import { accessService } from '../../src/services/access.service';
import { DEFAULT_WORD_LIMITS } from '../../src/domain/plans';
import { quickService } from '../../src/modules/grammar/quick.service';
import { runTibetanRules } from '../../src/utils/tibetan/engine';
import type { LintLike, Linter } from '../../src/utils/basic-check/harper-lints';
import { splitByScript } from '../../src/utils/basic-check/split';

/** A fake Harper: "a apple" → "an apple" (a Grammar lint on "a"), wherever it is. */
const fakeLinter = jest.fn(async (): Promise<Linter> => ({
  lint: async (text: string): Promise<LintLike[]> => {
    const at = text.indexOf('a apple');
    if (at < 0) return [];
    const cp = [...text.slice(0, at)].length;
    return [{
      lint_kind: () => 'Grammar',
      span: () => ({ start: cp, end: cp + 1 }),
      message: () => 'Use `an` before a vowel.',
      suggestions: () => [{ kind: () => 0, get_replacement_text: () => 'an' }],
    }];
  },
}));

const realCheck = quickService.check.bind(quickService);

function makeApp() {
  const app = express();
  app.use(express.json());
  app.use('/v1/grammar', grammarRouter);
  app.use(errorMiddleware);
  return app;
}

const post = (path: string, body: unknown, uid: string | null = 'free') => {
  const req = request(makeApp()).post(path);
  if (uid) req.set('x-test-uid', uid);
  return req.send(body as object);
};

let tier = 'free';
beforeEach(() => {
  jest.clearAllMocks();
  accessService.invalidateAll();
  tier = 'free';
  mockWordLimits.mockReturnValue(DEFAULT_WORD_LIMITS);
  mockUserGet.mockImplementation(async () => ({ data: () => ({ tier }) }));
  mockReserve.mockImplementation(async (uid: string, words: number) => ({
    reservation: { uid, words, extra: false, day: 'd', month: 'm' },
  }));
  mockRelease.mockResolvedValue(undefined);
  jest.spyOn(quickService, 'check').mockImplementation((text: string, id?: string) => realCheck(text, id, fakeLinter));
});

// Tibetan samples; the first has mistakes the rules fix for sure (tibetan-punct.test.ts).
const TIBETAN = ['་ཁྱེད རང་སློབགྲྭར་ཕེབས་་ཀྱི་ཡིན །ང་ཡང་འགྲོ་གི་ཡིན', 'བཀྲ་ཤིས་བདེ་ལེགས།།', 'ང་སློབ་གྲྭ་ལ་འགྲོ་གི་ཡོད། ། ཁྱེད་རང་ག་པར་ཕེབས་ཀྱི་ཡིན།'];

describe('POST /v1/grammar/quick', () => {
  it('English: Harper rules, no model call, no words charged', async () => {
    const res = await post('/v1/grammar/quick', { text: 'I ate a apple today.' });
    expect(res.status).toBe(200);
    const d = res.body.data;
    expect(d).toMatchObject({ engine: 'rules', language: 'en', corrected: 'I ate an apple today.', meta: { model: 'rules' } });
    expect(d.corrections).toEqual([expect.objectContaining({ original: 'a', replacement: 'an', start_index: 6, end_index: 7, error_type: 'grammar' })]);
    expect(d.summary.total).toBe(1);
    expect(mockInvoke).not.toHaveBeenCalled();
    expect(mockReserve).not.toHaveBeenCalled();
  });

  it('Tibetan: the rule engine, as the full check applies it', async () => {
    let fixed = 0;
    for (const text of TIBETAN) {
      const res = await post('/v1/grammar/quick', { text });
      expect(res.status).toBe(200);
      expect(res.body.data.language).toBe('bo');
      expect(res.body.data.corrected).toBe(runTibetanRules(text).text);
      for (const c of res.body.data.corrections) expect(text.slice(c.start_index, c.end_index)).toBe(c.original);
      if (res.body.data.corrections.length) fixed++;
    }
    expect(fixed).toBeGreaterThan(0);
    expect(fakeLinter).not.toHaveBeenCalled(); // no English run: Harper is never asked
  });

  it('mixed text: each run to its own engine, offsets in the whole text', async () => {
    const text = 'I ate a apple today. ' + TIBETAN[1];
    const res = await post('/v1/grammar/quick', { text });
    expect(res.status).toBe(200);
    for (const c of res.body.data.corrections) expect(text.slice(c.start_index, c.end_index)).toBe(c.original);
    expect(res.body.data.corrections.some((c: { original: string }) => c.original === 'a')).toBe(true);
  });

  it('a short English name inside Tibetan is not sent to Harper', async () => {
    await post('/v1/grammar/quick', { text: 'བཀྲ་ཤིས། Google བདེ་ལེགས།' });
    expect(fakeLinter).not.toHaveBeenCalled();
  });

  it('Harper failing leaves English unchecked and still answers', async () => {
    (quickService.check as jest.Mock).mockImplementation((t: string, id?: string) =>
      realCheck(t, id, async () => {
        throw new Error('wasm');
      }),
    );
    const res = await post('/v1/grammar/quick', { text: 'I ate a apple today.' });
    expect(res.status).toBe(200);
    expect(res.body.data.corrections).toEqual([]);
  });

  it('validates like a check: text required, at most 5000 characters', async () => {
    expect((await post('/v1/grammar/quick', { text: '   ' })).status).toBe(422);
    expect((await post('/v1/grammar/quick', { text: 'x'.repeat(5001) })).status).toBe(422);
  });
});

describe('/check-v2 when the AI is down', () => {
  it('answers with the rules, marked fallback, and refunds the words', async () => {
    mockInvoke.mockRejectedValue(new Error('503 Service Unavailable'));
    const res = await post('/v1/grammar/check-v2', { text: 'I ate a apple today.', language: 'en' });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ engine: 'rules', fallback: 'rules', corrected: 'I ate an apple today.' });
    expect(mockReserve).toHaveBeenCalled();
    expect(mockRelease).toHaveBeenCalled(); // refunded: the user did not get an AI check
  });

  it('a ranged check (selection assist) keeps its error', async () => {
    mockInvoke.mockRejectedValue(new Error('503 Service Unavailable'));
    tier = 'premium';
    const res = await post('/v1/grammar/check-v2', { text: 'I ate a apple today.', language: 'en', selection: { start: 6, end: 13 } }, 'premium');
    expect(res.status).toBeGreaterThanOrEqual(500);
    expect(res.body.data).toBeUndefined();
  });

  it('a normal answer is unchanged (no fallback field)', async () => {
    mockInvoke.mockResolvedValue(JSON.stringify({ fixed_text: 'I ate an apple today.', honorific_register: 'unknown' }));
    const res = await post('/v1/grammar/check-v2', { text: 'I ate a apple today.', language: 'en' });
    expect(res.status).toBe(200);
    expect(res.body.data.fallback).toBeUndefined();
    expect(res.body.data.engine).toBe('llm+diff');
  });
});

describe('the script splitter in the backend passes the shared contract', () => {
  const fixture = JSON.parse(readFileSync(resolve(__dirname, '../../../shared/rule-fixtures/script-split.json'), 'utf8')) as {
    cases: { id: string; text: string; runs: [string, string][] }[];
  };
  it.each(fixture.cases.map((c) => [c.id, c] as const))('%s', (_id, c) => {
    expect(splitByScript(c.text).map((r) => [r.script, r.text])).toEqual(c.runs);
  });
});
