/**
 * Fair use on unlimited plans (owner's request 2026-11-26): rolling AI-word windows, then rule-based
 * grammar only and the other AI tools paused until the window rolls on. Pure window math, plan
 * defaults and merging, the admin schema, and the word-quota middleware. No network, no Firestore.
 */

const mockGetAccess = jest.fn();
const mockGetCounts = jest.fn();
const mockAdd = jest.fn();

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
      reserve: async (uid: string, words: number, extra: boolean, refuse: (c: unknown) => unknown) => {
        const counts = await mockGetCounts(uid);
        const refused = refuse(counts);
        if (refused !== null) return { refused };
        await mockAdd(uid, words, new Date(), extra);
        return { reservation: { uid, words, extra, day: 'd', month: 'm', hour: 'h' }, counts };
      },
      release: jest.fn().mockResolvedValue(undefined),
    },
  };
});
jest.mock('../../src/config/firebase', () => ({ firestoreDb: {}, firebaseAuth: {}, firebaseMessaging: {} }));

import { EventEmitter } from 'events';
import type { Request, Response } from 'express';
import {
  fairUseStatus,
  hourKey,
  staleHourKeys,
  untilText,
  windowResetAt,
  wordsInWindow,
  type FairUseLimits,
} from '../../src/domain/fair-use';
import { DEFAULT_WORD_LIMITS, mergeWordLimits } from '../../src/domain/plans';
import { buildWordStatus } from '../../src/repositories/word-usage.repository';
import { configUpdateSchema } from '../../src/modules/admin/admin.schema';
import {
  acceptsRulesAnswer,
  fairUseRulesOnly,
  wordQuota,
  type WordTask,
} from '../../src/middleware/word-quota.middleware';

const NOW = new Date('2026-11-26T13:20:00.000Z');
const LIMITS: FairUseLimits = { windowHours: 5, aiWordsPerWindow: 25_000, aiWordsPer24h: 300_000, mode: 'rules-only' };

describe('rolling window math', () => {
  it('keys words by UTC hour', () => {
    expect(hourKey(NOW)).toBe('2026-11-26T13');
  });

  it('counts the current hour and the hours before it, inside the window only', () => {
    const hours = {
      '2026-11-26T13': 100, // now
      '2026-11-26T09': 200, // 4 hours back: still inside a 5-hour window
      '2026-11-26T08': 400, // 5 hours back: outside
      '2026-11-26T14': 800, // future (clock skew): ignored
    };
    expect(wordsInWindow(hours, NOW, 5)).toBe(300);
    expect(wordsInWindow(hours, NOW, 24)).toBe(700);
  });

  it('is back when enough old hours roll off', () => {
    const hours = { '2026-11-26T09': 20_000, '2026-11-26T12': 6_000 }; // 26,000 >= 25,000
    // The 09:00 bucket leaves a 5-hour window at 14:00, leaving 6,000.
    expect(windowResetAt(hours, NOW, 5, 25_000)?.toISOString()).toBe('2026-11-26T14:00:00.000Z');
    expect(windowResetAt(hours, NOW, 5, 30_000)).toBeNull();
  });

  it('waits for later buckets when the oldest one is not enough', () => {
    const hours = { '2026-11-26T09': 1_000, '2026-11-26T11': 30_000 };
    expect(windowResetAt(hours, NOW, 5, 25_000)?.toISOString()).toBe('2026-11-26T16:00:00.000Z');
  });

  it('the 24-hour cap holds AI back when it ends later than the window', () => {
    const hours: Record<string, number> = {};
    // 13,000 words in each of the last 24 hours: 312,000, over the 24-hour cap (the window cap is lifted).
    for (let h = 0; h < 24; h++) hours[hourKey(new Date(NOW.getTime() - h * 3_600_000))] = 13_000;
    const s = fairUseStatus({ ...LIMITS, aiWordsPerWindow: 1_000_000 }, hours, NOW);
    expect(s).toMatchObject({ limited: true, cap: '24h', windowHours: 5 });
    const w = fairUseStatus(LIMITS, { [hourKey(NOW)]: 25_000 }, NOW);
    expect(w).toMatchObject({ limited: true, cap: 'window', resetAt: '2026-11-26T18:00:00.000Z' });
    expect(fairUseStatus(LIMITS, { [hourKey(NOW)]: 24_999 }, NOW)).toMatchObject({ limited: false, resetAt: null, cap: null });
  });

  it('keeps the window between 1 and 24 hours whatever is stored', () => {
    expect(fairUseStatus({ ...LIMITS, windowHours: 99 }, {}, NOW).windowHours).toBe(24);
    expect(fairUseStatus({ ...LIMITS, windowHours: 0 }, {}, NOW).windowHours).toBe(1);
  });

  it('aiWordsPer24h null means no 24-hour cap', () => {
    const hours: Record<string, number> = {};
    for (let h = 0; h < 24; h++) hours[hourKey(new Date(NOW.getTime() - h * 3_600_000))] = 13_000;
    expect(fairUseStatus({ ...LIMITS, aiWordsPerWindow: 1_000_000, aiWordsPer24h: null }, hours, NOW).limited).toBe(false);
  });

  it('marks hour keys older than 24 hours, and broken keys, for deletion', () => {
    const hours = { '2026-11-26T13': 1, '2026-11-25T14': 1, '2026-11-25T13': 1, junk: 1 };
    expect(staleHourKeys(hours, NOW).sort()).toEqual(['2026-11-25T13', 'junk']);
  });

  it('says how long until AI is back, rounded up to the minute', () => {
    expect(untilText('2026-11-26T15:30:00.000Z', NOW)).toBe('2 h 10 min');
    expect(untilText('2026-11-26T14:20:00.000Z', NOW)).toBe('1 h');
    expect(untilText('2026-11-26T13:20:30.000Z', NOW)).toBe('1 min');
  });
});

describe('plan defaults and settings', () => {
  it('Premium defaults: 25,000 AI words per 5 hours, 300,000 per 24 hours, then rules only', () => {
    expect(DEFAULT_WORD_LIMITS.premium.fairUse).toEqual(LIMITS);
    expect(DEFAULT_WORD_LIMITS.free.fairUse).toBeUndefined();
    expect(DEFAULT_WORD_LIMITS.starter.fairUse).toBeUndefined();
  });

  it('merges a stored fairUse field by field, so the admin panel can change one number', () => {
    const m = mergeWordLimits({ premium: { fairUse: { windowHours: 12 } } });
    expect(m.premium.fairUse).toEqual({ ...LIMITS, windowHours: 12 });
  });

  it('ignores an incomplete fairUse on a plan without defaults, and the old daily field', () => {
    expect(mergeWordLimits({ free: { fairUse: { windowHours: 3 } } }).free.fairUse).toBeUndefined();
    expect(mergeWordLimits({ premium: { fairUseWordsPerDay: 100_000 } }).premium.fairUse).toEqual(LIMITS);
  });

  it('the admin config accepts fair-use settings and rejects bad ones', () => {
    const ok = (premium: unknown) => configUpdateSchema.safeParse({ wordLimits: { premium } }).success;
    expect(ok({ fairUse: { windowHours: 12 } })).toBe(true);
    expect(ok({ fairUse: { windowHours: 5, aiWordsPerWindow: 25_000, aiWordsPer24h: 300_000, mode: 'block' } })).toBe(true);
    expect(ok({ fairUseWordsPerDay: 100_000 })).toBe(true); // older saves still validate
    expect(ok({ fairUse: { aiWordsPer24h: null } })).toBe(true); // switches the 24-hour cap off
    expect(ok({ fairUse: { windowHours: 25 } })).toBe(false);
    expect(ok({ fairUse: { windowHours: 0 } })).toBe(false);
    expect(ok({ fairUse: { aiWordsPerWindow: -1 } })).toBe(false);
    expect(ok({ fairUse: { mode: 'slow' } })).toBe(false);
    expect(ok({ fairUse: { extra: 1 } })).toBe(false);
  });

  it('the usage status says whether AI is paused and until when, without the caps', () => {
    const counts = { today: 0, thisMonth: 0, extrasToday: 0, extrasThisMonth: 0, hours: { [hourKey(NOW)]: 25_000 } };
    const s = buildWordStatus('premium', DEFAULT_WORD_LIMITS.premium, counts, NOW);
    expect(s.fairUse).toEqual({ limited: true, windowHours: 5, resetAt: '2026-11-26T18:00:00.000Z' });
    expect(JSON.stringify(s.fairUse)).not.toContain('25000');
    expect(buildWordStatus('free', DEFAULT_WORD_LIMITS.free, counts, NOW).fairUse).toBeUndefined();
  });
});

describe('acceptsRulesAnswer', () => {
  it('only a whole-text grammar check from a client that reads a rules answer', () => {
    expect(acceptsRulesAnswer({ text: 'x', allowRulesFallback: true })).toBe(true);
    expect(acceptsRulesAnswer({ text: 'x', allowRulesFallback: true, mode: 'grammar' })).toBe(true);
    expect(acceptsRulesAnswer({ text: 'x' })).toBe(false);
    expect(acceptsRulesAnswer({ text: 'x', allowRulesFallback: 'true' })).toBe(false);
    expect(acceptsRulesAnswer({ text: 'x', allowRulesFallback: true, mode: 'clarity' })).toBe(false);
    expect(acceptsRulesAnswer({ text: 'x', allowRulesFallback: true, selection: { start: 0, end: 1 } })).toBe(false);
  });
});

describe('wordQuota past fair use', () => {
  function run(body: Record<string, unknown>, task: WordTask = 'grammar', rulesAnswer = false) {
    const next = jest.fn();
    const res = Object.assign(new EventEmitter(), { statusCode: 200, locals: {} }) as unknown as Response;
    const req = { user: { uid: 'u1' }, body, id: 'r1' } as unknown as Request;
    return wordQuota(task, { rulesAnswer })(req, res, next).then(() => ({ next, res, req }));
  }
  const premium = (fairUse: Partial<FairUseLimits> = {}) => ({
    plan: 'premium',
    words: { ...DEFAULT_WORD_LIMITS.premium, fairUse: { ...LIMITS, ...fairUse } },
  });
  const usage = (aiWordsThisHour: number) => ({
    today: aiWordsThisHour,
    thisMonth: aiWordsThisHour,
    extrasToday: 0,
    extrasThisMonth: 0,
    hours: { [hourKey(new Date())]: aiWordsThisHour },
  });

  beforeEach(() => {
    mockGetAccess.mockReset().mockResolvedValue(premium());
    mockGetCounts.mockReset();
    mockAdd.mockReset().mockResolvedValue(undefined);
  });

  it('under the cap: runs on the AI and is charged', async () => {
    mockGetCounts.mockResolvedValue(usage(24_999));
    const { next, res } = await run({ text: 'one two', allowRulesFallback: true }, 'grammar', true);
    expect(next).toHaveBeenCalledWith();
    expect(mockAdd).toHaveBeenCalledWith('u1', 2, expect.any(Date), false);
    expect(fairUseRulesOnly(res)).toBeUndefined();
  });

  it('over the cap: a grammar check that accepts rules goes on, uncharged, marked rules-only', async () => {
    mockGetCounts.mockResolvedValue(usage(25_000));
    const { next, res, req } = await run({ text: 'one two', allowRulesFallback: true }, 'grammar', true);
    expect(next).toHaveBeenCalledWith();
    expect(mockAdd).not.toHaveBeenCalled();
    expect(req.chargedWords).toBe(0);
    expect(fairUseRulesOnly(res)).toMatchObject({ limited: true, windowHours: 5, cap: 'window' });
  });

  it.each<[string, Record<string, unknown>, WordTask, boolean]>([
    ['a client that cannot show a rules answer', { text: 'x' }, 'grammar', true],
    ['a route without a rules answer (/check)', { text: 'x', allowRulesFallback: true }, 'grammar', false],
    ['a ranged check', { text: 'xy', allowRulesFallback: true, selection: { start: 0, end: 1 } }, 'grammar', true],
    ['Rewrite', { text: 'x' }, 'tone', false],
    ['Translate', { text: 'x' }, 'translation', false],
    ['Write', { prompt: 'x', maxLength: 100 }, 'content', false],
    ['Humanize', { text: 'x' }, 'humanize', false],
  ])('over the cap: %s gets a fair-use 429 with the reset time and no word counts', async (_n, body, task, rulesAnswer) => {
    mockGetCounts.mockResolvedValue(usage(25_000));
    const { next } = await run(body, task, rulesAnswer);
    const err = next.mock.calls[0][0];
    expect(err).toMatchObject({ code: 'WORD_LIMIT_REACHED', statusCode: 429 });
    expect(err.details).toEqual({ plan: 'premium', scope: 'fair-use', resetAt: expect.any(String), windowHours: 5, cap: 'window' });
    expect(err.message).toMatch(/5-hour fair-use limit for AI\. AI is back in about \d/);
    expect(mockAdd).not.toHaveBeenCalled();
  });

  it('the pause message for the other tools says grammar still works', async () => {
    mockGetCounts.mockResolvedValue(usage(25_000));
    const { next } = await run({ text: 'x' }, 'tone');
    expect(next.mock.calls[0][0].message).toContain('Rewrite, Translate, Write and Humanize are paused');
  });

  it("mode 'block' refuses grammar too", async () => {
    mockGetAccess.mockResolvedValue(premium({ mode: 'block' }));
    mockGetCounts.mockResolvedValue(usage(25_000));
    const { next } = await run({ text: 'x', allowRulesFallback: true }, 'grammar', true);
    expect(next.mock.calls[0][0]).toMatchObject({ statusCode: 429, details: expect.objectContaining({ scope: 'fair-use' }) });
  });

  it('plans with a word limit are not affected by fair use', async () => {
    mockGetAccess.mockResolvedValue({ plan: 'starter', words: { ...DEFAULT_WORD_LIMITS.starter, fairUse: LIMITS } });
    mockGetCounts.mockResolvedValue(usage(25_000));
    const { next } = await run({ text: 'x' }, 'tone');
    expect(next).toHaveBeenCalledWith();
  });
});
