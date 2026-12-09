/**
 * The new plans' units allowance (docs/billing/PAYMENTS-PLAN.md §8.2–8.3), behind NEW_PLANS_ENABLED.
 * Pure counter math, settings and admin schema, the word-quota middleware with the switch on, and
 * parity with the switch off. No network, no Firestore.
 */

const mockGetAccess = jest.fn();
const mockGetCounts = jest.fn();
const mockAdd = jest.fn();
const mockRelease = jest.fn();
const mockGetAllowance = jest.fn();
let mockFlag = false;

jest.mock('../../src/config/new-plans', () => ({ newPlansEnabled: () => mockFlag }));
jest.mock('../../src/services/access.service', () => ({
  accessService: { getAccess: (...a: unknown[]) => mockGetAccess(...a) },
}));
jest.mock('../../src/repositories/config.repository', () => ({
  configRepository: { getAllowance: (...a: unknown[]) => mockGetAllowance(...a) },
}));
jest.mock('../../src/repositories/word-usage.repository', () => {
  const actual = jest.requireActual('../../src/repositories/word-usage.repository');
  return {
    ...actual,
    wordUsageRepository: {
      getCounts: (...a: unknown[]) => mockGetCounts(...a),
      add: (...a: unknown[]) => mockAdd(...a),
      // The real one runs in a Firestore transaction; here: read the mocked counts, charge via add,
      // passing the split exactly as the middleware handed it over.
      reserve: async (uid: string, words: number, extra: boolean, refuse: (c: unknown) => unknown, ...rest: unknown[]) => {
        const counts = await mockGetCounts(uid);
        const refused = refuse(counts);
        if (refused !== null) return { refused };
        await mockAdd(uid, words, new Date(), extra, ...rest.slice(1));
        const split = rest[1];
        return { reservation: { uid, words, extra, day: 'd', month: 'm', hour: 'h', ...(split ? { split } : {}) }, counts };
      },
      release: (...a: unknown[]) => mockRelease(...a),
    },
  };
});
jest.mock('../../src/config/firebase', () => ({ firestoreDb: {}, firebaseAuth: {}, firebaseMessaging: {} }));

import { EventEmitter } from 'events';
import type { Request, Response } from 'express';
import {
  allowanceCounters,
  DEFAULT_ALLOWANCE,
  EMPTY_LANG_COUNTS,
  exhaustedCounter,
  exhaustedMessage,
  mergeAllowance,
  unitsFor,
  type AllowanceConfig,
  type LangCounts,
} from '../../src/domain/allowance';
import { DEFAULT_WORD_LIMITS } from '../../src/domain/plans';
import { resolveAccess } from '../../src/domain/access';
import { countUnits } from '../../src/utils/word-count';
import { configUpdateSchema } from '../../src/modules/admin/admin.schema';
import { splitForRequest, usesAllowance, wordQuota, wordsForRequest, type WordTask } from '../../src/middleware/word-quota.middleware';
import type { UsageCounts } from '../../src/repositories/word-usage.repository';

const NOW = new Date('2026-12-09T10:00:00.000Z');
const BO_SYL = 'བཀྲ་'; // one Tibetan syllable
const W4: AllowanceConfig = { ...DEFAULT_ALLOWANCE, tibetanWeight: 4 };
const W10: AllowanceConfig = { ...DEFAULT_ALLOWANCE, tibetanWeight: 10 };

function lang(p: Partial<LangCounts>): LangCounts {
  return { ...EMPTY_LANG_COUNTS, ...p };
}

describe('allowance settings', () => {
  it('defaults match the plan (§8.3, §8.9): weight 4, Free Tibetan in syllables', () => {
    expect(DEFAULT_ALLOWANCE).toEqual({
      tibetanWeight: 4,
      free: { englishWordsPerDay: 5_000, tibetanPerDay: 1_000, tibetanUnit: 'syllables' },
      starter: { unitsPerMonth: 3_000_000, unitsPerDay: 200_000 },
      premium: { englishWordsPerDay: 500_000, tibetanCountedWordsPerMonth: 2_000_000 },
    });
  });

  it('merges a stored setting field by field', () => {
    const m = mergeAllowance({ tibetanWeight: 10, free: { tibetanUnit: 'counted-words' } });
    expect(m.tibetanWeight).toBe(10);
    expect(m.free).toEqual({ englishWordsPerDay: 5_000, tibetanPerDay: 1_000, tibetanUnit: 'counted-words' });
    expect(m.starter).toEqual(DEFAULT_ALLOWANCE.starter);
    expect(mergeAllowance(null)).toEqual(DEFAULT_ALLOWANCE);
  });

  it('the admin config accepts the allowance and refuses bad values', () => {
    const ok = (allowance: unknown) => configUpdateSchema.safeParse({ allowance }).success;
    expect(ok({ tibetanWeight: 4 })).toBe(true);
    expect(ok({ free: { tibetanUnit: 'counted-words', tibetanPerDay: 1000 } })).toBe(true);
    expect(ok({ starter: { unitsPerMonth: 3_000_000 }, premium: { englishWordsPerDay: 500_000 } })).toBe(true);
    expect(ok({ tibetanWeight: 0 })).toBe(false);
    expect(ok({ tibetanWeight: 2.5 })).toBe(false);
    expect(ok({ tibetanWeight: 1000 })).toBe(false);
    expect(ok({ free: { tibetanUnit: 'pages' } })).toBe(false);
    expect(ok({ starter: { unitsPerDay: -1 } })).toBe(false);
    expect(ok({ unknown: 1 })).toBe(false);
  });
});

describe('units', () => {
  it('1 English word = 1 unit; 1 Tibetan syllable = 3 × weight', () => {
    expect(unitsFor(10, 0, 10)).toBe(10);
    expect(unitsFor(0, 1, 10)).toBe(30);
    expect(unitsFor(0, 1, 4)).toBe(12);
    expect(countUnits(`hello world ${BO_SYL}བདེ་`, 10)).toBe(2 + 60);
    expect(countUnits(`hello world ${BO_SYL}བདེ་`, 4)).toBe(2 + 24);
  });
});

describe('allowanceCounters', () => {
  it('Free: English words a day and its own Tibetan syllables a day', () => {
    const [en, bo] = allowanceCounters('free', DEFAULT_ALLOWANCE, lang({ enToday: 1200, boToday: 300 }), NOW);
    expect(en).toMatchObject({ id: 'free-english-day', unit: 'words', used: 1200, limit: 5000, left: 3800, resetAt: '2026-12-10T00:00:00.000Z' });
    expect(bo).toMatchObject({ id: 'free-tibetan-day', unit: 'syllables', used: 300, limit: 1000, left: 700 });
  });

  it('Free Tibetan can be set to counted words (syllables × 3)', () => {
    const cfg = mergeAllowance({ free: { tibetanUnit: 'counted-words' } });
    const bo = allowanceCounters('free', cfg, lang({ boToday: 300 }), NOW)[1];
    expect(bo).toMatchObject({ unit: 'counted-words', used: 900, left: 100 });
  });

  it('Starter: units a month and a day, Tibetan weighted by the setting', () => {
    const c = lang({ enToday: 1000, enMonth: 50_000, boToday: 100, boMonth: 10_000 });
    const [month, day] = allowanceCounters('starter', W10, c, NOW);
    expect(month).toMatchObject({ id: 'starter-month', unit: 'units', used: 50_000 + 300_000, limit: 3_000_000, resetAt: '2027-01-01T00:00:00.000Z' });
    expect(day).toMatchObject({ id: 'starter-day', used: 1000 + 3000, limit: 200_000 });
    expect(allowanceCounters('starter', W4, c, NOW)[0].used).toBe(50_000 + 120_000);
  });

  it('Premium: English words a day and Tibetan counted words a month', () => {
    const [en, bo] = allowanceCounters('premium', DEFAULT_ALLOWANCE, lang({ enToday: 10, boMonth: 1000 }), NOW);
    expect(en).toMatchObject({ id: 'premium-english-day', used: 10, limit: 500_000 });
    expect(bo).toMatchObject({ id: 'premium-tibetan-month', unit: 'counted-words', used: 3000, limit: 2_000_000 });
  });

  it('a used-up counter refuses only text in its language', () => {
    const counters = allowanceCounters('free', DEFAULT_ALLOWANCE, lang({ enToday: 5000 }), NOW);
    expect(exhaustedCounter(counters, { en: 1, bo: 0 })?.id).toBe('free-english-day');
    expect(exhaustedCounter(counters, { en: 0, bo: 3 })).toBeNull();
    expect(exhaustedCounter(counters, { en: 1, bo: 3 })?.id).toBe('free-english-day');
  });

  it('messages speak of words and syllables, never units', () => {
    for (const plan of ['free', 'starter', 'premium'] as const) {
      const full = lang({ enToday: 9e9, enMonth: 9e9, boToday: 9e9, boMonth: 9e9 });
      for (const c of allowanceCounters(plan, DEFAULT_ALLOWANCE, full, NOW)) {
        expect(exhaustedMessage(c)).not.toMatch(/unit/i);
      }
    }
    const bo = allowanceCounters('premium', DEFAULT_ALLOWANCE, lang({}), NOW)[1];
    expect(exhaustedMessage(bo)).toContain('666,667 syllables');
  });
});

describe('splitForRequest', () => {
  it('splits the same charge as the old word count into English words and Tibetan syllables', () => {
    const body = { text: `one two ${BO_SYL}བདེ་` };
    expect(wordsForRequest('grammar', body)).toMatchObject({ words: 2 + 6, split: { en: 2, bo: 2 } });
    expect(splitForRequest('content', { prompt: 'poem', maxLength: 500, language: 'tibetan' })).toEqual({ en: 1, bo: 100 });
    expect(splitForRequest('content', { prompt: 'write a poem', maxLength: 600 })).toEqual({ en: 103, bo: 0 });
    expect(splitForRequest('reply', { text: 'hi there', intent: 'say yes' })).toEqual({ en: 4, bo: 0 });
    expect(splitForRequest('humanize', { text: 'hi', voice: 'custom', voiceSample: 'my voice' })).toEqual({ en: 3, bo: 0 });
  });

  it('a ranged check is charged the selection, or a tenth of the whole text', () => {
    const text = Array.from({ length: 100 }, (_, i) => `w${i}`).join(' ');
    expect(splitForRequest('grammar', { text, selection: { start: 0, end: 2 } })).toEqual({ en: 10, bo: 0 });
    expect(splitForRequest('grammar', { text, selection: { start: 0, end: 200 } }).en).toBeGreaterThan(10);
  });
});

describe('usesAllowance', () => {
  const tierLimitsFor = () => ({ dailyTokens: 5000, maxRequestTokens: 5000 });

  afterEach(() => {
    mockFlag = false;
  });

  it('only with the switch on, never for admins, owners or an admin-set word limit', () => {
    const user = resolveAccess({ userTier: 'free', tierLimitsFor });
    expect(usesAllowance(user)).toBe(false);
    mockFlag = true;
    expect(usesAllowance(user)).toBe(true);
    expect(usesAllowance(resolveAccess({ userTier: 'paid', role: 'tester', tierLimitsFor }))).toBe(true);
    expect(usesAllowance(resolveAccess({ userTier: 'free', role: 'admin', tierLimitsFor }))).toBe(false);
    const overridden = resolveAccess({
      userTier: 'free',
      tierLimitsFor,
      override: { userId: 'u', limits: { wordsPerPeriod: 999 }, reason: 'test', setBy: 'x', createdAt: '' },
    });
    expect(overridden.wordsOverridden).toBe(true);
    expect(usesAllowance(overridden)).toBe(false);
    // An override of characters only leaves the allowance on.
    const charsOnly = resolveAccess({
      userTier: 'free',
      tierLimitsFor,
      override: { userId: 'u', limits: { maxChars: 900 }, reason: 'test', setBy: 'x', createdAt: '' },
    });
    expect(usesAllowance(charsOnly)).toBe(true);
  });
});

describe('wordQuota middleware', () => {
  function run(body: Record<string, unknown>, task: WordTask = 'grammar', status = 200) {
    const next = jest.fn();
    const res = Object.assign(new EventEmitter(), { statusCode: status, locals: {} }) as unknown as Response;
    const req = { user: { uid: 'u1' }, body, id: 'r1' } as unknown as Request;
    return wordQuota(task)(req, res, next).then(() => ({ next, res }));
  }

  const access = (plan: 'free' | 'starter' | 'premium', extra: Record<string, unknown> = {}) => ({
    plan,
    words: DEFAULT_WORD_LIMITS[plan],
    source: 'tier',
    ...extra,
  });
  const counts = (l: Partial<LangCounts> = {}, legacy: Partial<UsageCounts> = {}): UsageCounts => ({
    today: 0,
    thisMonth: 0,
    extrasToday: 0,
    extrasThisMonth: 0,
    hours: {},
    lang: lang(l),
    ...legacy,
  });
  const refusedWith = (next: jest.Mock, counter: string) =>
    expect(next).toHaveBeenCalledWith(
      expect.objectContaining({
        code: 'WORD_LIMIT_REACHED',
        statusCode: 429,
        details: expect.objectContaining({ scope: 'allowance', counter }),
      }),
    );

  beforeEach(() => {
    mockFlag = true;
    mockGetAccess.mockReset();
    mockGetCounts.mockReset();
    mockAdd.mockReset().mockResolvedValue(undefined);
    mockRelease.mockReset().mockResolvedValue(undefined);
    mockGetAllowance.mockReset().mockResolvedValue(DEFAULT_ALLOWANCE);
  });

  afterAll(() => {
    mockFlag = false;
  });

  describe('switch off: same as before', () => {
    beforeEach(() => {
      mockFlag = false;
    });

    it('charges the old way, without a split, and never reads the allowance', async () => {
      mockGetAccess.mockResolvedValue(access('free'));
      mockGetCounts.mockResolvedValue(counts());
      const { next, res } = await run({ text: `one two ${BO_SYL}` });
      expect(next).toHaveBeenCalledWith();
      expect(mockAdd).toHaveBeenCalledWith('u1', 2 + 3, expect.any(Date), false);
      expect(mockAdd.mock.calls[0]).toHaveLength(4);
      expect(mockGetAllowance).not.toHaveBeenCalled();
      res.emit('finish');
    });

    it('keeps the Free extras allowance and the old word limit, ignoring language counters', async () => {
      mockGetAccess.mockResolvedValue(access('free'));
      mockGetCounts.mockResolvedValue(counts({ enToday: 99_999 }, { extrasToday: 200 }));
      const tone = await run({ text: 'hello' }, 'tone');
      expect(tone.next).toHaveBeenCalledWith(expect.objectContaining({ details: expect.objectContaining({ scope: 'extras' }) }));
      mockGetCounts.mockResolvedValue(counts({}, { today: 5000 }));
      const grammar = await run({ text: 'hello' });
      expect(grammar.next).toHaveBeenCalledWith(expect.objectContaining({ details: expect.not.objectContaining({ scope: expect.anything() }) }));
      expect(grammar.next.mock.calls[0][0].details).toMatchObject({ used: 5000, limit: 5000 });
    });

    it('fails open and charges after success without a split', async () => {
      mockGetAccess.mockResolvedValue(access('free'));
      mockGetCounts.mockRejectedValue(new Error('down'));
      const { res } = await run({ text: 'one two' });
      res.emit('finish');
      expect(mockAdd).toHaveBeenCalledWith('u1', 2, expect.any(Date), false);
      expect(mockAdd.mock.calls[0]).toHaveLength(4);
    });
  });

  describe('Free', () => {
    it('stops English at 5,000 words a day; Tibetan still runs', async () => {
      mockGetAccess.mockResolvedValue(access('free'));
      mockGetCounts.mockResolvedValue(counts({ enToday: 5000 }));
      refusedWith((await run({ text: 'hello' })).next, 'free-english-day');
      const bo = await run({ text: BO_SYL });
      expect(bo.next).toHaveBeenCalledWith();
    });

    it('stops Tibetan at 1,000 syllables a day; English still runs', async () => {
      mockGetAccess.mockResolvedValue(access('free'));
      mockGetCounts.mockResolvedValue(counts({ boToday: 1000 }));
      const bo = await run({ text: BO_SYL });
      refusedWith(bo.next, 'free-tibetan-day');
      expect(bo.next.mock.calls[0][0].details).toMatchObject({ used: 1000, limit: 1000, unit: 'syllables' });
      expect((await run({ text: 'hello' })).next).toHaveBeenCalledWith();
      // Mixed text with Tibetan in it is refused.
      refusedWith((await run({ text: `hello ${BO_SYL}` })).next, 'free-tibetan-day');
    });

    it('999 syllables used: the next check still runs (the last one may cross the limit)', async () => {
      mockGetAccess.mockResolvedValue(access('free'));
      mockGetCounts.mockResolvedValue(counts({ boToday: 999, enToday: 4999 }));
      expect((await run({ text: `hello ${BO_SYL}` })).next).toHaveBeenCalledWith();
    });

    it('with the Free Tibetan setting in counted words, 334 syllables use up 1,000', async () => {
      mockGetAllowance.mockResolvedValue(mergeAllowance({ free: { tibetanUnit: 'counted-words' } }));
      mockGetAccess.mockResolvedValue(access('free'));
      mockGetCounts.mockResolvedValue(counts({ boToday: 334 }));
      refusedWith((await run({ text: BO_SYL })).next, 'free-tibetan-day');
      mockGetCounts.mockResolvedValue(counts({ boToday: 333 }));
      expect((await run({ text: BO_SYL })).next).toHaveBeenCalledWith();
    });

    it('AI tools draw from the same allowance and have no separate extras cap', async () => {
      mockGetAccess.mockResolvedValue(access('free'));
      mockGetCounts.mockResolvedValue(counts({}, { extrasToday: 5000 }));
      for (const task of ['tone', 'translation', 'content', 'reply', 'assist'] as const) {
        expect((await run({ text: 'hello', prompt: 'hello', maxLength: 60 }, task)).next).toHaveBeenCalledWith();
      }
      mockGetCounts.mockResolvedValue(counts({ enToday: 5000 }));
      for (const task of ['tone', 'translation', 'reply', 'assist'] as const) {
        refusedWith((await run({ text: 'hello' }, task)).next, 'free-english-day');
      }
    });

    it('keeps the 500-character limit', async () => {
      mockGetAccess.mockResolvedValue(access('free'));
      const { next } = await run({ text: 'a'.repeat(501) });
      expect(next).toHaveBeenCalledWith(expect.objectContaining({ code: 'TEXT_TOO_LONG_FOR_PLAN' }));
    });
  });

  describe('Starter', () => {
    it('stops at 3,000,000 units a month: 100,000 Tibetan syllables at weight 10', async () => {
      mockGetAllowance.mockResolvedValue(W10);
      mockGetAccess.mockResolvedValue(access('starter'));
      mockGetCounts.mockResolvedValue(counts({ boMonth: 100_000 }));
      const { next } = await run({ text: 'hello' });
      refusedWith(next, 'starter-month');
      // Units are never shown: no used/limit numbers in the details.
      expect(next.mock.calls[0][0].details).not.toHaveProperty('limit');
      expect(next.mock.calls[0][0].message).not.toMatch(/unit/i);
    });

    it('at weight 4 (the default) the same 100,000 syllables leave room (1,200,000 units)', async () => {
      mockGetAccess.mockResolvedValue(access('starter'));
      mockGetCounts.mockResolvedValue(counts({ boMonth: 100_000 }));
      expect((await run({ text: 'hello' })).next).toHaveBeenCalledWith();
      mockGetCounts.mockResolvedValue(counts({ boMonth: 250_000 }));
      refusedWith((await run({ text: 'hello' })).next, 'starter-month');
    });

    it('stops at 200,000 units a day, even with month left', async () => {
      mockGetAccess.mockResolvedValue(access('starter'));
      mockGetCounts.mockResolvedValue(counts({ enToday: 200_000, enMonth: 200_000 }));
      refusedWith((await run({ text: 'hello' })).next, 'starter-day');
      mockGetCounts.mockResolvedValue(counts({ enToday: 199_999, enMonth: 2_000_000 }));
      expect((await run({ text: 'hello' })).next).toHaveBeenCalledWith();
    });

    it('ignores the old 200,000-word monthly limit', async () => {
      mockGetAccess.mockResolvedValue(access('starter'));
      mockGetCounts.mockResolvedValue(counts({ enMonth: 250_000, enToday: 10 }, { thisMonth: 250_000 }));
      expect((await run({ text: 'hello' })).next).toHaveBeenCalledWith();
    });
  });

  describe('Premium', () => {
    it('English stops at 500,000 words a day; Tibetan still runs', async () => {
      mockGetAccess.mockResolvedValue(access('premium'));
      mockGetCounts.mockResolvedValue(counts({ enToday: 500_000 }));
      refusedWith((await run({ text: 'hello' })).next, 'premium-english-day');
      expect((await run({ text: BO_SYL })).next).toHaveBeenCalledWith();
    });

    it('Tibetan stops at 2,000,000 counted words a month (666,667 syllables)', async () => {
      mockGetAccess.mockResolvedValue(access('premium'));
      mockGetCounts.mockResolvedValue(counts({ boMonth: 666_667 }));
      refusedWith((await run({ text: BO_SYL })).next, 'premium-tibetan-month');
      mockGetCounts.mockResolvedValue(counts({ boMonth: 666_666 }));
      expect((await run({ text: BO_SYL })).next).toHaveBeenCalledWith();
      expect((await run({ text: 'hello' })).next).toHaveBeenCalledWith();
    });

    it('the 5-hour fair use stays', async () => {
      mockGetAccess.mockResolvedValue(access('premium'));
      const hour = new Date().toISOString().slice(0, 13);
      mockGetCounts.mockResolvedValue(counts({}, { hours: { [hour]: 25_000 } }));
      const { next } = await run({ text: 'hello' }, 'tone');
      expect(next).toHaveBeenCalledWith(expect.objectContaining({ details: expect.objectContaining({ scope: 'fair-use' }) }));
    });
  });

  it('charges the split with the words, and refunds both on failure', async () => {
    mockGetAccess.mockResolvedValue(access('free'));
    mockGetCounts.mockResolvedValue(counts());
    const { res } = await run({ text: `one two ${BO_SYL}` }, 'grammar', 500);
    expect(mockAdd).toHaveBeenCalledWith('u1', 2 + 3, expect.any(Date), false, { en: 2, bo: 1 });
    res.emit('finish');
    expect(mockRelease).toHaveBeenCalledWith(expect.objectContaining({ words: 5, split: { en: 2, bo: 1 } }));
  });

  it('charges the split after success when the check failed open', async () => {
    mockGetAccess.mockResolvedValue(access('free'));
    mockGetCounts.mockRejectedValue(new Error('down'));
    const { res } = await run({ text: `one ${BO_SYL}` });
    res.emit('finish');
    expect(mockAdd).toHaveBeenCalledWith('u1', 1 + 3, expect.any(Date), false, { en: 1, bo: 1 });
  });

  it('admins and owners stay unlimited; an admin-set word limit keeps the old rule', async () => {
    mockGetAccess.mockResolvedValue({ plan: 'premium', words: { period: 'month', words: null, maxChars: null }, source: 'role' });
    mockGetCounts.mockResolvedValue(counts({ enToday: 9e9, boMonth: 9e9 }));
    expect((await run({ text: 'hello' })).next).toHaveBeenCalledWith();
    expect(mockGetAllowance).not.toHaveBeenCalled();

    mockGetAccess.mockResolvedValue({ plan: 'free', words: { ...DEFAULT_WORD_LIMITS.free, words: 50_000 }, source: 'tier', wordsOverridden: true });
    mockGetCounts.mockResolvedValue(counts({ enToday: 9000 }, { today: 9000 }));
    expect((await run({ text: 'hello' })).next).toHaveBeenCalledWith();
  });

  it('a text with no countable words is refused once any counter is used up', async () => {
    mockGetAccess.mockResolvedValue(access('starter'));
    mockGetCounts.mockResolvedValue(counts({ enMonth: 3_000_000 }));
    refusedWith((await run({ text: '!!! 🙂' })).next, 'starter-month');
    mockGetCounts.mockResolvedValue(counts());
    expect((await run({ text: '!!! 🙂' })).next).toHaveBeenCalledWith();
  });

  it('when the allowance setting cannot be read: fails open, words still counted per language', async () => {
    mockGetAccess.mockResolvedValue(access('free'));
    mockGetAllowance.mockRejectedValue(new Error('firestore down'));
    const { next, res } = await run({ text: `one ${BO_SYL}` });
    expect(next).toHaveBeenCalledWith();
    res.emit('finish');
    expect(mockAdd).toHaveBeenCalledWith('u1', 4, expect.any(Date), false, { en: 1, bo: 1 });
  });

  it('when the plan cannot be read with the switch on: fails open, words still counted per language', async () => {
    mockGetAccess.mockRejectedValue(new Error('firestore down'));
    const { res } = await run({ text: 'one two' });
    res.emit('finish');
    expect(mockAdd).toHaveBeenCalledWith('u1', 2, expect.any(Date), false, { en: 2, bo: 0 });
  });

  it('counts with no language counters stored yet start from zero', async () => {
    mockGetAccess.mockResolvedValue(access('free'));
    mockGetCounts.mockResolvedValue({ today: 0, thisMonth: 0, extrasToday: 0, extrasThisMonth: 0, hours: {} });
    expect((await run({ text: 'hello' })).next).toHaveBeenCalledWith();
  });
});
