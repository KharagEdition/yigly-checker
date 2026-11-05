// Security audit 2026-11-04, BE-1 regression: a refresh token must not work as an access token.
// The audit's proof test (on #108) asserted the opposite; these fail on main and pass with the fix.

jest.mock('../../../src/config/firebase', () => ({
  firestoreDb: { collection: jest.fn() },
  firebaseAuth: {},
  firebaseMessaging: {},
}));
jest.mock('../../../src/repositories/user.repository', () => ({
  userRepository: {
    getById: jest.fn().mockResolvedValue({ uid: 'u1', email: 'a@b.c', name: 'A', photoUrl: '' }),
  },
}));
jest.mock('../../../src/repositories/blocklist.repository', () => ({
  blocklistRepository: { isBlocked: jest.fn().mockResolvedValue(false) },
}));
jest.mock('../../../src/repositories/profile.repository', () => ({
  profileRepository: { get: jest.fn().mockResolvedValue({ ageGroup: '25_34' }) },
}));
jest.mock('../../../src/services/access.service', () => ({
  accessService: {
    getAccess: jest.fn().mockResolvedValue({ tier: 'free', role: 'user', plan: 'free', unlimited: false }),
    invalidate: jest.fn(),
    invalidateAll: jest.fn(),
  },
}));

import jwt from 'jsonwebtoken';
import request from 'supertest';
import app from '../../../src/app';
import { env } from '../../../src/config/env';
import { signAccessToken, signRefreshToken, verifyAccessToken, verifyRefreshToken } from '../../../src/utils/jwt';
import { optionalUid } from '../../../src/utils/optional-uid';

const user = { uid: 'u1', email: 'a@b.c', name: 'A', picture: '' };
const sign = (claims: object) =>
  jwt.sign(claims, env.JWT_SECRET, { issuer: 'yiglychecker-api', audience: 'yiglychecker-app', expiresIn: '1h' });
const bearer = (token: string) => ({ headers: { authorization: `Bearer ${token}` } }) as unknown as import('express').Request;

describe('BE-1: access and refresh tokens are distinguishable', () => {
  const refreshToken = signRefreshToken({ uid: 'u1' });
  // Refresh tokens issued before this fix carry only `type`.
  const legacyRefreshToken = sign({ uid: 'u1', type: 'refresh' });

  it('verifyAccessToken rejects refresh tokens, new and old', () => {
    expect(() => verifyAccessToken(refreshToken)).toThrow('not an access token');
    expect(() => verifyAccessToken(legacyRefreshToken)).toThrow('not an access token');
    expect(() => verifyAccessToken(sign({ uid: 'u1', typ: 'refresh' }))).toThrow('not an access token');
    expect(() => verifyAccessToken(sign({ uid: 'u1', typ: 'something-else' }))).toThrow('not an access token');
  });

  it('optionalUid ignores a refresh token', () => {
    expect(optionalUid(bearer(refreshToken))).toBeUndefined();
    expect(optionalUid(bearer(legacyRefreshToken))).toBeUndefined();
    expect(optionalUid(bearer(signAccessToken(user)))).toBe('u1');
  });

  it('GET /v1/user/me with Bearer <refreshToken> is 401', async () => {
    for (const token of [refreshToken, legacyRefreshToken]) {
      const res = await request(app).get('/v1/user/me').set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('INVALID_TOKEN');
    }
  });

  it('access tokens are typed and still work, including ones issued before the fix', async () => {
    const token = signAccessToken(user);
    expect((jwt.decode(token) as { typ: string }).typ).toBe('access');
    expect(verifyAccessToken(token).uid).toBe('u1');
    expect(verifyAccessToken(sign(user)).uid).toBe('u1'); // pre-fix access token: no typ, no type
    const res = await request(app).get('/v1/user/me').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
  });

  it('verifyRefreshToken rejects access tokens', () => {
    expect(() => verifyRefreshToken(signAccessToken(user))).toThrow('not a refresh token');
    expect(() => verifyRefreshToken(sign(user))).toThrow('not a refresh token');
    expect(() => verifyRefreshToken(sign({ uid: 'u1', type: 'refresh', typ: 'access' }))).toThrow('not a refresh token');
    expect(verifyRefreshToken(legacyRefreshToken).uid).toBe('u1');
  });
});
