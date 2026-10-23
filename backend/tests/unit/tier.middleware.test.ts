/**
 * requirePaidTier middleware tests — tier lookup is mocked.
 */

const mockGetUserTier = jest.fn();

jest.mock('../../src/repositories/token-quota.repository', () => ({
  tokenQuotaRepository: { getUserTier: (...args: unknown[]) => mockGetUserTier(...args) },
}));

jest.mock('../../src/config/firebase', () => ({
  firestoreDb: {},
  firebaseAuth: {},
  firebaseMessaging: {},
}));

import type { Request, Response } from 'express';
import { requirePaidTier } from '../../src/middleware/tier.middleware';

function run(user?: { uid: string }) {
  const next = jest.fn();
  const req = { user } as unknown as Request;
  return requirePaidTier('The Humanizer')(req, {} as Response, next).then(() => next);
}

describe('requirePaidTier', () => {
  beforeEach(() => mockGetUserTier.mockReset());

  it('lets paid users through', async () => {
    mockGetUserTier.mockResolvedValue('paid');
    const next = await run({ uid: 'u1' });
    expect(next).toHaveBeenCalledWith();
  });

  it('refuses free users with 403 PREMIUM_REQUIRED', async () => {
    mockGetUserTier.mockResolvedValue('free');
    const next = await run({ uid: 'u1' });
    expect(next).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'PREMIUM_REQUIRED', statusCode: 403 }),
    );
  });

  it('refuses requests without a user with 401', async () => {
    const next = await run(undefined);
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 401 }));
    expect(mockGetUserTier).not.toHaveBeenCalled();
  });

  it('passes a lookup error on instead of letting the request through', async () => {
    mockGetUserTier.mockRejectedValue(new Error('firestore down'));
    const next = await run({ uid: 'u1' });
    expect(next).toHaveBeenCalledWith(expect.any(Error));
    expect(next).not.toHaveBeenCalledWith();
  });
});
