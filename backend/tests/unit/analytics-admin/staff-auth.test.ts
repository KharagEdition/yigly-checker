/**
 * Staff sign-in for /v1/admin/analytics/* (plan §10 step 11): the Firebase token and the role are
 * checked on every request. Firebase and Firestore are fakes, never called for real.
 */
import express from 'express';
import request from 'supertest';
import { createStaffAuth, requireStaffRole, type StaffAuthDeps } from '../../../src/middleware/staff-auth.middleware';
import { errorMiddleware } from '../../../src/middleware/error.middleware';
import { canReadUserText, isAnalyticsStaff, USER_ROLES } from '../../../src/domain/access';

const GOOGLE = { firebase: { sign_in_provider: 'google.com' }, email_verified: true };

function fakeDeps(roles: Record<string, unknown>, tokens: Record<string, object | Error>, blocked: string[] = []): StaffAuthDeps {
  return {
    verifyIdToken: jest.fn(async (token: string) => {
      const t = tokens[token];
      if (!t) throw Object.assign(new Error('Decoding Firebase ID token failed'), { code: 'auth/argument-error' });
      if (t instanceof Error) throw t;
      return t as Awaited<ReturnType<StaffAuthDeps['verifyIdToken']>>;
    }),
    getRole: jest.fn(async (uid: string) => roles[uid]),
    isBlocked: jest.fn(async (uid: string) => blocked.includes(uid)),
  };
}

function appWith(deps: StaffAuthDeps) {
  const app = express();
  app.use(createStaffAuth(deps));
  app.get('/any', (req, res) => res.json({ staff: req.staff }));
  app.get('/owner-only', requireStaffRole(['admin', 'owner']), (_req, res) => res.json({ ok: true }));
  app.use(errorMiddleware);
  return app;
}

const roles = { a1: 'analyst', ad1: 'admin', o1: 'owner', u1: 'user', s1: 'support', t1: 'tester' };
const tokens: Record<string, object | Error> = {
  analyst: { uid: 'a1', email: 'a@x.org', ...GOOGLE },
  admin: { uid: 'ad1', ...GOOGLE },
  owner: { uid: 'o1', ...GOOGLE },
  user: { uid: 'u1', ...GOOGLE },
  support: { uid: 's1', ...GOOGLE },
  tester: { uid: 't1', ...GOOGLE },
  nobody: { uid: 'missing', ...GOOGLE },
  password: { uid: 'o1', firebase: { sign_in_provider: 'password' }, email_verified: true },
  unverified: { uid: 'o1', firebase: { sign_in_provider: 'google.com' }, email_verified: false },
  expired: Object.assign(new Error('Firebase ID token has expired.'), { code: 'auth/id-token-expired' }),
  revoked: Object.assign(new Error('revoked'), { code: 'auth/id-token-revoked' }),
  disabled: Object.assign(new Error('disabled'), { code: 'auth/user-disabled' }),
};

describe('staff auth', () => {
  const deps = fakeDeps(roles, tokens);
  const app = appWith(deps);

  it.each([
    ['no header', undefined],
    ['not Bearer', 'Basic abc'],
    ['empty token', 'Bearer '],
    ['unknown token', 'Bearer garbage'],
    ['expired token', 'Bearer expired'],
    ['revoked token', 'Bearer revoked'],
    ['disabled account', 'Bearer disabled'],
    ['oversized token', `Bearer ${'x'.repeat(5000)}`],
  ])('401 INVALID_TOKEN for %s', async (_name, header) => {
    const req = request(app).get('/any');
    const res = header === undefined ? await req : await req.set('Authorization', header);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_TOKEN');
  });

  it('never accepts the X-Admin-Key instead of a token', async () => {
    const res = await request(app).get('/any').set('X-Admin-Key', 'anything');
    expect(res.status).toBe(401);
  });

  it.each(['user', 'support', 'tester', 'nobody'])('403 NOT_STAFF for role %s', async (who) => {
    const res = await request(app).get('/any').set('Authorization', `Bearer ${who}`);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('NOT_STAFF');
  });

  it('refuses a non-Google sign-in and an unverified email even for an owner', async () => {
    expect((await request(app).get('/any').set('Authorization', 'Bearer password')).status).toBe(403);
    expect((await request(app).get('/any').set('Authorization', 'Bearer unverified')).status).toBe(403);
  });

  it.each([
    ['analyst', 'a1'],
    ['admin', 'ad1'],
    ['owner', 'o1'],
  ])('lets %s in and sets req.staff', async (who, uid) => {
    const res = await request(app).get('/any').set('Authorization', `Bearer ${who}`);
    expect(res.status).toBe(200);
    expect(res.body.staff).toMatchObject({ uid, role: who });
  });

  it('checks the revocation list and reads the role fresh each time', async () => {
    const d = fakeDeps({ a1: 'analyst' }, tokens);
    const a = appWith(d);
    expect((await request(a).get('/any').set('Authorization', 'Bearer analyst')).status).toBe(200);
    (d.getRole as jest.Mock).mockResolvedValueOnce('user'); // role removed
    expect((await request(a).get('/any').set('Authorization', 'Bearer analyst')).status).toBe(403);
    expect(d.getRole).toHaveBeenCalledTimes(2);
  });

  it('requireStaffRole keeps analysts out of owner/admin routes', async () => {
    const analyst = await request(app).get('/owner-only').set('Authorization', 'Bearer analyst');
    expect(analyst.status).toBe(403);
    expect(analyst.body.error.code).toBe('ROLE_REQUIRED');
    expect((await request(app).get('/owner-only').set('Authorization', 'Bearer admin')).status).toBe(200);
    expect((await request(app).get('/owner-only').set('Authorization', 'Bearer owner')).status).toBe(200);
  });

  it('refuses a suspended admin with 403 although the role is admin', async () => {
    const res = await request(appWith(fakeDeps(roles, tokens, ['ad1']))).get('/any').set('Authorization', 'Bearer admin');
    expect(res.status).toBe(403);
    expect(res.body.error.message).toMatch(/suspended/);
  });

  it('fails closed when the blocklist cannot be read', async () => {
    const d = fakeDeps(roles, tokens);
    (d.isBlocked as jest.Mock).mockRejectedValue(new Error('firestore down'));
    expect((await request(appWith(d)).get('/any').set('Authorization', 'Bearer owner')).status).toBe(500);
  });

  it('a Firestore failure is a server error, not a sign-in', async () => {
    const d = fakeDeps({}, tokens);
    (d.getRole as jest.Mock).mockRejectedValue(new Error('firestore down'));
    const res = await request(appWith(d)).get('/any').set('Authorization', 'Bearer owner');
    expect(res.status).toBe(500);
  });
});

describe('analyst role', () => {
  it('exists, sees analytics, cannot read text', () => {
    expect(USER_ROLES).toContain('analyst');
    expect(isAnalyticsStaff('analyst')).toBe(true);
    expect(isAnalyticsStaff('support')).toBe(false);
    expect(isAnalyticsStaff(undefined)).toBe(false);
    expect(canReadUserText('analyst')).toBe(false);
    expect(canReadUserText('admin')).toBe(true);
    expect(canReadUserText('owner')).toBe(true);
  });
});
