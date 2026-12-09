/**
 * The `dictionary` field of POST /v1/grammar/check-v2, its rules fallback and POST /v1/grammar/quick
 * (docs/engineering/PERSONAL-DICTIONARY-PLAN.md §3.3): validation, filtering on every answer, and no
 * words charged for it. Real router, word-quota middleware, services and Tibetan rules; the AI and
 * Harper are fakes. Mocks as in grammar.quick.route.test.ts. No network.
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
import grammarRouter from '../../src/modules/grammar/grammar.router';
import { errorMiddleware } from '../../src/middleware/error.middleware';
import { accessService } from '../../src/services/access.service';
import { DEFAULT_WORD_LIMITS } from '../../src/domain/plans';
import { quickService } from '../../src/modules/grammar/quick.service';
import type { LintLike, Linter } from '../../src/utils/basic-check/harper-lints';

/** A fake Harper: "a apple" → "an apple" (Grammar) and "Samye" → "Same" (Usage), wherever they are. */
const lintAt = (text: string, find: string, len: number, kind: string, replacement: string): LintLike[] => {
  const at = text.indexOf(find);
  if (at < 0) return [];
  return [{
    lint_kind: () => kind,
    span: () => ({ start: at, end: at + len }),
    message: () => 'fake',
    suggestions: () => [{ kind: () => 0, get_replacement_text: () => replacement }],
  }];
};
/** A fake spelling lint on `find` with Harper's suggestions, best first. */
const spellAt = (text: string, find: string, options: string[]): LintLike[] => {
  const at = text.indexOf(find);
  if (at < 0) return [];
  return [{
    lint_kind: () => 'Spelling',
    span: () => ({ start: at, end: at + find.length }),
    message: () => `Did you mean to spell \`${find}\` this way?`,
    suggestions: () => options.map((o) => ({ kind: () => 0, get_replacement_text: () => o })),
  }];
};
const fakeLinter = jest.fn(async (): Promise<Linter> => ({
  lint: async (text: string): Promise<LintLike[]> => [
    ...lintAt(text, 'Samye', 5, 'Usage', 'Same'),
    ...lintAt(text, 'a apple', 1, 'Grammar', 'an'),
    ...spellAt(text, 'realy', ['really', 'ready', 'real', 'relay']),
  ],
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

const TEXT = 'We went to Samye and I ate a apple.';
const KEPT = 'We went to Samye and I ate an apple.';
const originals = (d: { corrections: { original: string }[] }) => d.corrections.map((c) => c.original);

describe.each(['/v1/grammar/check-v2', '/v1/grammar/quick'])('%s: the dictionary field', (path) => {
  it('422 for more than 200 words', async () => {
    const res = await post(path, { text: TEXT, dictionary: Array.from({ length: 201 }, (_, i) => `w${i}`) });
    expect(res.status).toBe(422);
  });

  it('422 for a 65-character entry; 64 is accepted', async () => {
    expect((await post(path, { text: TEXT, dictionary: ['x'.repeat(65)] })).status).toBe(422);
    mockInvoke.mockResolvedValue(JSON.stringify({ fixed_text: TEXT, honorific_register: 'unknown' }));
    expect((await post(path, { text: TEXT, dictionary: ['x'.repeat(64)] })).status).toBe(200);
  });

  it('422 when it is not a list of strings', async () => {
    expect((await post(path, { text: TEXT, dictionary: 'Samye' })).status).toBe(422);
    expect((await post(path, { text: TEXT, dictionary: [42] })).status).toBe(422);
  });
});

describe('POST /v1/grammar/check-v2 with a dictionary', () => {
  it('the model changing a dictionary word is filtered; invalid entries are ignored', async () => {
    mockInvoke.mockResolvedValue(JSON.stringify({ fixed_text: 'We went to same and I ate an apple.', honorific_register: 'unknown' }));
    const res = await post('/v1/grammar/check-v2', { text: TEXT, language: 'en', dictionary: ['Samye', 'two words', '<b>', ''] });
    expect(res.status).toBe(200);
    expect(res.body.data.corrected).toBe(KEPT);
    expect(originals(res.body.data)).toEqual(['a']);
    expect(res.body.data.summary.total).toBe(1);
  });

  it('the words are not charged: the same words reserved with and without them', async () => {
    mockInvoke.mockResolvedValue(JSON.stringify({ fixed_text: KEPT, honorific_register: 'unknown' }));
    await post('/v1/grammar/check-v2', { text: TEXT, language: 'en' });
    await post('/v1/grammar/check-v2', {
      text: TEXT,
      language: 'en',
      dictionary: ['Samye', 'apple', ...Array.from({ length: 150 }, (_, i) => `word${i}`)],
    });
    expect(mockReserve).toHaveBeenCalledTimes(2);
    expect(mockReserve.mock.calls[1][1]).toBe(mockReserve.mock.calls[0][1]);
  });

  it('the rules fallback answer is filtered too', async () => {
    mockInvoke.mockRejectedValue(new Error('503 Service Unavailable'));
    const plain = await post('/v1/grammar/check-v2', { text: TEXT, language: 'en', allowRulesFallback: true });
    expect(plain.body.data).toMatchObject({ fallback: 'rules', corrected: 'We went to Same and I ate an apple.' });
    const res = await post('/v1/grammar/check-v2', { text: TEXT, language: 'en', allowRulesFallback: true, dictionary: ['Samye'] });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ engine: 'rules', fallback: 'rules', corrected: KEPT, isCorrect: false });
    expect(originals(res.body.data)).toEqual(['a']);
    expect(res.body.data.summary.total).toBe(1);
    expect(mockRelease).toHaveBeenCalled(); // still refunded
  });
});

describe('POST /v1/grammar/quick with a dictionary', () => {
  it('drops the rule fix on a dictionary word, keeps the others, charges nothing', async () => {
    const plain = await post('/v1/grammar/quick', { text: TEXT });
    expect(plain.body.data.corrected).toBe('We went to Same and I ate an apple.');
    const res = await post('/v1/grammar/quick', { text: TEXT, dictionary: ['Samye'] });
    expect(res.status).toBe(200);
    expect(res.body.data.corrected).toBe(KEPT);
    expect(originals(res.body.data)).toEqual(['a']);
    expect(res.body.data.correctionGroups).toHaveLength(1);
    expect(res.body.data.summary).toMatchObject({ total: 1 });
    expect(mockReserve).not.toHaveBeenCalled();
  });

  it('a Tibetan dictionary word keeps its rule fix out', async () => {
    // The rules join "སློབགྲྭར" (a missing tsheg); with the word in the dictionary that fix is dropped.
    const text = '་ཁྱེད རང་སློབགྲྭར་ཕེབས་་ཀྱི་ཡིན །ང་ཡང་འགྲོ་གི་ཡིན';
    const plain = (await post('/v1/grammar/quick', { text })).body.data;
    const touching = plain.corrections.filter((c: { original: string }) => c.original.includes('སློབགྲྭ'));
    expect(touching.length).toBeGreaterThan(0);
    expect(plain.corrected).not.toContain('སློབགྲྭ');
    const res = (await post('/v1/grammar/quick', { text, dictionary: ['སློབགྲྭ'] })).body.data;
    expect(res.corrected).toContain('སློབགྲྭ');
    expect(res.corrections.length).toBeLessThan(plain.corrections.length);
  });

  // The shared filter (harper-lints.ts spellingIssues): a misspelt word is a possible issue with up to
  // three of Harper's options, never a one-click fix, and the dictionary keeps it out like the clients.
  it('English spelling: pick from up to 3 options, never a fix; a dictionary word is not flagged', async () => {
    const text = 'I realy ate a apple.';
    const plain = (await post('/v1/grammar/quick', { text })).body.data;
    expect(originals(plain)).toEqual(['a']);
    expect(plain.possibleIssues).toEqual([
      expect.objectContaining({ rule_id: 'harper:spelling', error_type: 'spelling', original: 'realy', options: ['really', 'ready', 'real'], start_index: 2, end_index: 7 }),
    ]);
    const kept = (await post('/v1/grammar/quick', { text, dictionary: ['realy'] })).body.data;
    expect(kept.possibleIssues).toEqual([]);
    expect(originals(kept)).toEqual(['a']);
  });

  it('without a dictionary, or with words not in the text, the answer is the same', async () => {
    const a = (await post('/v1/grammar/quick', { text: TEXT })).body.data;
    const b = (await post('/v1/grammar/quick', { text: TEXT, dictionary: ['Lhasa'] })).body.data;
    for (const d of [a, b]) delete d.meta.processingTimeMs;
    expect(b).toEqual(a);
  });
});
