// Timeout plan Step 1: apps repeat a slow or dropped AI action once on their own, with the same
// Idempotency-Key. The repeat must not be charged a second time (before this, every retry was).

const mockGetAccess = jest.fn();
const mockGetCounts = jest.fn();
const mockAdd = jest.fn();
const mockRelease = jest.fn();
const mockReserveError = { value: null as Error | null };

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
        if (mockReserveError.value) throw mockReserveError.value;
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
import { randomUUID } from 'crypto';
import type { Request, Response } from 'express';
import { DEFAULT_WORD_LIMITS } from '../../src/domain/plans';
import { wordQuota, bodyFingerprint } from '../../src/middleware/word-quota.middleware';
import { AppError } from '../../src/middleware/error.middleware';
import { chargeRecord, idempotencyKeyOf, MAX_ENTRIES, TTL_MS } from '../../src/utils/idempotency';

type FakeRes = Response & { writableFinished: boolean };
// A client Idempotency-Key (random UUID, as the apps send): built here so it does not look like a credential.
const KEY = randomUUID();

async function run(body: Record<string, unknown>, key: string | null = KEY, uid = 'u1') {
  const next = jest.fn();
  const res = Object.assign(new EventEmitter(), { statusCode: 200, writableFinished: false, locals: {} }) as unknown as FakeRes;
  const req = { user: { uid }, body, id: 'r1', headers: key ? { 'idempotency-key': key } : {} } as unknown as Request;
  await wordQuota('tone')(req, res, next);
  return { next, res, req };
}

function finish(res: FakeRes, status = 200) {
  res.statusCode = status;
  res.emit('finish');
  res.writableFinished = true;
  res.emit('close');
}

const flush = () => new Promise((r) => setImmediate(r));

beforeEach(() => {
  chargeRecord.clear();
  mockReserveError.value = null;
  mockGetAccess.mockReset().mockResolvedValue({ plan: 'premium', words: DEFAULT_WORD_LIMITS.premium });
  mockGetCounts.mockReset().mockResolvedValue({ today: 0, thisMonth: 0, extrasToday: 0, extrasThisMonth: 0 });
  mockAdd.mockReset().mockResolvedValue(undefined);
  mockRelease.mockReset().mockResolvedValue(undefined);
});

describe('idempotencyKeyOf', () => {
  it('accepts a UUID and short safe tokens, refuses anything else', () => {
    expect(idempotencyKeyOf(KEY)).toBe(KEY);
    expect(idempotencyKeyOf('abc_DEF-12')).toBe('abc_DEF-12');
    expect(idempotencyKeyOf('short')).toBeNull();
    expect(idempotencyKeyOf('x'.repeat(65))).toBeNull();
    expect(idempotencyKeyOf('has space 123')).toBeNull();
    expect(idempotencyKeyOf(['a', 'b'])).toBeNull();
    expect(idempotencyKeyOf(undefined)).toBeNull();
  });
});

describe('chargeRecord', () => {
  it('forgets a key after the TTL and when refunded', () => {
    chargeRecord.charged('u', 'k', 1000);
    expect(chargeRecord.seen('u', 'k', 1000 + TTL_MS - 1)).toBe(true);
    expect(chargeRecord.seen('u', 'k', 1000 + TTL_MS)).toBe(false);
    expect(chargeRecord.seen('other', 'k', 1000)).toBe(false);
    chargeRecord.refunded('u', 'k');
    expect(chargeRecord.seen('u', 'k', 1000)).toBe(false);
  });

  it('stays bounded: the oldest entries go first', () => {
    for (let i = 0; i < MAX_ENTRIES + 50; i++) chargeRecord.charged('u', `k${i}`, 1000);
    expect(chargeRecord.size()).toBe(MAX_ENTRIES);
    expect(chargeRecord.seen('u', 'k0', 1000)).toBe(false);
    expect(chargeRecord.seen('u', `k${MAX_ENTRIES + 49}`, 1000)).toBe(true);
  });
});

describe('wordQuota: a silent retry is charged once', () => {
  it('the same key and body is not charged again', async () => {
    const body = { text: 'one two three', tone: 'simple' };
    const first = await run(body);
    finish(first.res);
    const second = await run(body);
    finish(second.res);
    await flush();

    expect(mockAdd).toHaveBeenCalledTimes(1);
    expect(second.next).toHaveBeenCalledWith();
    expect(second.req.chargedWords).toBe(0);
  });

  it('a retry sent while the first is still running is not charged either', async () => {
    const body = { text: 'one two three' };
    const first = await run(body);
    const second = await run(body);
    finish(second.res);
    finish(first.res);
    await flush();
    expect(mockAdd).toHaveBeenCalledTimes(1);
  });

  it('one charge covers one repeat only', async () => {
    const body = { text: 'one two three' };
    for (let i = 0; i < 3; i++) finish((await run(body)).res);
    await flush();
    expect(mockAdd).toHaveBeenCalledTimes(2);
  });

  it('the same key with a different body is charged (the key cannot be reused for new work)', async () => {
    finish((await run({ text: 'one two three' })).res);
    finish((await run({ text: 'one two three', tone: 'formal' })).res);
    await flush();
    expect(mockAdd).toHaveBeenCalledTimes(2);
  });

  it('another user with the same key is charged', async () => {
    const body = { text: 'one two three' };
    finish((await run(body, KEY, 'u1')).res);
    finish((await run(body, KEY, 'u2')).res);
    await flush();
    expect(mockAdd).toHaveBeenCalledTimes(2);
  });

  it('when the first failed and was refunded, the retry is charged', async () => {
    const body = { text: 'one two three' };
    finish((await run(body)).res, 504);
    finish((await run(body)).res);
    await flush();
    expect(mockRelease).toHaveBeenCalledTimes(1);
    expect(mockAdd).toHaveBeenCalledTimes(2);
  });

  it('without a key, every request is charged as before', async () => {
    const body = { text: 'one two three' };
    finish((await run(body, null)).res);
    finish((await run(body, null)).res);
    await flush();
    expect(mockAdd).toHaveBeenCalledTimes(2);
  });

  it('the body fingerprint changes with the task and with any field', () => {
    expect(bodyFingerprint('tone', { text: 'a' })).toBe(bodyFingerprint('tone', { text: 'a' }));
    expect(bodyFingerprint('tone', { text: 'a' })).not.toBe(bodyFingerprint('grammar', { text: 'a' }));
    expect(bodyFingerprint('tone', { text: 'a' })).not.toBe(bodyFingerprint('tone', { text: 'a', fresh: true }));
  });
});

describe('wordQuota: the check-and-charge transaction has a time limit', () => {
  it('on a timeout the request goes on and is not charged a second time afterwards', async () => {
    mockReserveError.value = new AppError('DATABASE_TIMEOUT', 'word usage reserve operation timed out after 4000ms', 504);
    const { next, res } = await run({ text: 'one two three' }, null);
    expect(next).toHaveBeenCalledWith();
    finish(res);
    await flush();
    // The timed-out transaction may still commit its charge; adding one more would charge twice.
    expect(mockAdd).not.toHaveBeenCalled();
  });

  it('any other failure still fails open and charges after a good answer, as before', async () => {
    mockReserveError.value = new Error('unavailable');
    const { res } = await run({ text: 'one two three' }, null);
    finish(res);
    await flush();
    expect(mockAdd).toHaveBeenCalledTimes(1);
  });
});
