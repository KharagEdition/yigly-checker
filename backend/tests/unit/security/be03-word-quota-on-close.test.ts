// Security audit 2026-11-04, BE-3: word usage used to be charged only on 'finish', so a client that
// dropped the connection got the model call for free. Regression test for the fix: charge once, on
// 'finish' or on 'close', whichever comes first. Since BE-6 the words are charged up front (reserve)
// and refunded only when the response fails, so a disconnect keeps the charge.

const mockGetAccess = jest.fn();
const mockGetCounts = jest.fn();
const mockAdd = jest.fn();
const mockRelease = jest.fn();

jest.mock('../../../src/services/access.service', () => ({
  accessService: { getAccess: (...a: unknown[]) => mockGetAccess(...a) },
}));
jest.mock('../../../src/repositories/word-usage.repository', () => {
  const actual = jest.requireActual('../../../src/repositories/word-usage.repository');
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
        return { reservation: { uid, words, extra, day: 'd', month: 'm' }, counts };
      },
      release: (...a: unknown[]) => mockRelease(...a),
    },
  };
});
jest.mock('../../../src/config/firebase', () => ({ firestoreDb: {}, firebaseAuth: {}, firebaseMessaging: {} }));

import { EventEmitter } from 'events';
import type { Request, Response } from 'express';
import { DEFAULT_WORD_LIMITS } from '../../../src/domain/plans';
import { wordQuota } from '../../../src/middleware/word-quota.middleware';

type FakeRes = Response & { writableFinished: boolean };

async function run(body: Record<string, unknown>) {
  const next = jest.fn();
  const res = Object.assign(new EventEmitter(), { statusCode: 200, writableFinished: false }) as unknown as FakeRes;
  const req = { user: { uid: 'u1' }, body, id: 'r1' } as unknown as Request;
  await wordQuota('grammar')(req, res, next);
  return { next, res };
}

const flush = () => new Promise((r) => setImmediate(r));

beforeEach(() => {
  mockGetAccess.mockReset().mockResolvedValue({ plan: 'free', words: DEFAULT_WORD_LIMITS.free });
  mockGetCounts.mockReset().mockResolvedValue({ today: 0, thisMonth: 0, extrasToday: 0, extrasThisMonth: 0 });
  mockAdd.mockReset().mockResolvedValue(undefined);
  mockRelease.mockReset().mockResolvedValue(undefined);
});

describe('BE-3: a client that disconnects is still charged', () => {
  it("charges when the response emits only 'close' (socket dropped before end())", async () => {
    const { next, res } = await run({ text: 'one two three' });
    expect(next).toHaveBeenCalledWith();

    res.emit('close');
    await flush();

    expect(mockAdd).toHaveBeenCalledTimes(1);
    expect(mockAdd).toHaveBeenCalledWith('u1', 3, expect.any(Date), false);
    expect(mockRelease).not.toHaveBeenCalled();
  });

  it("charges once for a normal response ('finish' then 'close')", async () => {
    const { res } = await run({ text: 'one two three' });

    res.emit('finish');
    res.writableFinished = true;
    res.emit('close');
    await flush();

    expect(mockAdd).toHaveBeenCalledTimes(1);
    expect(mockRelease).not.toHaveBeenCalled();
  });

  it('does not charge a failed response', async () => {
    const { res } = await run({ text: 'one two three' });

    res.statusCode = 502;
    res.emit('finish');
    res.writableFinished = true;
    res.emit('close');
    await flush();

    // Charged up front, refunded once.
    expect(mockRelease).toHaveBeenCalledTimes(1);
    expect(mockRelease).toHaveBeenCalledWith(expect.objectContaining({ uid: 'u1', words: 3 }));
  });
});
