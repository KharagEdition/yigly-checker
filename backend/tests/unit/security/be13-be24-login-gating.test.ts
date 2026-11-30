// Security audit 2026-11-04 — regression for BE-13 and BE-24 (flipped from
// be05-be13-auth-revocation.test.ts on the audit branch).
//
// BE-13: login calls verifyIdToken with checkRevoked, refuses anonymous accounts, and refuses
//        unverified email/password accounts when AUTH_REQUIRE_EMAIL_VERIFIED=true.
// BE-24: fcmToken is bounded.

const mockVerifyIdToken = jest.fn();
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
  blocklistRepository: { isBlocked: async () => false },
}));
jest.mock('../../../src/analytics/user-context', () => ({ userFields: async () => ({}) }));
jest.mock('../../../src/analytics/analytics.service', () => ({ analytics: { track: () => undefined, enabled: () => false } }));

import request from 'supertest';
import app from '../../../src/app';
import { authService } from '../../../src/modules/auth/auth.service';
import { loginSchema } from '../../../src/modules/auth/auth.schema';

const unverifiedPassword = { uid: 'unverified', email: 'u@x.org', email_verified: false, firebase: { sign_in_provider: 'password' } };

beforeEach(() => {
  store.clear();
  mockVerifyIdToken.mockReset();
  delete process.env.AUTH_REQUIRE_EMAIL_VERIFIED;
});
afterAll(() => {
  delete process.env.AUTH_REQUIRE_EMAIL_VERIFIED;
});

describe('BE-13: Firebase ID token gating on login', () => {
  it('verifies the Firebase token with checkRevoked=true', async () => {
    mockVerifyIdToken.mockResolvedValue({ uid: 'g1', email: 'g@x.org', email_verified: true, firebase: { sign_in_provider: 'google.com' } });
    await authService.login({ firebaseToken: 't' });
    expect(mockVerifyIdToken).toHaveBeenCalledWith('t', true);
  });

  it('a revoked or disabled Firebase token gets 401 and no token pair', async () => {
    mockVerifyIdToken.mockRejectedValue(Object.assign(new Error('revoked'), { code: 'auth/id-token-revoked' }));
    const res = await request(app).post('/v1/auth/login').send({ firebaseToken: 't' });
    expect(res.status).toBe(401);
    expect(res.body.data).toBeUndefined();
    expect(store.size).toBe(0);
  });

  it('refuses anonymous Firebase accounts with 403', async () => {
    mockVerifyIdToken.mockResolvedValue({ uid: 'anon-1', email_verified: false, firebase: { sign_in_provider: 'anonymous' } });
    await expect(authService.login({ firebaseToken: 't' })).rejects.toMatchObject({ code: 'SIGN_IN_PROVIDER_NOT_ALLOWED', statusCode: 403 });
    expect(store.has('anon-1')).toBe(false);
  });

  it('with AUTH_REQUIRE_EMAIL_VERIFIED=true, refuses an unverified password account with 403', async () => {
    process.env.AUTH_REQUIRE_EMAIL_VERIFIED = 'true';
    mockVerifyIdToken.mockResolvedValue(unverifiedPassword);
    await expect(authService.login({ firebaseToken: 't' })).rejects.toMatchObject({ code: 'EMAIL_NOT_VERIFIED', statusCode: 403 });
    expect(store.has('unverified')).toBe(false);
  });

  it('with AUTH_REQUIRE_EMAIL_VERIFIED=true, a verified password account and a Google account still sign in', async () => {
    process.env.AUTH_REQUIRE_EMAIL_VERIFIED = 'true';
    mockVerifyIdToken.mockResolvedValue({ ...unverifiedPassword, uid: 'verified', email_verified: true });
    expect((await authService.login({ firebaseToken: 't' })).accessToken).toBeDefined();
    mockVerifyIdToken.mockResolvedValue({ uid: 'g2', email: 'g@x.org', firebase: { sign_in_provider: 'google.com' } });
    expect((await authService.login({ firebaseToken: 't' })).accessToken).toBeDefined();
  });

  it('flag off (default): an unverified password account still signs in, so current users are not blocked', async () => {
    mockVerifyIdToken.mockResolvedValue(unverifiedPassword);
    const r = await authService.login({ firebaseToken: 't' });
    expect(r.accessToken).toBeDefined();
    expect(store.get('unverified')).toMatchObject({ emailVerified: false });
  });
});

describe('BE-24: fcmToken is bounded', () => {
  it('accepts a normal FCM registration token', () => {
    const token = `cXyZ123:APA91b${'A1_-'.repeat(35)}`;
    expect(loginSchema.safeParse({ firebaseToken: 't', fcmToken: token }).success).toBe(true);
  });

  it('rejects an oversized or malformed fcmToken', () => {
    expect(loginSchema.safeParse({ firebaseToken: 't', fcmToken: 'a'.repeat(513) }).success).toBe(false);
    expect(loginSchema.safeParse({ firebaseToken: 't', fcmToken: 'has spaces <script>' }).success).toBe(false);
  });

  it('POST /v1/auth/login with a 100 kB fcmToken is refused before Firebase is called', async () => {
    const res = await request(app).post('/v1/auth/login').send({ firebaseToken: 't', fcmToken: 'a'.repeat(100_000) });
    expect(res.status).toBe(422); // validation error
    expect(mockVerifyIdToken).not.toHaveBeenCalled();
  });
});
