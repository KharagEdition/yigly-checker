// Security audit 2026-11-04, BE-5 regression: logout revokes refresh tokens, and blocked users can
// neither sign in, refresh nor read /v1/user/*. The audit's proof test (on #108) asserted the opposite;
// these fail on main and pass with the fix.

const mockVerifyIdToken = jest.fn();
const mockIsBlocked = jest.fn();
const store = new Map<string, Record<string, unknown>>();

jest.mock('../../../src/config/firebase', () => ({
  firebaseAuth: { verifyIdToken: (...a: unknown[]) => mockVerifyIdToken(...a) },
  firebaseMessaging: {},
  firestoreDb: {
    collection: () => ({
      doc: (id: string) => ({
        get: async () => ({ exists: store.has(id), data: () => store.get(id) }),
        set: async (v: Record<string, unknown>) => void store.set(id, { ...v }),
        // Like Firestore: create() refuses a doc that exists (gRPC ALREADY_EXISTS).
        create: async (v: Record<string, unknown>) => {
          if (store.has(id)) throw Object.assign(new Error('6 ALREADY_EXISTS: Document already exists'), { code: 6 });
          store.set(id, { ...v });
        },
        update: async (v: Record<string, unknown>) => void store.set(id, { ...store.get(id), ...v }),
      }),
    }),
  },
}));
jest.mock('../../../src/repositories/blocklist.repository', () => ({
  blocklistRepository: { isBlocked: (...a: unknown[]) => mockIsBlocked(...a) },
}));
jest.mock('../../../src/repositories/profile.repository', () => ({
  profileRepository: { get: jest.fn().mockResolvedValue(null) },
}));
jest.mock('../../../src/services/access.service', () => ({
  accessService: {
    getAccess: jest.fn().mockResolvedValue({ tier: 'free', role: 'user', plan: 'free', unlimited: false }),
    invalidate: jest.fn(),
    invalidateAll: jest.fn(),
  },
}));
jest.mock('../../../src/analytics/user-context', () => ({ userFields: async () => ({}) }));
jest.mock('../../../src/analytics/analytics.service', () => ({ analytics: { track: () => undefined, enabled: () => false } }));

import request from 'supertest';
import app from '../../../src/app';
import { signRefreshToken, verifyAccessToken, createTokenPair } from '../../../src/utils/jwt';

const refresh = (refreshToken: string) => request(app).post('/v1/auth/refresh').send({ refreshToken });
const logout = (accessToken: string) => request(app).post('/v1/auth/logout').set('Authorization', `Bearer ${accessToken}`);
const login = async (uid: string) => {
  mockVerifyIdToken.mockResolvedValue({ uid, email: `${uid}@x.org`, email_verified: true, firebase: { sign_in_provider: 'google.com' } });
  const res = await request(app).post('/v1/auth/login').send({ firebaseToken: 't' });
  expect(res.status).toBe(200);
  return res.body.data as { accessToken: string; refreshToken: string };
};

beforeEach(() => {
  store.clear();
  mockVerifyIdToken.mockReset();
  mockIsBlocked.mockReset().mockResolvedValue(false);
});

describe('BE-5: blocked users', () => {
  it('POST /v1/auth/refresh is 403 ACCOUNT_SUSPENDED for a blocked uid', async () => {
    store.set('blocked-1', { uid: 'blocked-1', email: 'b@x.org', name: 'B', photoUrl: '' });
    mockIsBlocked.mockImplementation(async (uid: string) => uid === 'blocked-1');
    const res = await refresh(signRefreshToken({ uid: 'blocked-1' }));
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_SUSPENDED');
    expect(res.body.data).toBeUndefined();
  });

  it('POST /v1/auth/login is 403 for a blocked uid and issues no tokens', async () => {
    mockIsBlocked.mockImplementation(async (uid: string) => uid === 'blocked-0');
    mockVerifyIdToken.mockResolvedValue({ uid: 'blocked-0', email: 'b@x.org', email_verified: true, firebase: { sign_in_provider: 'google.com' } });
    const res = await request(app).post('/v1/auth/login').send({ firebaseToken: 't' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_SUSPENDED');
    expect(res.body.data).toBeUndefined();
  });

  it('refresh fails open when the blocklist cannot be read, like blocklistMiddleware', async () => {
    // A failed refresh signs Android users out, so a passing Firestore error must not refuse it.
    store.set('u0', { uid: 'u0', email: 'a@x.org', name: 'A', photoUrl: '' });
    mockIsBlocked.mockRejectedValue(new Error('firestore down'));
    const res = await refresh(signRefreshToken({ uid: 'u0' }));
    expect(res.status).toBe(200);
    expect(mockIsBlocked).toHaveBeenCalledWith('u0');
  });

  it('GET /v1/user/me and /v1/user/quota are 403 for a blocked user with a valid access token', async () => {
    store.set('blocked-2', { uid: 'blocked-2', email: 'b@x.org', name: 'B', photoUrl: '' });
    mockIsBlocked.mockResolvedValue(true);
    const { accessToken } = createTokenPair({ uid: 'blocked-2', email: 'b@x.org', name: 'B', picture: '' });
    for (const path of ['/v1/user/me', '/v1/user/quota', '/v1/user/profile']) {
      const res = await request(app).get(path).set('Authorization', `Bearer ${accessToken}`);
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('ACCOUNT_SUSPENDED');
    }
  });
});

describe('BE-5: logout revokes refresh tokens', () => {
  it('the refresh token stops working after logout', async () => {
    const pair = await login('u3');
    expect((await refresh(pair.refreshToken)).status).toBe(200);

    expect((await logout(pair.accessToken)).status).toBe(200);

    const after = await refresh(pair.refreshToken);
    expect(after.status).toBe(401);
    expect(after.body.error.code).toBe('INVALID_TOKEN');
  });

  it('logout revokes every device of that user, but not other users', async () => {
    const phone = await login('u4');
    const desktop = await login('u4');
    const other = await login('u5');

    await logout(phone.accessToken);

    expect((await refresh(desktop.refreshToken)).status).toBe(401);
    expect((await refresh(other.refreshToken)).status).toBe(200);
  });

  it('refresh tokens issued before the fix work until the first logout', async () => {
    store.set('u6', { uid: 'u6', email: 'c@x.org', name: 'C', photoUrl: '' });
    const legacy = signRefreshToken({ uid: 'u6' }); // no generation, like tokens issued on main
    const { accessToken } = createTokenPair({ uid: 'u6', email: 'c@x.org', name: 'C', picture: '' });

    const ok = await refresh(legacy);
    expect(ok.status).toBe(200);
    expect(verifyAccessToken(ok.body.data.accessToken).uid).toBe('u6');

    await logout(accessToken);
    expect((await refresh(legacy)).status).toBe(401);
  });

  it('signing in again after logout gives a refresh token that works', async () => {
    const first = await login('u7');
    await logout(first.accessToken);
    const second = await login('u7');
    expect((await refresh(second.refreshToken)).status).toBe(200);
    expect((await refresh(first.refreshToken)).status).toBe(401);
  });

  it('logout needs an access token, not a refresh token', async () => {
    const pair = await login('u8');
    expect((await logout(pair.refreshToken)).status).toBe(401);
    expect((await refresh(pair.refreshToken)).status).toBe(200);
  });
});
