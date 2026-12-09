/**
 * The grammar check's `mode`: `grammar` (default, every plan) and `clarity` (Premium, English only).
 * The real router, tier gate, access rules, word-quota middleware and grammar service run, as in
 * grammar.selection.route.test.ts. Mocked: sign-in, blocklist, rate limiter, Firestore, usage, AI provider.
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
import grammarRouter, { asksForPaidMode } from '../../src/modules/grammar/grammar.router';
import { errorMiddleware } from '../../src/middleware/error.middleware';
import { accessService } from '../../src/services/access.service';
import { DEFAULT_WORD_LIMITS } from '../../src/domain/plans';

const TEXT = 'In order to be able to finish on time, i has to start early.';
const CLEAR = 'To finish on time, I have to start early.';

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
  mockInvoke.mockResolvedValue(JSON.stringify({ fixed_text: CLEAR, honorific_register: 'unknown' }));
});

// The Firestore mock has no doc id, so the user being read is tracked here.
let currentUid = 'free';
const as = (uid: string, body: unknown, path?: string) => {
  currentUid = uid;
  return post(uid, body, path);
};


/** The system prompt the AI provider was called with. */
const systemPrompt = (): string => String(mockInvoke.mock.calls[0][0][0].content);

describe('grammar mode (the default): open to every plan', () => {
  it.each([['no mode', {}], ['mode grammar', { mode: 'grammar' }]])('%s: a free user gets the grammar check', async (_n, extra) => {
    mockInvoke.mockResolvedValue(JSON.stringify({ fixed_text: 'In order to be able to finish on time, I have to start early.' }));
    const res = await as('free', { text: TEXT, language: 'en', ...extra });
    expect(res.status).toBe(200);
    expect(res.body.data.mode).toBe('grammar');
    expect(systemPrompt()).toContain('English proofreader');
    expect(systemPrompt()).not.toContain('clearer');
    expect(res.body.data.corrections.map((c: { error_type: string }) => c.error_type)).not.toContain('clarity');
  });
});

describe('clarity mode: Premium only', () => {
  it.each(['free', 'starter', 'expired', 'unknown'])('%s user: 403 PREMIUM_REQUIRED on both endpoints, no model call, nothing charged', async (uid) => {
    for (const path of ['/v1/grammar/check-v2', '/v1/grammar/check']) {
      const res = await as(uid, { text: TEXT, language: 'en', mode: 'clarity' }, path);
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('PREMIUM_REQUIRED');
      expect(res.body.error.message).toContain('Clarity');
    }
    expect(mockInvoke).not.toHaveBeenCalled();
    expect(mockReserve).not.toHaveBeenCalled();
  });

  it.each(['premium', 'paid', 'temporary', 'tester'])('%s user: 200 with the clarity prompt and clarity edits', async (uid) => {
    const res = await as(uid, { text: TEXT, language: 'en', mode: 'clarity' });
    expect(res.status).toBe(200);
    expect(res.body.data.mode).toBe('clarity');
    expect(res.body.data.corrected).toBe(CLEAR);
    expect(systemPrompt()).toContain('make it clearer');
    const types = res.body.data.corrections.map((c: { error_type: string }) => c.error_type);
    expect(types).toContain('clarity'); // "In order to be able to" -> "To"
    expect(res.body.data.summary.byType.clarity).toBe(types.filter((t: string) => t === 'clarity').length);
  });

  it('a failed tier lookup is treated as free (403), not let through', async () => {
    currentUid = 'premium';
    mockUserGet.mockRejectedValue(new Error('firestore down'));
    const res = await post('premium', { text: TEXT, mode: 'clarity' });
    expect(res.status).toBe(403);
    expect(mockInvoke).not.toHaveBeenCalled();
  });

  // Any mode other than grammar meets the gate before validation: a free user cannot learn from a 422.
  it.each([['clarity', 'clarity'], ['an unknown mode', 'shorter'], ['null', null], ['a number', 1], ['an object', { a: 1 }]])('free user, %s: 403', async (_n, mode) => {
    const res = await as('free', { text: TEXT, mode });
    expect(res.status).toBe(403);
    expect(mockInvoke).not.toHaveBeenCalled();
  });

  it('Premium user with an unknown mode: 422, no model call', async () => {
    const res = await as('premium', { text: TEXT, mode: 'shorter' });
    expect(res.status).toBe(422);
    expect(mockInvoke).not.toHaveBeenCalled();
  });

  it('Tibetan text in clarity mode gets the grammar check (clarity is English only)', async () => {
    const tibetan = 'ཁྱེད་རང་ག་པར་ཕེབས་ཀྱི་ཡོད།';
    mockInvoke.mockResolvedValue(JSON.stringify({ fixed_text: tibetan, honorific_register: 'honorific' }));
    const res = await as('premium', { text: tibetan, language: 'auto', mode: 'clarity' });
    expect(res.status).toBe(200);
    expect(res.body.data.mode).toBe('grammar');
    expect(systemPrompt()).toContain('TIBETAN RULES');
  });

  it('clarity with a selection: both Premium options, the answer for the range', async () => {
    const res = await as('premium', { text: TEXT, language: 'en', mode: 'clarity', selection: { start: 0, end: 22 } });
    expect(res.status).toBe(200);
    expect(res.body.data.mode).toBe('clarity');
    expect(res.body.data.selection.start).toBe(0);
  });
});

describe('asksForPaidMode (raw body, before validation)', () => {
  it.each([
    [{}, false], [{ mode: 'grammar' }, false], [undefined, false], [null, false], ['text', false],
    [{ mode: 'clarity' }, true], [{ mode: 'Grammar' }, true], [{ mode: null }, true], [{ mode: undefined }, true],
  ])('%j -> %s', (body, gated) => {
    expect(asksForPaidMode({ body })).toBe(gated);
  });
});
