/**
 * POST /v1/grammar/check-v2 with a selection (selection assist): the Premium gate, validation, the
 * words charged, and the unchanged path without a selection.
 *
 * The real router, tier gate, access rules, word-quota middleware and grammar service run. Mocked:
 * sign-in (the uid comes from a test header), the blocklist, the rate limiter, Firestore (the user
 * document), the usage repository and the AI provider. No network.
 */

const mockUserGet = jest.fn();
const mockReserve = jest.fn();
const mockInvoke = jest.fn();
const mockWordLimits = jest.fn();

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
    TIBETAN_RULES_ENABLED: false,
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
      release: jest.fn().mockResolvedValue(undefined),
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
  quickRateLimiter: (_req: unknown, _res: unknown, next: () => void) => next(),
}));

import express from 'express';
import request from 'supertest';
import grammarRouter, { hasSelectionField } from '../../src/modules/grammar/grammar.router';
import { errorMiddleware } from '../../src/middleware/error.middleware';
import { accessService } from '../../src/services/access.service';
import { requirePaidTierWhen } from '../../src/middleware/tier.middleware';
import { DEFAULT_WORD_LIMITS } from '../../src/domain/plans';

const TEXT = 'i has a apple and she dont know';
const FIXED = "I have an apple and she doesn't know.";
const SELECTION = { start: 2, end: 13 }; // "has a apple"

const USERS: Record<string, Record<string, unknown> | undefined> = {
  free: { tier: 'free' },
  starter: { tier: 'starter' },
  premium: { tier: 'premium' },
  paid: { tier: 'paid' }, // the old name for Premium
  expired: { tier: 'premium', tierExpiresAt: '2020-01-01T00:00:00.000Z' },
  temporary: { tier: 'premium', tierExpiresAt: '2999-01-01T00:00:00.000Z' },
  tester: { tier: 'free', role: 'tester' },
  unknown: undefined,
};

function makeApp() {
  const app = express();
  app.use(express.json());
  app.use('/v1/grammar', grammarRouter);
  app.use(errorMiddleware);
  return app;
}

const post = (uid: string | null, body: unknown, path = '/v1/grammar/check-v2') => {
  const req = request(makeApp()).post(path);
  if (uid) req.set('x-test-uid', uid);
  return req.send(body as object);
};

beforeEach(() => {
  jest.clearAllMocks();
  accessService.invalidateAll();
  mockWordLimits.mockReturnValue(DEFAULT_WORD_LIMITS);
  mockUserGet.mockImplementation(async () => ({ data: () => USERS[currentUid] }));
  mockReserve.mockImplementation(async (uid: string, words: number) => ({
    reservation: { uid, words, extra: false, day: 'd', month: 'm' },
  }));
  mockInvoke.mockResolvedValue(JSON.stringify({ fixed_text: FIXED, honorific_register: 'unknown' }));
});

// The Firestore mock has no doc id, so the user being read is tracked here.
let currentUid = 'free';
const as = (uid: string, body: unknown, path?: string) => {
  currentUid = uid;
  return post(uid, body, path);
};

describe('Premium gate on a ranged check', () => {
  it.each(['free', 'starter', 'expired', 'unknown'])('%s user: 403 PREMIUM_REQUIRED, no model call, nothing charged', async (uid) => {
    const res = await as(uid, { text: TEXT, language: 'en', selection: SELECTION });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('PREMIUM_REQUIRED');
    expect(res.body.error.message).toContain('Premium');
    expect(mockInvoke).not.toHaveBeenCalled();
    expect(mockReserve).not.toHaveBeenCalled();
  });

  it.each(['premium', 'paid', 'temporary', 'tester'])('%s user: 200 with the answer for the range', async (uid) => {
    const res = await as(uid, { text: TEXT, language: 'en', selection: SELECTION });
    expect(res.status).toBe(200);
    expect(res.body.data.selection).toEqual({ start: 2, end: 13, original: 'has a apple', corrected: 'have an apple' });
    expect(res.body.data.corrections.map((c: { original: string }) => c.original)).toEqual(['has', 'a']);
    expect(res.body.data.original).toBe(TEXT);
    expect(res.body.data.corrected).toBe('i have an apple and she dont know');
  });

  it('no signed-in user: 401, never a ranged answer', async () => {
    const res = await post(null, { text: TEXT, selection: SELECTION });
    expect(res.status).toBe(401);
    expect(mockInvoke).not.toHaveBeenCalled();
  });

  it('a failed tier lookup is treated as free (403), not let through', async () => {
    currentUid = 'premium';
    mockUserGet.mockRejectedValue(new Error('firestore down'));
    const res = await post('premium', { text: TEXT, selection: SELECTION });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('PREMIUM_REQUIRED');
    expect(mockInvoke).not.toHaveBeenCalled();
  });

  // Every shape of a `selection` field meets the gate before validation: a free user can neither
  // get a ranged answer nor learn from a 422 how to shape one.
  it.each([
    ['null', null],
    ['a string', '2-13'],
    ['an array', [2, 13]],
    ['an empty object', {}],
    ['number strings', { start: '2', end: '13' }],
    ['a reversed range', { start: 13, end: 2 }],
    ['a range past the text', { start: 0, end: 99999 }],
    ['false', false],
    ['zero', 0],
    ['an extra key', { start: 2, end: 13, mode: 'free' }],
  ])('free user with a malformed selection (%s): 403, no model call', async (_name, selection) => {
    const res = await as('free', { text: TEXT, selection });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('PREMIUM_REQUIRED');
    expect(mockInvoke).not.toHaveBeenCalled();
  });

  it('a body that is not a JSON object cannot carry a selection: validation refuses it', async () => {
    const res = await request(makeApp())
      .post('/v1/grammar/check-v2')
      .set('x-test-uid', 'free')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify([{ text: TEXT, selection: SELECTION }]));
    expect(res.status).toBe(422);
    expect(mockInvoke).not.toHaveBeenCalled();
  });

  it('a differently spelled field is not a selection: a free user gets a normal whole-text check', async () => {
    const res = await as('free', { text: TEXT, Selection: SELECTION, range: SELECTION });
    expect(res.status).toBe(200);
    expect(res.body.data.selection).toBeUndefined();
    expect(res.body.data.corrections).toHaveLength(5);
  });
});

describe('hasSelectionField() and requirePaidTierWhen()', () => {
  it.each([
    [{ selection: SELECTION }, true],
    [{ selection: null }, true],
    [{ selection: undefined }, true],
    [JSON.parse('{"__proto__": {"selection": 1}}'), false],
    [Object.create({ selection: SELECTION }), true], // inherited: still gated
    [{ text: 'x' }, false],
    [{}, false],
    [undefined, false],
    [null, false],
    ['selection', false],
    [[], false],
  ])('hasSelectionField(%j) → %s', (body, expected) => {
    expect(hasSelectionField({ body })).toBe(expected);
  });

  it('gates the request when the test itself throws (fails closed)', async () => {
    currentUid = 'free';
    const next = jest.fn();
    const gate = requirePaidTierWhen(() => {
      throw new Error('boom');
    }, 'Selection assist');
    await gate({ user: { uid: 'free' } } as never, {} as never, next);
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ code: 'PREMIUM_REQUIRED', statusCode: 403 }));
  });

  it('does not look up the tier when the option is not used', async () => {
    const next = jest.fn();
    await requirePaidTierWhen(() => false, 'Selection assist')({ user: { uid: 'free' } } as never, {} as never, next);
    expect(next).toHaveBeenCalledWith();
    expect(mockUserGet).not.toHaveBeenCalled();
  });
});

describe('validation of the selection (Premium user)', () => {
  it.each([
    ['null', null],
    ['a string', '2-13'],
    ['an array', [2, 13]],
    ['an empty object', {}],
    ['a missing end', { start: 2 }],
    ['number strings', { start: '2', end: '13' }],
    ['fractions', { start: 2.5, end: 13 }],
    ['a negative start', { start: -1, end: 13 }],
    ['an empty range', { start: 5, end: 5 }],
    ['a reversed range', { start: 13, end: 2 }],
    ['an end past the text', { start: 0, end: TEXT.length + 1 }],
    ['a huge end', { start: 0, end: 1e308 }],
    ['an unknown key', { start: 2, end: 13, snap: false }],
    ['only whitespace selected', { start: 1, end: 2 }],
  ])('%s → 422, no model call, nothing charged', async (_name, selection) => {
    const res = await as('premium', { text: TEXT, selection });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.message).toContain('selection');
    expect(mockInvoke).not.toHaveBeenCalled();
    expect(mockReserve).not.toHaveBeenCalled();
  });

  it('accepts the whole text as the range (end = length)', async () => {
    const res = await as('premium', { text: TEXT, selection: { start: 0, end: TEXT.length } });
    expect(res.status).toBe(200);
    expect(res.body.data.corrections).toHaveLength(5);
    expect(res.body.data.corrected).toBe(FIXED);
  });

  it('measures the range against the text as sent, untrimmed', async () => {
    const sent = `   ${TEXT}  `;
    const ok = await as('premium', { text: sent, selection: { start: 5, end: 8 } }); // "has"
    expect(ok.status).toBe(200);
    expect(ok.body.data.selection).toMatchObject({ start: 5, end: 8, original: 'has', corrected: 'have' });
    expect(ok.body.data.original).toBe(sent);

    const tooFar = await as('premium', { text: sent, selection: { start: 5, end: sent.length + 1 } });
    expect(tooFar.status).toBe(422);
  });
});

describe('words charged', () => {
  it('a ranged check is charged the words of the range used, not of the whole text', async () => {
    await as('premium', { text: TEXT, selection: SELECTION });
    expect(mockReserve.mock.calls[0][1]).toBe(3); // has a apple
  });

  it('a range that cuts a word is charged the whole word', async () => {
    await as('premium', { text: TEXT, selection: { start: 9, end: 10 } }); // inside "apple"
    expect(mockReserve.mock.calls[0][1]).toBe(1);
  });

  it('a range of punctuation only is charged one word, never zero', async () => {
    const res = await as('premium', { text: 'Hello , world', selection: { start: 6, end: 7 } });
    expect(res.status).toBe(200);
    expect(mockReserve.mock.calls[0][1]).toBe(1);
  });

  it('Tibetan syllables in the range are counted at the Tibetan weight', async () => {
    const text = 'ང་ཡི་དེབ་རེད།';
    mockInvoke.mockResolvedValue(JSON.stringify({ fixed_text: 'ངའི་དེབ་ཡིན།', honorific_register: 'unknown' }));
    const res = await as('premium', { text, language: 'bo', selection: { start: 10, end: 13 } });
    expect(res.status).toBe(200);
    expect(res.body.data.selection).toMatchObject({ start: 9, end: 13 });
    expect(mockReserve.mock.calls[0][1]).toBe(3); // one syllable × 3
  });

  it('a small range in a long text is charged a tenth of the whole text, so the fair-use cap still bounds model calls', async () => {
    const long = `${'word '.repeat(400)}i has a apple`; // 404 words
    mockInvoke.mockResolvedValue(JSON.stringify({ fixed_text: `${'word '.repeat(400)}I have an apple`, honorific_register: 'unknown' }));
    const res = await as('premium', { text: long, selection: { start: 2002, end: 2005 } }); // "has"
    expect(res.status).toBe(200);
    expect(res.body.data.selection).toMatchObject({ original: 'has', corrected: 'have' });
    expect(mockReserve.mock.calls[0][1]).toBe(41);
  });

  it('a check without a selection is charged the whole text, as before', async () => {
    await as('premium', { text: TEXT });
    expect(mockReserve.mock.calls[0][1]).toBe(8);
  });
});

describe('without a selection (unchanged)', () => {
  it.each(['free', 'starter', 'premium', 'expired'])('%s user: 200, every correction, no `selection` in the answer', async (uid) => {
    const res = await as(uid, { text: TEXT, language: 'en' });
    expect(res.status).toBe(200);
    expect(res.body.data.selection).toBeUndefined();
    expect(res.body.data.corrected).toBe(FIXED);
    expect(res.body.data.corrections).toHaveLength(5);
    expect(Object.keys(res.body.data).sort()).toEqual(
      [
        'corrected', 'correctionGroups', 'corrections', 'engine', 'honorificRegister', 'isCorrect',
        'language', 'meta', 'mode', 'original', 'possibleIssues', 'suggestions', 'summary',
      ].sort(),
    );
  });

  it('the plan limit on characters per request still counts the whole text on a ranged check', async () => {
    // Premium has no such limit by default; an operator can set one in config/settings.wordLimits.
    mockWordLimits.mockReturnValue({ ...DEFAULT_WORD_LIMITS, premium: { ...DEFAULT_WORD_LIMITS.premium, maxChars: 500 } });
    const long = 'word '.repeat(120).trim(); // 599 characters
    const res = await as('premium', { text: long, selection: { start: 0, end: 4 } });
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('TEXT_TOO_LONG_FOR_PLAN');
    expect(mockInvoke).not.toHaveBeenCalled();
  });
});

describe('/v1/grammar/check (v1) has no ranged mode', () => {
  it('ignores a selection: whole-text answer for a free user, charged in full', async () => {
    const res = await as('free', { text: TEXT, selection: SELECTION }, '/v1/grammar/check');
    expect(res.status).toBe(200);
    expect(res.body.data.selection).toBeUndefined();
    expect(res.body.data.corrections).toHaveLength(5);
    expect(mockReserve.mock.calls[0][1]).toBe(8);
  });
});
