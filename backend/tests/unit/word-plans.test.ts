/**
 * Word counting, plans, access resolution for plans, and the word-quota middleware.
 */

const mockGetAccess = jest.fn();
const mockGetCounts = jest.fn();
const mockAdd = jest.fn();
const mockRelease = jest.fn();

jest.mock('../../src/services/access.service', () => ({
  accessService: { getAccess: (...a: unknown[]) => mockGetAccess(...a) },
}));
jest.mock('../../src/repositories/word-usage.repository', () => {
  const actual = jest.requireActual('../../src/repositories/word-usage.repository');
  return {
    ...actual,
    wordUsageRepository: {
      getCounts: (...a: unknown[]) => mockGetCounts(...a),
      add: (...a: unknown[]) => mockAdd(...a),
      // The real one runs in a Firestore transaction; here: read the mocked counts, charge via add.
      reserve: async (uid: string, words: number, extra: boolean, refuse: (c: unknown) => unknown) => {
        const counts = await mockGetCounts(uid);
        const refused = refuse(counts);
        if (refused !== null) return { refused };
        await mockAdd(uid, words, new Date(), extra);
        return { reservation: { uid, words, extra, day: 'd', month: 'm' }, counts };
      },
      release: (...a: unknown[]) => mockRelease(...a),
    },
  };
});
jest.mock('../../src/config/firebase', () => ({ firestoreDb: {}, firebaseAuth: {}, firebaseMessaging: {} }));

import { EventEmitter } from 'events';
import type { Request, Response } from 'express';
import { countWords, billableWords, TIBETAN_WORD_WEIGHT } from '../../src/utils/word-count';
import { DEFAULT_WORD_LIMITS, mergeWordLimits, periodKey, periodResetAt, planFromTier } from '../../src/domain/plans';
import { resolveAccess } from '../../src/domain/access';
import { buildWordStatus } from '../../src/repositories/word-usage.repository';
import { wordQuota, wordsForRequest } from '../../src/middleware/word-quota.middleware';

describe('countWords', () => {
  it('counts English words and ignores lone punctuation', () => {
    expect(countWords('Hello, how are you? — fine.')).toMatchObject({ words: 5, tibetanSyllables: 0, billable: 5 });
  });

  it('counts Tibetan syllables between tsheg and shad, weighted', () => {
    const c = countWords('བཀྲ་ཤིས་བདེ་ལེགས། ཁྱེད་རང་');
    expect(c.tibetanSyllables).toBe(6);
    expect(c.billable).toBe(6 * TIBETAN_WORD_WEIGHT);
  });

  it('handles mixed text and empty input', () => {
    expect(countWords('Tibet བོད་ is big').billable).toBe(3 + 1 * TIBETAN_WORD_WEIGHT);
    expect(billableWords('')).toBe(0);
    expect(billableWords('   ། ')).toBe(0);
  });
});

describe('plans', () => {
  it('maps stored tiers to plans; paid is premium', () => {
    expect(planFromTier('paid')).toBe('premium');
    expect(planFromTier('starter')).toBe('starter');
    expect(planFromTier(undefined)).toBe('free');
  });

  it('merges stored overrides with defaults', () => {
    const m = mergeWordLimits({ free: { words: 3000 } });
    expect(m.free).toEqual({ ...DEFAULT_WORD_LIMITS.free, words: 3000 });
    expect(m.starter).toEqual(DEFAULT_WORD_LIMITS.starter);
  });

  it('builds period keys and reset times in UTC', () => {
    const now = new Date('2026-11-30T23:30:00Z');
    expect(periodKey('day', now)).toBe('2026-11-30');
    expect(periodKey('month', now)).toBe('2026-11');
    expect(periodResetAt('day', now)).toBe('2026-12-01T00:00:00.000Z');
    expect(periodResetAt('month', now)).toBe('2026-12-01T00:00:00.000Z');
  });
});

describe('resolveAccess with plans', () => {
  const tierLimitsFor = () => ({ dailyTokens: 5000, maxRequestTokens: 5000 });

  it('free, starter and premium get their plan and feature tier', () => {
    expect(resolveAccess({ userTier: 'free', tierLimitsFor })).toMatchObject({
      plan: 'free',
      tier: 'free',
      words: DEFAULT_WORD_LIMITS.free,
    });
    expect(resolveAccess({ userTier: 'starter', tierLimitsFor })).toMatchObject({ plan: 'starter', tier: 'free' });
    expect(resolveAccess({ userTier: 'paid', tierLimitsFor })).toMatchObject({ plan: 'premium', tier: 'paid' });
  });

  it('a group can raise the plan, and an override sets word limits', () => {
    const a = resolveAccess({
      userTier: 'free',
      tierLimitsFor,
      group: { id: 'g', name: 'g', tier: 'starter', createdBy: 'x', createdAt: '', updatedAt: '' },
      override: { userId: 'u', limits: { wordsPerPeriod: 999, maxChars: null }, reason: 'test', setBy: 'x', createdAt: '' },
    });
    expect(a.plan).toBe('starter');
    expect(a.words).toMatchObject({ period: 'month', words: 999, maxChars: null });
  });

  it('admins have no word limits', () => {
    expect(resolveAccess({ role: 'admin', userTier: 'free', tierLimitsFor }).words).toMatchObject({
      words: null,
      maxChars: null,
    });
  });
});

describe('buildWordStatus', () => {
  it('uses the day count for daily plans and the month count for monthly plans', () => {
    const counts = { today: 100, thisMonth: 5000, extrasToday: 0, extrasThisMonth: 0, hours: {} };
    expect(buildWordStatus('free', DEFAULT_WORD_LIMITS.free, counts)).toMatchObject({
      used: 100,
      remaining: 4900,
      isExceeded: false,
    });
    expect(buildWordStatus('starter', DEFAULT_WORD_LIMITS.starter, counts)).toMatchObject({
      used: 5000,
      remaining: 195000,
    });
    expect(buildWordStatus('premium', DEFAULT_WORD_LIMITS.premium, counts)).toMatchObject({
      limit: null,
      remaining: null,
      isExceeded: false,
    });
  });
});

describe('wordsForRequest', () => {
  it('charges the text, or the prompt plus the requested length (characters) for content', () => {
    expect(wordsForRequest('grammar', { text: 'one two three' }).words).toBe(3);
    expect(wordsForRequest('content', { prompt: 'write a poem', maxLength: 600 }).words).toBe(3 + 100);
    expect(wordsForRequest('content', { prompt: 'poem', maxLength: 500, language: 'tibetan' }).words).toBe(1 + 300);
  });
});

describe('wordQuota middleware', () => {
  function run(body: Record<string, unknown>, status = 200, task: Parameters<typeof wordQuota>[0] = 'grammar') {
    const next = jest.fn();
    const res = Object.assign(new EventEmitter(), { statusCode: status }) as unknown as Response;
    const req = { user: { uid: 'u1' }, body, id: 'r1' } as unknown as Request;
    return wordQuota(task)(req, res, next).then(() => ({ next, res }));
  }

  const free = { plan: 'free', words: DEFAULT_WORD_LIMITS.free };

  beforeEach(() => {
    mockGetAccess.mockReset();
    mockGetCounts.mockReset();
    mockAdd.mockReset().mockResolvedValue(undefined);
    mockRelease.mockReset().mockResolvedValue(undefined);
  });

  it('refuses text longer than the plan allows with 413', async () => {
    mockGetAccess.mockResolvedValue(free);
    const { next } = await run({ text: 'a'.repeat(501) });
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ code: 'TEXT_TOO_LONG_FOR_PLAN', statusCode: 413 }));
  });

  it('refuses when the period is used up with 429', async () => {
    mockGetAccess.mockResolvedValue(free);
    mockGetCounts.mockResolvedValue({ today: 5000, thisMonth: 5000, extrasToday: 0, extrasThisMonth: 0, hours: {} });
    const { next } = await run({ text: 'hello' });
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ code: 'WORD_LIMIT_REACHED', statusCode: 429 }));
  });

  // The old hard daily cap (100,000 a day, then 429 until midnight UTC) is replaced by the rolling
  // fair-use windows (owner, 2026-11-26); those are tested in fair-use.test.ts.
  it('no longer stops an unlimited plan on the day count alone', async () => {
    mockGetAccess.mockResolvedValue({ plan: 'premium', words: DEFAULT_WORD_LIMITS.premium });
    mockGetCounts.mockResolvedValue({ today: 100_000, thisMonth: 100_000, extrasToday: 0, extrasThisMonth: 0, hours: {} });
    const { next } = await run({ text: 'hello' });
    expect(next).toHaveBeenCalledWith();
  });

  it('charges the words before the request runs and keeps them after a successful response', async () => {
    mockGetAccess.mockResolvedValue(free);
    mockGetCounts.mockResolvedValue({ today: 0, thisMonth: 0, extrasToday: 0, extrasThisMonth: 0, hours: {} });
    const { next, res } = await run({ text: 'one two three' });
    expect(next).toHaveBeenCalledWith();
    expect(mockAdd).toHaveBeenCalledWith('u1', 3, expect.any(Date), false);
    res.emit('finish');
    expect(mockAdd).toHaveBeenCalledTimes(1);
    expect(mockRelease).not.toHaveBeenCalled();
  });

  it('refunds failed requests', async () => {
    mockGetAccess.mockResolvedValue(free);
    mockGetCounts.mockResolvedValue({ today: 0, thisMonth: 0, extrasToday: 0, extrasThisMonth: 0, hours: {} });
    const { res } = await run({ text: 'one two' }, 500);
    res.emit('finish');
    expect(mockRelease).toHaveBeenCalledWith(expect.objectContaining({ uid: 'u1', words: 2, extra: false }));
  });

  it('charges after a successful response when the check failed open', async () => {
    mockGetAccess.mockResolvedValue(free);
    mockGetCounts.mockRejectedValue(new Error('firestore down'));
    const { next, res } = await run({ text: 'one two three' });
    expect(next).toHaveBeenCalledWith();
    expect(mockAdd).not.toHaveBeenCalled();
    res.emit('finish');
    expect(mockAdd).toHaveBeenCalledWith('u1', 3, expect.any(Date), false);
  });

  it('locks tone, translation and content once the Free extras allowance is used, but not grammar', async () => {
    mockGetAccess.mockResolvedValue(free);
    mockGetCounts.mockResolvedValue({ today: 300, thisMonth: 300, extrasToday: 200, extrasThisMonth: 200, hours: {} });
    const tone = await run({ text: 'hello' }, 200, 'tone');
    expect(tone.next).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'WORD_LIMIT_REACHED', statusCode: 429, details: expect.objectContaining({ scope: 'extras' }) }),
    );
    const grammar = await run({ text: 'hello' });
    expect(grammar.next).toHaveBeenCalledWith();
  });

  it('counts extra tools against the extras allowance', async () => {
    mockGetAccess.mockResolvedValue(free);
    mockGetCounts.mockResolvedValue({ today: 0, thisMonth: 0, extrasToday: 0, extrasThisMonth: 0, hours: {} });
    const { res } = await run({ text: 'one two' }, 200, 'translation');
    res.emit('finish');
    expect(mockAdd).toHaveBeenCalledWith('u1', 2, expect.any(Date), true);
  });

  it('fails open when usage cannot be read', async () => {
    mockGetAccess.mockRejectedValue(new Error('firestore down'));
    const { next } = await run({ text: 'hello' });
    expect(next).toHaveBeenCalledWith();
  });
});
