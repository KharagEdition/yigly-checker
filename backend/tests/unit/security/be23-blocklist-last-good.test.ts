// Security audit 2026-11-04, BE-23: the blocklist failed open on every refresh error, and blocking
// or unblocking anyone emptied the cached list, so a Firestore hiccup let every suspended account
// back in. Regression test for the fix: a failed refresh keeps the last good list.

const mockGet = jest.fn();
const mockDocSet = jest.fn().mockResolvedValue(undefined);
const mockDocDelete = jest.fn().mockResolvedValue(undefined);
jest.mock('../../../src/config/firebase', () => ({
  firebaseAuth: {},
  firebaseMessaging: {},
  firestoreDb: {
    collection: () => ({
      get: (...a: unknown[]) => mockGet(...a),
      doc: () => ({ set: mockDocSet, delete: mockDocDelete }),
    }),
  },
}));

import type { Request, Response } from 'express';
import { blocklistRepository, resetBlocklistCache } from '../../../src/repositories/blocklist.repository';
import { blocklistMiddleware } from '../../../src/middleware/blocklist.middleware';

const snapshot = (...uids: string[]) => ({ docs: uids.map((id) => ({ id })) });
const down = () => Promise.reject(new Error('firestore unavailable'));

async function middleware(uid: string) {
  const next = jest.fn();
  await blocklistMiddleware({ user: { uid } } as unknown as Request, {} as Response, next);
  return next.mock.calls[0][0];
}

beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2026-11-05T10:00:00Z'), doNotFake: ['setImmediate', 'nextTick'] });
  resetBlocklistCache();
  mockGet.mockReset();
});
afterEach(() => jest.useRealTimers());

describe('BE-23: blocklist keeps the last good list', () => {
  it('a suspended user stays blocked when a refresh fails', async () => {
    mockGet.mockResolvedValueOnce(snapshot('bad'));
    expect(await middleware('bad')).toMatchObject({ code: 'ACCOUNT_SUSPENDED' });

    jest.advanceTimersByTime(61_000); // cache expired
    mockGet.mockImplementation(down);
    expect(await middleware('bad')).toMatchObject({ code: 'ACCOUNT_SUSPENDED' });
    expect(await middleware('good')).toBeUndefined();
  });

  it('blocking someone while Firestore reads fail keeps everyone else blocked', async () => {
    mockGet.mockResolvedValueOnce(snapshot('bad'));
    await blocklistRepository.isBlocked('bad');

    await blocklistRepository.blockUser('worse');
    mockGet.mockImplementation(down);

    expect(await blocklistRepository.isBlocked('bad')).toBe(true);
    expect(await blocklistRepository.isBlocked('worse')).toBe(true);
  });

  it('unblocking takes effect at once, even while reads fail', async () => {
    mockGet.mockResolvedValueOnce(snapshot('bad', 'pardoned'));
    await blocklistRepository.isBlocked('bad');

    await blocklistRepository.unblockUser('pardoned');
    mockGet.mockImplementation(down);

    expect(await blocklistRepository.isBlocked('pardoned')).toBe(false);
    expect(await blocklistRepository.isBlocked('bad')).toBe(true);
  });

  it('retries a failed refresh after a short pause, not on every request', async () => {
    mockGet.mockResolvedValueOnce(snapshot('bad'));
    await blocklistRepository.isBlocked('bad');
    jest.advanceTimersByTime(61_000);
    mockGet.mockImplementation(down);

    await Promise.all([1, 2, 3].map(() => blocklistRepository.isBlocked('bad')));
    await blocklistRepository.isBlocked('bad');
    expect(mockGet).toHaveBeenCalledTimes(2); // the first load + one failed refresh

    jest.advanceTimersByTime(10_000);
    mockGet.mockResolvedValueOnce(snapshot());
    expect(await blocklistRepository.isBlocked('bad')).toBe(false); // fresh list wins
  });

  it('fails open only when no list has ever loaded', async () => {
    mockGet.mockImplementation(down);
    expect(await middleware('anyone')).toBeUndefined();
  });
});
