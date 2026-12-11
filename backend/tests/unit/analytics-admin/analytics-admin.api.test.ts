/**
 * /v1/admin/analytics/* through the real app: Firebase token check (mocked Firebase), CORS for the
 * dashboard origin only, the audited text read, rate limits.
 */
const verifyIdToken = jest.fn();
jest.mock('../../../src/config/firebase', () => ({
  firestoreDb: { collection: jest.fn() },
  firebaseAuth: { verifyIdToken },
  firebaseMessaging: {},
}));
jest.mock('../../../src/repositories/user.repository', () => ({
  userRepository: { getById: jest.fn() },
}));
jest.mock('../../../src/repositories/blocklist.repository', () => ({
  blocklistRepository: { isBlocked: jest.fn().mockResolvedValue(false) },
}));
jest.mock('../../../src/repositories/audit.repository', () => ({
  auditRepository: { record: jest.fn(), recordOrThrow: jest.fn() },
}));
jest.mock('../../../src/modules/analytics-admin/text-reader', () => ({
  readSafetyText: jest.fn(),
}));

import request from 'supertest';
import app, { isAllowedAnalyticsOrigin } from '../../../src/app';
import { env } from '../../../src/config/env';
import { userRepository } from '../../../src/repositories/user.repository';
import { auditRepository } from '../../../src/repositories/audit.repository';
import { readSafetyText } from '../../../src/modules/analytics-admin/text-reader';
import { AppError } from '../../../src/middleware/error.middleware';

const users = userRepository as jest.Mocked<typeof userRepository>;
const audit = auditRepository as jest.Mocked<typeof auditRepository>;
const reader = readSafetyText as jest.MockedFunction<typeof readSafetyText>;

const ROLES: Record<string, string> = { a1: 'analyst', o1: 'owner', ad1: 'admin', u1: 'user' };

beforeEach(() => {
  jest.clearAllMocks();
  verifyIdToken.mockImplementation(async (token: string) => {
    if (token === 'expired') throw Object.assign(new Error('expired'), { code: 'auth/id-token-expired' });
    const uid = token.replace(/^tok-/, '');
    if (!ROLES[uid]) throw new Error('bad token');
    return { uid, email: `${uid}@example.org`, email_verified: true, firebase: { sign_in_provider: 'google.com' } };
  });
  users.getById.mockImplementation(async (uid: string) => ({ role: ROLES[uid] }) as never);
});

const BASE = '/v1/admin/analytics';
// Each test uses its own client IP so one test's per-IP limits do not affect another.
let ipCounter = 1;
const nextIp = () => `10.0.0.${ipCounter++}`;

describe('GET /me', () => {
  it('checks the token with the revocation check on and answers the role', async () => {
    const res = await request(app).get(`${BASE}/me`).set('X-Forwarded-For', nextIp()).set('Authorization', 'Bearer tok-a1');
    expect(res.status).toBe(200);
    expect(verifyIdToken).toHaveBeenCalledWith('tok-a1', true);
    expect(res.body.data).toEqual({ uid: 'a1', email: 'a1@example.org', role: 'analyst', canRevealText: false });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('owner can read text', async () => {
    const res = await request(app).get(`${BASE}/me`).set('X-Forwarded-For', nextIp()).set('Authorization', 'Bearer tok-o1');
    expect(res.body.data.canRevealText).toBe(true);
  });

  it('401 without a token, with an expired token, and with the admin key', async () => {
    const ip = nextIp();
    expect((await request(app).get(`${BASE}/me`).set('X-Forwarded-For', ip)).status).toBe(401);
    expect((await request(app).get(`${BASE}/me`).set('X-Forwarded-For', ip).set('Authorization', 'Bearer expired')).status).toBe(401);
    expect((await request(app).get(`${BASE}/me`).set('X-Forwarded-For', ip).set('X-Admin-Key', 'x'.repeat(40))).status).toBe(401);
  });

  it('403 for a signed-in user without a staff role', async () => {
    const res = await request(app).get(`${BASE}/me`).set('X-Forwarded-For', nextIp()).set('Authorization', 'Bearer tok-u1');
    expect(res.status).toBe(403);
  });

  it('a 403 (wrong role) does not use up the failed sign-in budget', async () => {
    const ip = nextIp();
    for (let i = 0; i < 12; i++) {
      expect((await request(app).get(`${BASE}/me`).set('X-Forwarded-For', ip).set('Authorization', 'Bearer tok-u1')).status).toBe(403);
    }
    expect((await request(app).get(`${BASE}/me`).set('X-Forwarded-For', ip).set('Authorization', 'Bearer tok-o1')).status).toBe(200);
  });

  it('caps failed sign-ins per IP at 10 a minute', async () => {
    const ip = nextIp();
    for (let i = 0; i < 10; i++) {
      expect((await request(app).get(`${BASE}/me`).set('X-Forwarded-For', ip).set('Authorization', 'Bearer nope')).status).toBe(401);
    }
    const res = await request(app).get(`${BASE}/me`).set('X-Forwarded-For', ip).set('Authorization', 'Bearer tok-o1');
    expect(res.status).toBe(429);
  });
});

describe('POST /users/:uid/texts/:requestId/reveal', () => {
  const url = `${BASE}/users/u9/texts/req_12345678/reveal`;
  const reason = 'Support ticket 4411: user reports a wrong fix';

  it('analyst is refused before anything is logged or read', async () => {
    const res = await request(app).post(url).set('X-Forwarded-For', nextIp()).set('Authorization', 'Bearer tok-a1').send({ reason });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ROLE_REQUIRED');
    expect(audit.recordOrThrow).not.toHaveBeenCalled();
    expect(reader).not.toHaveBeenCalled();
  });

  it('needs a reason of 10+ characters and a sane request id', async () => {
    const ip = nextIp();
    const short = await request(app).post(url).set('X-Forwarded-For', ip).set('Authorization', 'Bearer tok-o1').send({ reason: 'because' });
    expect(short.status).toBe(422);
    const none = await request(app).post(url).set('X-Forwarded-For', ip).set('Authorization', 'Bearer tok-o1').send({});
    expect(none.status).toBe(422);
    const badId = await request(app)
      .post(`${BASE}/users/u9/texts/${encodeURIComponent("x' OR 1=1 --")}/reveal`)
      .set('X-Forwarded-For', ip)
      .set('Authorization', 'Bearer tok-o1')
      .send({ reason });
    expect(badId.status).toBe(422);
    expect(reader).not.toHaveBeenCalled();
  });

  it('writes the audit entry first, then reads (stub: 501 until the text store is live)', async () => {
    const order: string[] = [];
    audit.recordOrThrow.mockImplementation(async () => void order.push('audit'));
    reader.mockImplementation(async () => {
      order.push('read');
      throw new AppError('TEXT_STORE_NOT_READY', 'not yet', 501);
    });
    const res = await request(app).post(url).set('X-Forwarded-For', nextIp()).set('Authorization', 'Bearer tok-ad1').send({ reason });
    expect(res.status).toBe(501);
    expect(res.body.error.code).toBe('TEXT_STORE_NOT_READY');
    expect(order).toEqual(['audit', 'read']);
    expect(audit.recordOrThrow).toHaveBeenCalledWith(
      expect.objectContaining({ actor: 'ad1', action: 'safety_text.read', targetType: 'safety_text', targetId: 'req_12345678', reason }),
    );
    expect(reader).toHaveBeenCalledWith({ uid: 'u9', requestId: 'req_12345678', actorUid: 'ad1', reason });
  });

  it('refuses to read when the audit log cannot be written', async () => {
    audit.recordOrThrow.mockRejectedValue(new Error('firestore down'));
    const res = await request(app).post(url).set('X-Forwarded-For', nextIp()).set('Authorization', 'Bearer tok-o1').send({ reason });
    expect(res.status).toBe(503);
    expect(reader).not.toHaveBeenCalled();
  });

  it('returns the text when the store has it', async () => {
    audit.recordOrThrow.mockResolvedValue(undefined);
    reader.mockResolvedValue({ requestId: 'req_12345678', ts: '2026-11-27T00:00:00Z', input: 'a', output: 'b', fixes: [], accessLogId: 'log1' });
    const res = await request(app).post(url).set('X-Forwarded-For', nextIp()).set('Authorization', 'Bearer tok-o1').send({ reason });
    expect(res.status).toBe(200);
    expect(res.body.data.input).toBe('a');
  });
});

describe('CORS', () => {
  const saved = { origins: env.ANALYTICS_DASHBOARD_ORIGINS, nodeEnv: env.NODE_ENV };
  afterEach(() => {
    env.ANALYTICS_DASHBOARD_ORIGINS = saved.origins;
    env.NODE_ENV = saved.nodeEnv;
  });

  it('allows only the configured dashboard origins in production, never *', () => {
    expect(isAllowedAnalyticsOrigin('https://dash.example.org', 'https://dash.example.org', 'production')).toBe(true);
    expect(isAllowedAnalyticsOrigin('https://yigly.app', 'https://dash.example.org', 'production')).toBe(false);
    expect(isAllowedAnalyticsOrigin('https://evil.example', '*', 'production')).toBe(false);
    expect(isAllowedAnalyticsOrigin('http://localhost:5173', '', 'production')).toBe(false);
    expect(isAllowedAnalyticsOrigin('http://localhost:5173', '', 'development')).toBe(true);
  });

  it('the dashboard origin gets CORS on the analytics API; the website origin does not', async () => {
    env.ANALYTICS_DASHBOARD_ORIGINS = 'https://dash.example.org';
    env.NODE_ENV = 'production';
    const preflight = (path: string, origin: string) =>
      request(app).options(path).set('Origin', origin).set('Access-Control-Request-Method', 'GET');

    const site = env.CORS_ORIGINS.split(',')[0].trim();
    expect((await preflight(`${BASE}/me`, 'https://dash.example.org')).headers['access-control-allow-origin']).toBe(
      'https://dash.example.org',
    );
    expect((await preflight(`${BASE}/me`, site)).headers['access-control-allow-origin']).toBeUndefined();
    // Express routes ignore case; the CORS check must not be bypassed with /V1/ADMIN/…
    expect((await preflight('/V1/Admin/Analytics/me', site)).headers['access-control-allow-origin']).toBeUndefined();
    // The website keeps CORS on the normal API, and the dashboard does not get it there.
    expect((await preflight('/v1/grammar/check', site)).headers['access-control-allow-origin']).toBe(site);
    expect((await preflight('/v1/grammar/check', 'https://dash.example.org')).headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('user drill-down through the app', () => {
  it('is mounted behind staff sign-in: 401 without a token, 403 for a non-staff user', async () => {
    const ip = nextIp();
    expect((await request(app).post(`${BASE}/users/search`).set('X-Forwarded-For', ip).send({ q: '' })).status).toBe(401);
    const user = await request(app).get(`${BASE}/users/u9`).set('X-Forwarded-For', ip).set('Authorization', 'Bearer tok-u1');
    expect(user.status).toBe(403);
  });

  it('staff reach the routes (503 here: no BigQuery in tests), body and query still validated first', async () => {
    const ip = nextIp();
    const search = await request(app).post(`${BASE}/users/search`).set('X-Forwarded-For', ip).set('Authorization', 'Bearer tok-a1').send({ q: 'pema@' });
    expect(search.status).toBe(503);
    expect(search.body.error.code).toBe('ANALYTICS_UNAVAILABLE');
    const bad = await request(app).post(`${BASE}/users/search`).set('X-Forwarded-For', ip).set('Authorization', 'Bearer tok-a1').send({ q: 1 });
    expect(bad.status).toBe(422);
    const timeline = await request(app).get(`${BASE}/users/u9/timeline?cursor=nope`).set('X-Forwarded-For', ip).set('Authorization', 'Bearer tok-o1');
    expect(timeline.status).toBe(422);
  });
});

describe('where visitors come from through the app', () => {
  it('is staff only: 401 without a token or with the admin key, 403 for a signed-in non-staff user', async () => {
    const ip = nextIp();
    expect((await request(app).get(`${BASE}/visit-sources`).set('X-Forwarded-For', ip)).status).toBe(401);
    expect((await request(app).get(`${BASE}/visit-sources`).set('X-Forwarded-For', ip).set('X-Admin-Key', 'x'.repeat(40))).status).toBe(401);
    const user = await request(app).get(`${BASE}/visit-sources?days=7`).set('X-Forwarded-For', ip).set('Authorization', 'Bearer tok-u1');
    expect(user.status).toBe(403);
  });

  it('staff reach it (503 here: no BigQuery in tests); a bad channel is refused first', async () => {
    const ip = nextIp();
    const ok = await request(app).get(`${BASE}/visit-sources?days=28&channel=search`).set('X-Forwarded-For', ip).set('Authorization', 'Bearer tok-a1');
    expect(ok.status).toBe(503);
    expect(ok.body.error.code).toBe('ANALYTICS_UNAVAILABLE');
    const bad = await request(app).get(`${BASE}/visit-sources?channel=search%27%20OR%201%3D1`).set('X-Forwarded-For', ip).set('Authorization', 'Bearer tok-a1');
    expect(bad.status).toBe(422);
  });
});
