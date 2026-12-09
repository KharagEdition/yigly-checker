/**
 * Safety records: the queue, one `safety.requests` row per tracked call (with raw IP and a text
 * hash, never the text), consent snapshot per user, the new analytics.events columns and their
 * consent rule, sign-in rows and sign-up context, and erasure. Sinks are fakes; nothing calls
 * BigQuery or Firebase.
 */
const mockGetAccess = jest.fn();
const mockGetProfile = jest.fn();
const mockVerify = jest.fn();
const store = new Map<string, Record<string, unknown>>();

jest.mock('../../src/config/firebase', () => ({
  firebaseAuth: { verifyIdToken: (...a: unknown[]) => mockVerify(...a) },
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
jest.mock('../../src/repositories/blocklist.repository', () => ({ blocklistRepository: { isBlocked: async () => false } }));
jest.mock('../../src/services/access.service', () => ({
  accessService: { getAccess: (...a: unknown[]) => mockGetAccess(...a), invalidate: jest.fn(), invalidateAll: jest.fn() },
}));
jest.mock('../../src/repositories/profile.repository', () => ({
  profileRepository: { get: (...a: unknown[]) => mockGetProfile(...a) },
}));

import express from 'express';
import rateLimit from 'express-rate-limit';
import request from 'supertest';
import { Reader, type CityResponse, type AsnResponse } from 'maxmind';
import { buildMmdb } from '../helpers/mmdb-writer';
import { safety, type SafetySink, type SafetyRequestRow, type SafetySigninRow } from '../../src/safety/safety.service';
import { safetyRequests } from '../../src/middleware/safety.middleware';
import { analytics, type EventRow } from '../../src/analytics/analytics.service';
import { apiRequestEvents } from '../../src/middleware/analytics.middleware';
import eventsRouter from '../../src/modules/events/events.router';
import { errorMiddleware } from '../../src/middleware/error.middleware';
import { geo } from '../../src/safety/geo';
import { safetyHash } from '../../src/safety/hash';
import { _clearSafetyUserSnapshotCache } from '../../src/safety/user-snapshot';
import { _clearEventUserContextCache } from '../../src/analytics/user-context';
import { authService } from '../../src/modules/auth/auth.service';
import { requestContext } from '../../src/safety/request-context';
import { createTokenPair } from '../../src/utils/jwt';

const written: { requests: SafetyRequestRow[]; signins: SafetySigninRow[]; texts: unknown[] } = { requests: [], signins: [], texts: [] };
const fakeSink: SafetySink & { eraseUser: jest.Mock } = {
  write: jest.fn(async (table, rows) => void (written[table] as unknown[]).push(...rows)),
  eraseUser: jest.fn(async () => undefined),
};
const events: EventRow[] = [];
const fakeAnalyticsSink = { write: jest.fn(async (rows: EventRow[]) => void events.push(...rows)) };

const bearer = (uid = 'u1') => `Bearer ${createTokenPair({ uid, email: 'a@b.c', name: 'A', picture: '' }).accessToken}`;
const SECRET_TEXT = 'my private sentence that must never be stored in clear';

function app() {
  const a = express();
  a.set('trust proxy', 1);
  a.use(express.json());
  a.use(safetyRequests);
  a.use('/v1/grammar/limited', rateLimit({ windowMs: 60_000, limit: 0, standardHeaders: false, legacyHeaders: false }));
  a.use(apiRequestEvents);
  a.use('/v1/events', eventsRouter);
  a.post('/v1/grammar/check', (req, res) => {
    req.user = { uid: 'u1', email: '', name: '', picture: '' };
    res.status(200).json({ success: true, data: { corrected: 'x', meta: { model: 'gemini-x', provider: 'gemini' } } });
  });
  a.post('/v1/grammar/limited', (_req, res) => void res.json({ ok: true }));
  a.post('/v1/documents', (_req, res) => void res.json({ ok: true }));
  a.use(errorMiddleware);
  return a;
}

async function settle(): Promise<void> {
  await new Promise((r) => setTimeout(r, 20));
  await safety.flush();
  await analytics.flush();
}

beforeAll(() => {
  geo._setForTests({
    location: new Reader<CityResponse>(
      buildMmdb('DBIP-City-Lite', [
        ['81.2.69.0/24', { country: { iso_code: 'GB' }, subdivisions: [{ names: { en: 'England' } }], city: { names: { en: 'London' } } }],
      ]),
    ),
    asn: new Reader<AsnResponse>(buildMmdb('DBIP-ASN-Lite', [['81.2.69.0/24', { autonomous_system_number: 16509, autonomous_system_organization: 'Amazon' }]])),
  });
});
afterAll(() => {
  geo._setForTests(null);
  safety._setSinkForTests(null);
  analytics._setSinkForTests(null);
});

beforeEach(() => {
  written.requests.length = 0;
  written.signins.length = 0;
  events.length = 0;
  store.clear();
  jest.clearAllMocks();
  _clearSafetyUserSnapshotCache();
  _clearEventUserContextCache();
  safety._setSinkForTests(fakeSink);
  analytics._setSinkForTests(fakeAnalyticsSink);
  mockGetAccess.mockResolvedValue({ role: 'user', tier: 'free', groupId: null });
  mockGetProfile.mockResolvedValue({ ageGroup: '25_34', consent: { analytics: true, research: true } });
});

describe('safety service', () => {
  it('keeps nothing without a sink', async () => {
    safety._setSinkForTests(null);
    expect(safety.enabled()).toBe(false);
    await request(app()).post('/v1/grammar/check').send({ text: SECRET_TEXT });
    await settle();
    expect(written.requests).toHaveLength(0);
  });

  it('logs and drops a failed write without throwing', async () => {
    safety._setSinkForTests({ write: jest.fn().mockRejectedValue(new Error('down')), eraseUser: jest.fn() });
    safety.record('signins', { signin_id: 's', ts: '', uid: 'u', kind: 'login' } as SafetySigninRow);
    await expect(safety.flush()).resolves.toBeUndefined();
    expect(safety._queueLengthForTests('signins')).toBe(0);
  });

  it('erasure drops the queued rows of the user and asks the sink to delete stored ones', async () => {
    safety.record('signins', { signin_id: 'a', uid: 'gone' } as SafetySigninRow);
    safety.record('signins', { signin_id: 'b', uid: 'stays' } as SafetySigninRow);
    await safety.eraseUser('gone');
    expect(fakeSink.eraseUser).toHaveBeenCalledWith('gone');
    await safety.flush();
    expect(written.signins.map((r) => r.signin_id)).toEqual(['b']);
  });
});

describe('safety.requests rows', () => {
  it('records IP, location, network and a text hash, never the text', async () => {
    await request(app())
      .post('/v1/grammar/check')
      .set('X-Forwarded-For', '81.2.69.10')
      .set('User-Agent', 'curl/8.5.0')
      .set('X-Client-Platform', 'web')
      .set('X-Client-Version', '1.2.0')
      .send({ text: SECRET_TEXT, language: 'en' });
    await settle();
    expect(written.requests).toHaveLength(1);
    const row = written.requests[0];
    expect(row).toMatchObject({
      uid: 'u1',
      ip: '81.2.69.10',
      ip_hash: safetyHash('ip', '81.2.69.10'),
      ip_country: 'GB',
      ip_city: 'London',
      asn: 16509,
      is_datacenter: true,
      user_agent: 'curl/8.5.0',
      platform: 'web',
      app_version: '1.2.0',
      method: 'POST',
      endpoint: '/v1/grammar/check',
      status: 200,
      text_chars: SECRET_TEXT.length,
      text_hash: safetyHash('text', SECRET_TEXT),
      language: 'en',
      model: 'gemini-x',
      provider: 'gemini',
      consent_analytics: true,
      consent_research: true,
      age_group: '25_34',
    });
    expect(JSON.stringify(written.requests)).not.toContain('private sentence');
  });

  it('records refused calls too (429 from the rate limiter)', async () => {
    await request(app()).post('/v1/grammar/limited').send({ text: 'x' });
    await settle();
    expect(written.requests[0]).toMatchObject({ endpoint: '/v1/grammar/limited', status: 429 });
  });

  it('records everyone, including users without analytics consent and under-18s', async () => {
    mockGetProfile.mockResolvedValue({ ageGroup: 'under_18', consent: { analytics: false, research: true } });
    await request(app()).post('/v1/grammar/check').set('X-Forwarded-For', '81.2.69.10').send({ text: 'hi' });
    await settle();
    expect(written.requests[0]).toMatchObject({ uid: 'u1', ip: '81.2.69.10', consent_analytics: false, age_group: 'under_18' });
  });

  it('takes the uid from the Bearer token and the anon id from an event batch', async () => {
    await request(app())
      .post('/v1/events')
      .set('Authorization', bearer('u9'))
      .send({ platform: 'android', anonId: 'anon-1', appVersion: '3.0.0', events: [{ event: 'app_opened' }] });
    await settle();
    expect(written.requests[0]).toMatchObject({ uid: 'u9', anon_id: 'anon-1', platform: 'android', app_version: '3.0.0', status: 202 });
  });

  it('ignores routes outside the tracked list', async () => {
    await request(app()).post('/v1/documents').send({ text: 'x' });
    await settle();
    expect(written.requests).toHaveLength(0);
  });
});

describe('analytics.events context columns', () => {
  it('api_request gets country, region, city, time zone, server region and UA family — never the IP', async () => {
    await request(app())
      .post('/v1/grammar/check')
      .set('X-Forwarded-For', '81.2.69.10')
      .set('User-Agent', 'curl/8.5.0')
      .set('X-Client-TZ', 'Europe/London')
      .send({ text: 'hi' });
    await settle();
    const e = events.find((r) => r.event === 'api_request')!;
    expect(e).toMatchObject({ ip_country: 'GB', ip_region: 'England', ip_city: 'London', client_tz: 'Europe/London', user_agent_family: 'curl' });
    expect(e.server_region).toBeTruthy();
    expect(JSON.stringify(e)).not.toContain('81.2.69.10');
  });

  it('without consent (under-18): keeps country, drops region and city', async () => {
    mockGetProfile.mockResolvedValue({ ageGroup: 'under_18', consent: { analytics: true } });
    await request(app()).post('/v1/grammar/check').set('X-Forwarded-For', '81.2.69.10').send({ text: 'hi' });
    await settle();
    const e = events.find((r) => r.event === 'api_request')!;
    expect(e).toMatchObject({ user_id: null, ip_country: 'GB', ip_region: null, ip_city: null });
  });

  // Signed-out visitors follow the existing rule for anon_id: linkable fields are kept (no user to ask).
  it('client events take clientTz from the batch', async () => {
    await request(app())
      .post('/v1/events')
      .set('X-Forwarded-For', '81.2.69.10')
      .send({ platform: 'web', clientTz: 'Asia/Kolkata', events: [{ event: 'app_opened' }] });
    await settle();
    expect(events[0]).toMatchObject({ event: 'app_opened', client_tz: 'Asia/Kolkata', ip_country: 'GB', ip_city: 'London' });
  });
});

describe('sign-in records', () => {
  function ctxFor(headers: Record<string, string>) {
    const req = { ip: '81.2.69.10', headers } as unknown as express.Request;
    return requestContext(req);
  }

  it('sign-up writes a signins row and stores platform, version and IP country on the new user', async () => {
    mockVerify.mockResolvedValue({ uid: 'n1', email: 'n@x.org', email_verified: true, firebase: { sign_in_provider: 'google.com' } });
    await authService.login(
      { firebaseToken: 't', platform: 'android', appVersion: '3.1.0' },
      { context: ctxFor({ 'user-agent': 'okhttp/4.12.0' }), requestId: 'req-1' },
    );
    await settle();
    expect(store.get('n1')).toMatchObject({ signupPlatform: 'android', signupAppVersion: '3.1.0', signupIpCountry: 'GB' });
    expect(store.get('n1')).not.toHaveProperty('signupIp');
    expect(written.signins[0]).toMatchObject({
      uid: 'n1',
      kind: 'signup',
      provider: 'google.com',
      request_id: 'req-1',
      ip: '81.2.69.10',
      ip_country: 'GB',
      asn: 16509,
      user_agent: 'okhttp/4.12.0',
      platform: 'android',
      app_version: '3.1.0',
    });
    expect(events.find((e) => e.event === 'user_signed_up')).toMatchObject({ ip_country: 'GB', user_agent_family: 'android_app' });
  });

  it('a later login is kind=login and never changes the sign-up context', async () => {
    mockVerify.mockResolvedValue({ uid: 'n2', email: 'n@x.org', email_verified: true, firebase: { sign_in_provider: 'google.com' } });
    await authService.login({ firebaseToken: 't', platform: 'web' }, { context: ctxFor({}), requestId: null });
    await authService.login({ firebaseToken: 't', platform: 'ios', appVersion: '9.9.9' }, { context: ctxFor({}), requestId: null });
    await settle();
    expect(store.get('n2')).toMatchObject({ signupPlatform: 'web' });
    expect(store.get('n2')).not.toHaveProperty('signupAppVersion');
    expect(written.signins.map((r) => r.kind)).toEqual(['signup', 'login']);
  });

  it('ignores an invalid platform or version in the login body', async () => {
    mockVerify.mockResolvedValue({ uid: 'n3', email: 'n@x.org', email_verified: true, firebase: { sign_in_provider: 'password' } });
    await authService.login({ firebaseToken: 't', platform: 'server', appVersion: 'x y' }, { context: ctxFor({}), requestId: null });
    await settle();
    expect(store.get('n3')).not.toHaveProperty('signupPlatform');
    expect(written.signins[0]).toMatchObject({ platform: null, app_version: null });
  });

  // Regression: "new account" was guessed from createdAt === lastSeenAt, so a second login in the
  // same millisecond as the sign-up was recorded as another sign-up (the flaky test above).
  it('a login in the same millisecond as the sign-up is still kind=login', async () => {
    mockVerify.mockResolvedValue({ uid: 'n4', email: 'n@x.org', email_verified: true, firebase: { sign_in_provider: 'google.com' } });
    const now = jest.spyOn(Date, 'now').mockReturnValue(Date.UTC(2026, 10, 30, 12, 0, 0));
    try {
      await authService.login({ firebaseToken: 't', platform: 'web' }, { context: ctxFor({}), requestId: null });
      await authService.login({ firebaseToken: 't', platform: 'ios' }, { context: ctxFor({}), requestId: null });
    } finally {
      now.mockRestore();
    }
    await settle();
    expect(written.signins.map((r) => r.kind)).toEqual(['signup', 'login']);
    expect(events.filter((e) => e.event === 'user_signed_up')).toHaveLength(1);
  });

  // Regression: two logins at the same moment (web and app) both saw no user doc, both wrote it
  // with set() and both were sign-ups; the second overwrote the first one's sign-up context.
  it('two simultaneous first logins give exactly one sign-up and keep its context', async () => {
    mockVerify.mockResolvedValue({ uid: 'n5', email: 'n@x.org', email_verified: true, firebase: { sign_in_provider: 'google.com' } });
    await Promise.all([
      authService.login({ firebaseToken: 't', platform: 'web', appVersion: '1.0.0' }, { context: ctxFor({}), requestId: 'a' }),
      authService.login({ firebaseToken: 't', platform: 'android', appVersion: '2.0.0' }, { context: ctxFor({}), requestId: 'b' }),
    ]);
    await settle();
    const kinds = written.signins.map((r) => r.kind).sort();
    expect(kinds).toEqual(['login', 'signup']);
    const signup = written.signins.find((r) => r.kind === 'signup')!;
    expect(store.get('n5')).toMatchObject({ signupPlatform: signup.platform, signupAppVersion: signup.app_version });
    expect(events.filter((e) => e.event === 'user_signed_up')).toHaveLength(1);
  });
});
