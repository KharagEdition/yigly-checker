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
// The real limiters are tested in grammar.quick.limits.test.ts.
jest.mock('../../src/middleware/rateLimit.middleware', () => ({
  userRateLimiter: (_req: unknown, _res: unknown, next: () => void) => next(),
  quickRateLimiter: (_req: unknown, _res: unknown, next: () => void) => next(),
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
import { HarperBusyError } from '../../src/utils/basic-check/harper-pool';

/** Harper's pool refusing (queue full or waited too long: harper-pool.ts). */
const busyLinter = jest.fn(async (): Promise<Linter> => ({
  lint: async (): Promise<LintLike[]> => {
    throw new HarperBusyError();
  },
}));

/** A fake Harper: "a apple" → "an apple" (a Grammar lint on "a"), wherever it is. Spans are UTF-16, as Harper's. */
const fakeLinter = jest.fn(async (): Promise<Linter> => ({
  lint: async (text: string): Promise<LintLike[]> => {
    const at = text.indexOf('a apple');
    if (at < 0) return [];
    return [{
      lint_kind: () => 'Grammar',
      span: () => ({ start: at, end: at + 1 }),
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

  it('English with no misspelt word keeps the old shape: no possibleIssues', async () => {
    const res = await post('/v1/grammar/quick', { text: 'I ate a apple today.' });
    expect(res.body.data.possibleIssues).toBeUndefined();
  });

  // Regression (2026-12-04): Harper refusing (busy) gave a 200 with no fixes, which the iOS and
  // Android apps cache per sentence as "no mistakes". Now a 503 the apps back off from.
  it('Harper busy: 503 RULES_BUSY with Retry-After, never an empty "all good" answer', async () => {
    (quickService.check as jest.Mock).mockImplementation((t: string, id?: string) => realCheck(t, id, busyLinter));
    const res = await post('/v1/grammar/quick', { text: 'I ate a apple today.' });
    expect(res.status).toBe(503);
    expect(res.headers['retry-after']).toBe('5');
    expect(res.body.error).toMatchObject({ code: 'RULES_BUSY' });
    expect(res.body.data).toBeUndefined();
  });

  it('Harper busy on mixed text: English marked skipped, Tibetan still read', async () => {
    const q = await realCheck('I ate a apple today. ' + TIBETAN[1], 't', busyLinter);
    expect(q).toMatchObject({ englishSkipped: true, checked: true, read: { tibetan: true, english: false } });
    const ok = await realCheck('I ate a apple today.', 't', fakeLinter);
    expect(ok.englishSkipped).toBe(false);
  });

  // Regression (2026-12-04): after one refused run, every other English run still queued (up to 20,
  // each waiting up to HARPER_MAX_WAIT_MS) for an answer that is refused anyway.
  it('Harper busy: the other English runs of a mixed text are not queued', async () => {
    let asked = 0;
    const counting = async (): Promise<Linter> => ({
      lint: async (): Promise<LintLike[]> => {
        asked++;
        throw new HarperBusyError();
      },
    });
    const text = `I ate a apple today. ${TIBETAN[1]} We went to the shop yesterday. ${TIBETAN[1]} They like the new house.`;
    const q = await realCheck(text, 't', counting);
    expect(q.englishSkipped).toBe(true);
    expect(asked).toBe(1);
  });

  it('English after Tibetan mid-sentence keeps its lowercase first word (as the clients)', async () => {
    const capitals = jest.fn(async (): Promise<Linter> => ({
      lint: async (t: string): Promise<LintLike[]> => {
        const at = t.search(/\S/);
        return /^\s*[a-z]/.test(t)
          ? [{ lint_kind: () => 'Capitalization', span: () => ({ start: at, end: at + 1 }), message: () => 'Capital', suggestions: () => [{ kind: () => 0, get_replacement_text: () => t[at]!.toUpperCase() }] }]
          : [];
      },
    }));
    const mid = 'ང་ཚོ་ཕྱིན་ we went to the shop today ཡིན།';
    expect((await realCheck(mid, 't', capitals)).result.corrections.filter((c) => c.original === 'w')).toEqual([]);
    const start = 'ང་ཚོ་ཕྱིན་སོང་། we went to the shop today.';
    expect((await realCheck(start, 't', capitals)).result.corrections.map((c) => c.replacement)).toContain('W');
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

  // Regression (same cases as Extension/tests/unit/bg/basic-mixed.test.ts): each Tibetan run was
  // checked as a text of its own, so the rules for the end of a text fired where the English started
  // (a shad added mid-sentence). The Tibetan rules now read the whole text, as the clients' basicCheck does.
  it.each([
    ['an English phrase in brackets', 'ངས་དེབ་འདི་ཀློག་པ་ཡིན་ (I read this book) ཞེས་བྲིས་སོང་།'],
    ['a name inside the sentence', 'ཁོང་སློབ་གྲྭར་ཕྱིན་སོང Google Maps བེད་སྤྱོད་བྱས་ནས།'],
  ])('adds no shad in the middle of a Tibetan sentence with %s', async (_name, text) => {
    const { result } = await realCheck(text, 't', fakeLinter);
    expect(result.corrections).toEqual([]);
    for (const p of result.possibleIssues ?? []) expect(p.rule_id).not.toMatch(/^PUNCT/);
  });

  it('still adds the shad at the real end of a Tibetan sentence that follows English', async () => {
    const text = 'I read this book yesterday. ང་ཚོ་སློབ་གྲྭར་འགྲོ་གི་ཡོད';
    const { result, checked } = await realCheck(text, 't', fakeLinter);
    expect(checked).toBe(true);
    expect(result.corrected).toBe(`${text}།`);
  });

  it('a short English name inside Tibetan is not sent to Harper', async () => {
    await post('/v1/grammar/quick', { text: 'བཀྲ་ཤིས། Google བདེ་ལེགས།' });
    expect(fakeLinter).not.toHaveBeenCalled();
  });

  // Changed 2026-12-04: was a 200 with no fixes, which the apps cached as "no mistakes".
  it('Harper failing: English unchecked, so 503 RULES_BUSY instead of an empty answer', async () => {
    (quickService.check as jest.Mock).mockImplementation((t: string, id?: string) =>
      realCheck(t, id, async () => {
        throw new Error('wasm');
      }),
    );
    const res = await post('/v1/grammar/quick', { text: 'I ate a apple today.' });
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('RULES_BUSY');
  });

  it("applies the plan's characters-per-request limit, still without charging words", async () => {
    const long = 'I ate a apple today. '.repeat(30); // 630 characters; Free allows 500 per request
    const free = await post('/v1/grammar/quick', { text: long });
    expect(free.status).toBe(413);
    expect(free.body.error.code).toBe('TEXT_TOO_LONG_FOR_PLAN');
    expect(quickService.check).not.toHaveBeenCalled();
    tier = 'premium';
    const premium = await post('/v1/grammar/quick', { text: long }, 'premium');
    expect(premium.status).toBe(200);
    expect(mockReserve).not.toHaveBeenCalled();
  });

  it('validates like a check: text required, at most 5000 characters', async () => {
    expect((await post('/v1/grammar/quick', { text: '   ' })).status).toBe(422);
    expect((await post('/v1/grammar/quick', { text: 'x'.repeat(5001) })).status).toBe(422);
  });
});

describe('/check-v2 when the AI is down', () => {
  const down = () => mockInvoke.mockRejectedValue(new Error('503 Service Unavailable'));
  /** The AI error the client would have got before the fallback existed. */
  const expectAiError = (res: request.Response) => {
    expect(res.status).toBeGreaterThanOrEqual(500);
    expect(res.body.error.code).toMatch(/^AI_/);
    expect(res.body.data).toBeUndefined();
  };
  /** Harper as on production: QUICK_ENGLISH_ENABLED off, so the real check gets no linter. */
  const englishRulesOff = () =>
    (quickService.check as jest.Mock).mockImplementation((t: string, id?: string) => realCheck(t, id));

  it('opted in: answers with the rules, marked fallback, and refunds the words', async () => {
    down();
    const res = await post('/v1/grammar/check-v2', { text: 'I ate a apple today.', language: 'en', allowRulesFallback: true });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ engine: 'rules', fallback: 'rules', corrected: 'I ate an apple today.' });
    expect(mockReserve).toHaveBeenCalled();
    expect(mockRelease).toHaveBeenCalled(); // refunded: the user did not get an AI check
  });

  it('mixed text with Harper busy, opted in: the original AI error, not a half-read answer', async () => {
    down();
    (quickService.check as jest.Mock).mockImplementation((t: string, id?: string) => realCheck(t, id, busyLinter));
    expectAiError(await post('/v1/grammar/check-v2', { text: 'I ate a apple today. ' + TIBETAN[0], allowRulesFallback: true }));
  });

  it('Tibetan, opted in: 200 with the Tibetan rules, fallback "rules", words refunded', async () => {
    down();
    const text = TIBETAN[0];
    const res = await post('/v1/grammar/check-v2', { text, allowRulesFallback: true });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ engine: 'rules', fallback: 'rules', language: 'bo', corrected: runTibetanRules(text).text });
    expect(res.body.data.corrections.length).toBeGreaterThan(0);
    expect(mockRelease).toHaveBeenCalled();
  });

  it('Tibetan, not opted in (old clients: Android, iOS, installed builds): the original AI error', async () => {
    down();
    const res = await post('/v1/grammar/check-v2', { text: TIBETAN[0] });
    expectAiError(res);
    expect(quickService.check).not.toHaveBeenCalled();
    expect(mockRelease).toHaveBeenCalled(); // a failed request is refunded as before
  });

  it('allowRulesFallback: false is the same as leaving it out', async () => {
    down();
    expectAiError(await post('/v1/grammar/check-v2', { text: TIBETAN[0], allowRulesFallback: false }));
  });

  it('English with the English rules off, opted in: the original AI error, never unchecked text as correct', async () => {
    down();
    englishRulesOff();
    const res = await post('/v1/grammar/check-v2', { text: 'I ate a apple today.', language: 'en', allowRulesFallback: true });
    expectAiError(res);
    expect(quickService.check).toHaveBeenCalled(); // asked, but the rules read nothing
  });

  // Text in another script never reaches the model (UNINTELLIGIBLE_INPUT first), so it is checked on the service.
  it('the rules say whether they read anything: other scripts and English without Harper are not read', async () => {
    expect((await realCheck('Привет, как у тебя дела сегодня?')).checked).toBe(false);
    expect((await realCheck('I ate a apple today.')).checked).toBe(false); // QUICK_ENGLISH_ENABLED off
    expect((await realCheck('I ate a apple today.', 'r', fakeLinter)).checked).toBe(true);
    expect((await realCheck(TIBETAN[1])).checked).toBe(true); // read, even with nothing to fix
  });

  it('Harper failing to load, opted in: the original AI error (nothing read)', async () => {
    down();
    (quickService.check as jest.Mock).mockImplementation((t: string, id?: string) =>
      realCheck(t, id, async () => {
        throw new Error('wasm');
      }),
    );
    expectAiError(await post('/v1/grammar/check-v2', { text: 'I ate a apple today.', allowRulesFallback: true }));
  });

  it('allowRulesFallback must be a boolean', async () => {
    const res = await post('/v1/grammar/check-v2', { text: 'Hello there.', allowRulesFallback: 'yes' });
    expect(res.status).toBe(422);
  });

  it('a ranged check (selection assist) keeps its error', async () => {
    down();
    tier = 'premium';
    const res = await post('/v1/grammar/check-v2', { text: 'I ate a apple today.', language: 'en', selection: { start: 6, end: 13 }, allowRulesFallback: true }, 'premium');
    expectAiError(res);
  });

  it('a clarity check (Premium) keeps its error: the rules do not make text clearer', async () => {
    down();
    tier = 'premium';
    const res = await post('/v1/grammar/check-v2', { text: 'I ate a apple today.', language: 'en', mode: 'clarity', allowRulesFallback: true }, 'premium');
    expectAiError(res);
    expect(quickService.check).not.toHaveBeenCalled();
  });

  it('a normal answer is unchanged (no fallback field)', async () => {
    mockInvoke.mockResolvedValue(JSON.stringify({ fixed_text: 'I ate an apple today.', honorific_register: 'unknown' }));
    const res = await post('/v1/grammar/check-v2', { text: 'I ate a apple today.', language: 'en' });
    expect(res.status).toBe(200);
    expect(res.body.data.fallback).toBeUndefined();
    expect(res.body.data.engine).toBe('llm+diff');
  });
});

// Fair use (owner's request 2026-11-26): a Premium user past the rolling AI-word cap gets the rules
// answer on /check-v2 (no model call, no words), or a 429 with the reset time when rules cannot help.
describe('/check-v2 past the fair-use limit (Premium)', () => {
  const overCap = () => {
    tier = 'premium';
    const counts = { today: 0, thisMonth: 0, extrasToday: 0, extrasThisMonth: 0, hours: { [new Date().toISOString().slice(0, 13)]: 25_000 } };
    mockReserve.mockImplementation(async (uid: string, words: number, extra: boolean, refuse: (c: unknown) => unknown) => {
      const refused = refuse(counts);
      return refused ? { refused } : { reservation: { uid, words, extra, day: 'd', month: 'm', hour: 'h' }, counts };
    });
  };

  it('Tibetan, opted in: the rules answer with the fair-use notice, no model call', async () => {
    overCap();
    const res = await post('/v1/grammar/check-v2', { text: TIBETAN[0], allowRulesFallback: true }, 'premium');
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ engine: 'rules', fallback: 'rules', corrected: runTibetanRules(TIBETAN[0]).text });
    expect(res.body.data.fairUse).toEqual({
      limited: true,
      windowHours: 5,
      resetAt: expect.any(String),
      message: expect.stringMatching(/5-hour fair-use limit for AI.*grammar checks use rule-based fixes only/),
    });
    expect(mockInvoke).not.toHaveBeenCalled();
    expect(mockRelease).not.toHaveBeenCalled();
  });

  it('English with server rules off: the fair-use 429 (the apps show their own instant fixes)', async () => {
    overCap();
    (quickService.check as jest.Mock).mockImplementation((t: string, id?: string) => realCheck(t, id));
    const res = await post('/v1/grammar/check-v2', { text: 'I ate a apple today.', language: 'en', allowRulesFallback: true }, 'premium');
    expect(res.status).toBe(429);
    expect(res.body.error).toMatchObject({ code: 'WORD_LIMIT_REACHED', details: expect.objectContaining({ scope: 'fair-use' }) });
    expect(mockInvoke).not.toHaveBeenCalled();
  });

  it('not opted in: the fair-use 429, never a rules answer shown as an AI result', async () => {
    overCap();
    const res = await post('/v1/grammar/check-v2', { text: TIBETAN[0] }, 'premium');
    expect(res.status).toBe(429);
    expect(res.body.error.details).toMatchObject({ scope: 'fair-use', windowHours: 5 });
    expect(quickService.check).not.toHaveBeenCalled();
    expect(mockInvoke).not.toHaveBeenCalled();
  });

  it('the v1 /check route has no rules answer: the fair-use 429', async () => {
    overCap();
    const res = await post('/v1/grammar/check', { text: TIBETAN[0], allowRulesFallback: true }, 'premium');
    expect(res.status).toBe(429);
    expect(mockInvoke).not.toHaveBeenCalled();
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
