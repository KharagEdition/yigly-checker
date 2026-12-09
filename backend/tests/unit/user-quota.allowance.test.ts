/**
 * GET /v1/user/quota: the new plans' `allowance` field (NEW_PLANS_ENABLED), added beside the existing
 * fields. The real router with Firestore in memory; access and the switch are mocked. No network.
 */
jest.mock('../../src/config/firebase', () => require('../helpers/memory-firestore').firebaseModule());
jest.mock('../../src/repositories/blocklist.repository', () => ({
  blocklistRepository: { isBlocked: async () => false, blockUser: jest.fn() },
}));
const mockGetAccess = jest.fn();
jest.mock('../../src/services/access.service', () => ({
  accessService: { invalidate: jest.fn(), getAccess: (...a: unknown[]) => mockGetAccess(...a) },
}));
jest.mock('../../src/analytics/analytics.service', () => ({
  analytics: { eraseUser: jest.fn(), enabled: () => false, track: () => undefined },
}));
let mockFlag = false;
jest.mock('../../src/config/new-plans', () => ({ newPlansEnabled: () => mockFlag }));
const mockGetAllowance = jest.fn();
jest.mock('../../src/repositories/config.repository', () => ({
  configRepository: { getAllowance: (...a: unknown[]) => mockGetAllowance(...a) },
}));

import express from 'express';
import request from 'supertest';
import userRouter from '../../src/modules/user/user.router';
import { errorMiddleware } from '../../src/middleware/error.middleware';
import { createTokenPair } from '../../src/utils/jwt';
import { memoryFirestore } from '../helpers/memory-firestore';
import { DEFAULT_WORD_LIMITS } from '../../src/domain/plans';
import { DEFAULT_ALLOWANCE, mergeAllowance, allowanceSummary, EMPTY_LANG_COUNTS } from '../../src/domain/allowance';
import { periodKey } from '../../src/domain/plans';

function app() {
  const a = express();
  a.use(express.json());
  a.use('/v1/user', userRouter);
  a.use(errorMiddleware);
  return a;
}
let n = 0;
const quota = async (seed?: Record<string, unknown>) => {
  const uid = `q-${++n}`;
  if (seed) memoryFirestore.put(`user_word_usage/${uid}`, seed);
  const token = createTokenPair({ uid, email: 'a@b.c', name: 'A', picture: '' }).accessToken;
  const res = await request(app()).get('/v1/user/quota').set('Authorization', `Bearer ${token}`);
  expect(res.status).toBe(200);
  return res.body.data.quota;
};
const access = (plan: 'free' | 'starter' | 'premium', extra: Record<string, unknown> = {}) => ({
  plan,
  tier: plan === 'premium' ? 'paid' : 'free',
  words: DEFAULT_WORD_LIMITS[plan],
  limits: { dailyTokens: 5000, maxRequestTokens: 5000 },
  unlimited: false,
  source: 'tier',
  ...extra,
});
const day = periodKey('day');
const month = periodKey('month');

beforeEach(() => {
  memoryFirestore.clear();
  mockFlag = true;
  mockGetAllowance.mockReset().mockResolvedValue(DEFAULT_ALLOWANCE);
});

it('switch off: no allowance field, the rest unchanged, the setting not read', async () => {
  mockFlag = false;
  mockGetAccess.mockResolvedValue(access('free'));
  const seed = { days: { [day]: 300 }, extrasDays: { [day]: 200 }, enDays: { [day]: 300 } };
  const off = await quota(seed);
  expect(off).not.toHaveProperty('allowance');
  expect(off.words).toMatchObject({ used: 300, limit: 5000, remaining: 4700, extras: { isExceeded: true } });
  expect(mockGetAllowance).not.toHaveBeenCalled();
  // The same user with the switch on: the same old fields, minus the extras allowance, plus the new one.
  mockFlag = true;
  const on = await quota(seed);
  const { allowance, ...rest } = on;
  const { extras: _extras, ...offWords } = off.words;
  expect(rest).toEqual({ ...off, words: offWords });
  expect(allowance).toBeDefined();
});

it('switch on: isExceeded follows the allowance, true only when every counter is used up', async () => {
  mockGetAccess.mockResolvedValue(access('free'));
  // Old count past 5,000 (Tibetan × 3) but Tibetan left: not exceeded any more.
  const some = await quota({ days: { [day]: 6000 }, enDays: { [day]: 5000 }, boDays: { [day]: 300 } });
  expect(some.isExceeded).toBe(false);
  expect(some.words.isExceeded).toBe(false);
  const all = await quota({ days: { [day]: 8000 }, enDays: { [day]: 5000 }, boDays: { [day]: 1000 } });
  expect(all.isExceeded).toBe(true);
});

it('switch on but the setting cannot be read: the old fields, no allowance', async () => {
  mockGetAccess.mockResolvedValue(access('free'));
  mockGetAllowance.mockRejectedValue(new Error('firestore down'));
  const q = await quota({ days: { [day]: 300 } });
  expect(q).not.toHaveProperty('allowance');
  expect(q.words.used).toBe(300);
});

it('Free: English words and Tibetan syllables, each with used, left, reset and pages', async () => {
  mockGetAccess.mockResolvedValue(access('free'));
  const q = await quota({ enDays: { [day]: 1200 }, boDays: { [day]: 400 } });
  expect(q.allowance).toMatchObject({
    plan: 'free',
    shared: false,
    usedPercent: 40,
    left: { englishWords: 3800, tibetanSyllables: 600, a4Pages: { english: 7, tibetan: 2 } },
  });
  const [en, bo] = q.allowance.counters;
  expect(en).toMatchObject({ id: 'free-english-day', used: 1200, left: 3800, approxLeft: { englishWords: 3800, a4Pages: { english: 7 } } });
  expect(en.resetAt).toMatch(/T00:00:00.000Z$/);
  expect(bo).toMatchObject({ id: 'free-tibetan-day', unit: 'syllables', used: 400, left: 600, approxLeft: { tibetanSyllables: 600 } });
  expect(bo.approxLeft).not.toHaveProperty('englishWords');
});

it('Starter: one shared allowance, ≈ English words or Tibetan syllables left, by weight', async () => {
  mockGetAccess.mockResolvedValue(access('starter'));
  const seed = { enDays: { [day]: 1000 }, enMonths: { [month]: 1_000_000 } };
  const q = await quota(seed);
  expect(q.allowance).toMatchObject({ shared: true, usedPercent: 33 });
  // Month left 2,000,000 units, day left 199,000: the day is the tighter.
  // Weight 4 (default): 12 units a syllable.
  expect(q.allowance.left).toEqual({ englishWords: 199_000, tibetanSyllables: Math.floor(199_000 / 12), a4Pages: { english: 398, tibetan: 55 } });
  mockGetAllowance.mockResolvedValue(mergeAllowance({ tibetanWeight: 10 }));
  expect((await quota(seed)).allowance.left.tibetanSyllables).toBe(Math.floor(199_000 / 30));
});

it('Premium: English a day and Tibetan a month, own meters', async () => {
  mockGetAccess.mockResolvedValue(access('premium'));
  const q = await quota({ enDays: { [day]: 100_000 }, boMonths: { [month]: 66_667 } });
  expect(q.allowance.shared).toBe(false);
  expect(q.allowance.left.englishWords).toBe(400_000);
  expect(q.allowance.left.tibetanSyllables).toBe(Math.floor((2_000_000 - 200_001) / 3));
  expect(q.allowance.counters[1]).toMatchObject({ id: 'premium-tibetan-month', unit: 'counted-words', used: 200_001 });
});

it('admins get no allowance field; nor does a user with an admin-set word limit', async () => {
  mockGetAccess.mockResolvedValue(access('premium', { source: 'role', unlimited: true, words: { period: 'month', words: null, maxChars: null } }));
  expect(await quota()).not.toHaveProperty('allowance');
  mockGetAccess.mockResolvedValue(access('free', { wordsOverridden: true }));
  expect(await quota()).not.toHaveProperty('allowance');
});

it('summary math: used up shows 0 left and 100%', () => {
  const s = allowanceSummary('free', DEFAULT_ALLOWANCE, { ...EMPTY_LANG_COUNTS, enToday: 6000 });
  expect(s.usedPercent).toBe(100);
  expect(s.left.englishWords).toBe(0);
  expect(s.left.tibetanSyllables).toBe(1000);
});
