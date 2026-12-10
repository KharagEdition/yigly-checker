// Security audit 2026-11-04 — DATA-1 regression: DELETE /v1/user erases the account in a cascade
// after a fresh sign-in, and refuses without one.

const mockVerifyIdToken = jest.fn();
const mockDeleteUser = jest.fn();
const mockRecursiveDelete = jest.fn();
const deletedDocs: string[] = [];
const setDocs: Array<{ path: string; data: unknown }> = [];

jest.mock('../../../src/config/firebase', () => ({
  firebaseAuth: {
    verifyIdToken: (...a: unknown[]) => mockVerifyIdToken(...a),
    deleteUser: (...a: unknown[]) => mockDeleteUser(...a),
  },
  firebaseMessaging: {},
  firestoreDb: {
    recursiveDelete: (ref: { path: string }) => mockRecursiveDelete(ref.path),
    collection: (c: string) => ({
      doc: (id: string) => ({
        path: `${c}/${id}`,
        delete: async () => void deletedDocs.push(`${c}/${id}`),
        set: async (data: unknown) => void setDocs.push({ path: `${c}/${id}`, data }),
        collection: (sub: string) => ({
          doc: (subId: string) => ({
            path: `${c}/${id}/${sub}/${subId}`,
            // The dictionary's shards are one level further down.
            collection: (sub2: string) => ({ doc: (id2: string) => ({ path: `${c}/${id}/${sub}/${subId}/${sub2}/${id2}` }) }),
          }),
        }),
      }),
    }),
  },
}));
const mockBlockUser = jest.fn();
const mockIsBlocked = jest.fn();
jest.mock('../../../src/repositories/blocklist.repository', () => ({
  blocklistRepository: {
    blockUser: (...a: unknown[]) => mockBlockUser(...a),
    isBlocked: (...a: unknown[]) => mockIsBlocked(...a),
  },
}));
jest.mock('../../../src/repositories/profile.repository', () => ({ profileRepository: { upsert: jest.fn(), get: jest.fn() } }));
const mockDeleteFeedback = jest.fn();
jest.mock('../../../src/repositories/feedback.repository', () => ({
  feedbackRepository: { deleteByUid: (...a: unknown[]) => mockDeleteFeedback(...a) },
}));
const mockDeletePlayPurchases = jest.fn();
jest.mock('../../../src/repositories/play-purchase.repository', () => ({
  playPurchaseRepository: { forgetOwner: (...a: unknown[]) => mockDeletePlayPurchases(...a) },
}));
const mockForgetReferrals = jest.fn();
jest.mock('../../../src/repositories/referral.repository', () => ({
  referralRepository: { forgetUser: (...a: unknown[]) => mockForgetReferrals(...a) },
}));
const mockAudit = jest.fn();
jest.mock('../../../src/repositories/audit.repository', () => ({
  auditRepository: { record: (...a: unknown[]) => mockAudit(...a) },
}));
const mockInvalidate = jest.fn();
jest.mock('../../../src/services/access.service', () => ({
  accessService: { invalidate: (...a: unknown[]) => mockInvalidate(...a), getAccess: jest.fn() },
}));
const mockErase = jest.fn();
jest.mock('../../../src/analytics/analytics.service', () => ({
  analytics: { eraseUser: (...a: unknown[]) => mockErase(...a), enabled: () => false, track: () => undefined },
}));

import express from 'express';
import request from 'supertest';
import userRouter from '../../../src/modules/user/user.router';
import { errorMiddleware } from '../../../src/middleware/error.middleware';
import { createTokenPair } from '../../../src/utils/jwt';
import { PER_USER_COLLECTIONS } from '../../../src/modules/user/account.service';
import { dictionaryRef, dictionaryShardRef } from '../../../src/repositories/dictionary.repository';

function app() {
  const a = express();
  a.use(express.json());
  a.use('/v1/user', userRouter);
  a.use(errorMiddleware);
  return a;
}
const bearer = (uid: string) =>
  `Bearer ${createTokenPair({ uid, email: 'a@b.c', name: 'A', picture: '' }).accessToken}`;
const freshToken = (uid: string, ageS = 30) => ({ uid, auth_time: Math.floor(Date.now() / 1000) - ageS });

beforeEach(() => {
  jest.clearAllMocks();
  deletedDocs.length = 0;
  setDocs.length = 0;
  mockVerifyIdToken.mockResolvedValue(freshToken('u1'));
  mockDeleteUser.mockResolvedValue(undefined);
  mockRecursiveDelete.mockResolvedValue(undefined);
  mockDeleteFeedback.mockResolvedValue(3);
  mockDeletePlayPurchases.mockResolvedValue(1);
  mockForgetReferrals.mockResolvedValue(undefined);
  mockErase.mockResolvedValue(undefined);
  mockIsBlocked.mockResolvedValue(false);
});

describe('DATA-1: DELETE /v1/user', () => {
  it('needs an access token', async () => {
    expect((await request(app()).delete('/v1/user').send({ firebaseToken: 'x' })).status).toBe(401);
  });

  it('needs a firebaseToken body', async () => {
    expect((await request(app()).delete('/v1/user').set('Authorization', bearer('u1')).send({})).status).toBe(422);
  });

  it.each([
    ['an invalid Firebase token', () => mockVerifyIdToken.mockRejectedValue(new Error('bad'))],
    ['a sign-in older than five minutes', () => mockVerifyIdToken.mockResolvedValue(freshToken('u1', 600))],
    ["another user's sign-in", () => mockVerifyIdToken.mockResolvedValue(freshToken('u2'))],
  ])('refuses %s and deletes nothing', async (_name, arrange) => {
    arrange();
    const res = await request(app()).delete('/v1/user').set('Authorization', bearer('u1')).send({ firebaseToken: 't' });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('REAUTH_REQUIRED');
    expect(mockRecursiveDelete).not.toHaveBeenCalled();
    expect(mockDeleteUser).not.toHaveBeenCalled();
  });

  it('checks the Firebase token for revocation', async () => {
    await request(app()).delete('/v1/user').set('Authorization', bearer('u1')).send({ firebaseToken: 't' });
    expect(mockVerifyIdToken).toHaveBeenCalledWith('t', true);
  });

  it('erases the user doc with its documents, every per-user doc, feedback, analytics and the Firebase user', async () => {
    const res = await request(app()).delete('/v1/user').set('Authorization', bearer('u1')).send({ firebaseToken: 't' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: { deleted: true } });

    expect(mockBlockUser).toHaveBeenCalledWith('u1', 'account_deleted');
    expect(setDocs).toContainEqual(expect.objectContaining({ path: 'blocked_users/u1' }));
    expect(mockRecursiveDelete).toHaveBeenCalledWith('users/u1');
    for (const c of PER_USER_COLLECTIONS) expect(deletedDocs).toContain(`${c}/u1`);
    expect(PER_USER_COLLECTIONS).toEqual(
      expect.arrayContaining(['user_profiles', 'user_word_usage', 'user_token_quotas', 'user_quotas', 'user_limit_overrides']),
    );
    expect(mockDeleteFeedback).toHaveBeenCalledWith('u1');
    expect(mockDeletePlayPurchases).toHaveBeenCalledWith('u1');
    expect(mockForgetReferrals).toHaveBeenCalledWith('u1');
    expect(mockErase).toHaveBeenCalledWith('u1');
    expect(mockDeleteUser).toHaveBeenCalledWith('u1');
    expect(mockInvalidate).toHaveBeenCalledWith('u1');
    // The audit entry proves the erasure without keeping the uid.
    const entry = mockAudit.mock.calls[0][0];
    expect(entry).toMatchObject({ action: 'user.erase', actor: 'self' });
    expect(JSON.stringify(entry)).not.toContain('u1');
  });

  it('removes the personal dictionary: it lives under users/{uid}, which is deleted recursively', async () => {
    await request(app()).delete('/v1/user').set('Authorization', bearer('u1')).send({ firebaseToken: 't' });
    expect(dictionaryRef('u1').path).toBe('users/u1/settings/dictionary');
    // The shards of a big list are below the head document, so the same delete takes them.
    expect(dictionaryShardRef('u1', 3).path).toBe('users/u1/settings/dictionary/shards/3');
    const deletedRoots = mockRecursiveDelete.mock.calls.map((c) => c[0] as string);
    expect(deletedRoots.some((root) => dictionaryRef('u1').path.startsWith(`${root}/`))).toBe(true);
    expect(deletedRoots.some((root) => dictionaryShardRef('u1', 3).path.startsWith(`${root}/`))).toBe(true);
  });

  it('blocks first and deletes the Firebase user after the data', async () => {
    await request(app()).delete('/v1/user').set('Authorization', bearer('u1')).send({ firebaseToken: 't' });
    const order = (m: jest.Mock) => m.mock.invocationCallOrder[0];
    expect(order(mockBlockUser)).toBeLessThan(order(mockRecursiveDelete));
    expect(order(mockDeleteFeedback)).toBeLessThan(order(mockDeleteUser));
  });

  it('queues the BigQuery erasure when BigQuery refuses (streaming buffer), and still finishes', async () => {
    mockErase.mockRejectedValue(new Error('streaming buffer'));
    const res = await request(app()).delete('/v1/user').set('Authorization', bearer('u1')).send({ firebaseToken: 't' });
    expect(res.status).toBe(200);
    expect(setDocs).toContainEqual(expect.objectContaining({ path: 'pending_erasures/u1' }));
    expect(mockDeleteUser).toHaveBeenCalled();
  });

  it('can be called again when the Firebase user is already gone', async () => {
    mockDeleteUser.mockRejectedValue(Object.assign(new Error('gone'), { code: 'auth/user-not-found' }));
    expect(
      (await request(app()).delete('/v1/user').set('Authorization', bearer('u1')).send({ firebaseToken: 't' })).status,
    ).toBe(200);
  });

  it('finishes a deletion that failed part way, although the account is already tombstoned', async () => {
    mockIsBlocked.mockResolvedValue(true);
    const res = await request(app()).delete('/v1/user').set('Authorization', bearer('u1')).send({ firebaseToken: 't' });
    expect(res.status).toBe(200);
    expect(mockDeleteUser).toHaveBeenCalledWith('u1');
  });

  it('refuses the other user routes once tombstoned, so a live token cannot re-create a profile', async () => {
    mockIsBlocked.mockResolvedValue(true);
    const res = await request(app()).put('/v1/user/profile').set('Authorization', bearer('u1')).send({ ageGroup: '25_34' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_SUSPENDED');
  });
});
