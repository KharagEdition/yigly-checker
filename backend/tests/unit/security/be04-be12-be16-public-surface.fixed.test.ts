// Security audit 2026-11-04: regression tests for BE-4, BE-12 and BE-16 (flipped copies of the audit's
// be04-be12-be16-public-surface.test.ts proofs, which asserted the vulnerable behaviour).

jest.mock('../../../src/config/firebase', () => ({
  firestoreDb: { collection: jest.fn() },
  firebaseAuth: {},
  firebaseMessaging: {},
}));
jest.mock('../../../src/repositories/config.repository', () => ({
  configRepository: { get: jest.fn().mockResolvedValue({ version: 1 }) },
}));

import request from 'supertest';
import app from '../../../src/app';
import { env } from '../../../src/config/env';
import { isValidAdminKey } from '../../../src/middleware/admin.middleware';
import { ADMIN_FAILED_REQUESTS_PER_MINUTE } from '../../../src/modules/admin/admin.router';

const SECRET = 'audit-test-admin-secret-that-is-long-enough';

describe('BE-4: /admin is rate limited and compares the key in constant time', () => {
  const original = env.ADMIN_SECRET;
  beforeAll(() => {
    env.ADMIN_SECRET = SECRET;
  });
  afterAll(() => {
    env.ADMIN_SECRET = original;
  });

  it('requests with the right key do not use up the limit', async () => {
    for (let i = 0; i < ADMIN_FAILED_REQUESTS_PER_MINUTE + 5; i++) {
      const res = await request(app).get('/admin/config').set('X-Admin-Key', SECRET);
      expect(res.status).toBe(200);
    }
  });

  it('the request after the limit of wrong-key guesses in a minute is 429', async () => {
    const statuses: number[] = [];
    for (let i = 0; i <= ADMIN_FAILED_REQUESTS_PER_MINUTE; i++) {
      const res = await request(app).get('/admin/config').set('X-Admin-Key', `guess-${i}`);
      statuses.push(res.status);
    }
    expect(statuses.slice(0, ADMIN_FAILED_REQUESTS_PER_MINUTE)).toEqual(Array(ADMIN_FAILED_REQUESTS_PER_MINUTE).fill(401));
    expect(statuses[ADMIN_FAILED_REQUESTS_PER_MINUTE]).toBe(429);
  });

  it('isValidAdminKey accepts only the exact secret', () => {
    expect(isValidAdminKey(SECRET, SECRET)).toBe(true);
    expect(isValidAdminKey(`${SECRET}x`, SECRET)).toBe(false);
    expect(isValidAdminKey(SECRET.slice(0, -1), SECRET)).toBe(false);
    expect(isValidAdminKey('', SECRET)).toBe(false);
    expect(isValidAdminKey(undefined, SECRET)).toBe(false);
    expect(isValidAdminKey([SECRET], SECRET)).toBe(false);
    expect(isValidAdminKey(SECRET, '')).toBe(false);
    expect(isValidAdminKey('', '')).toBe(false);
  });
});

describe('BE-12: X-Request-ID is validated', () => {
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

  it.each([
    ['10 000 characters', 'a'.repeat(10_000)],
    ['65 characters', 'a'.repeat(65)],
    ['too short', 'abc'],
    ['spaces and angle brackets', 'abc def <script>'],
    ['slashes and dots', '../../etc/passwd'],
  ])('a client id with %s is replaced by a server uuid', async (_label, id) => {
    const res = await request(app).get('/nope').set('X-Request-ID', id);
    expect(res.status).toBe(404);
    expect(res.headers['x-request-id']).toMatch(UUID);
    expect(res.body.error.request_id).toBe(res.headers['x-request-id']);
  });

  it('a client UUID is kept (web and apps send one per AI call)', async () => {
    const id = '3f2b9c1e-8d4a-4b6f-9e2d-7a1c5b8e0f34';
    const res = await request(app).get('/nope').set('X-Request-ID', id);
    expect(res.headers['x-request-id']).toBe(id);
  });
});

describe('BE-16: API docs are not public in production', () => {
  const original = env.NODE_ENV;
  afterEach(() => {
    env.NODE_ENV = original;
  });

  it('GET /docs.json and /docs are 404 when NODE_ENV=production', async () => {
    env.NODE_ENV = 'production';
    expect((await request(app).get('/docs.json')).status).toBe(404);
    expect((await request(app).get('/docs/')).status).toBe(404);
  });

  it('outside development the published spec has no /dev/token route', async () => {
    const res = await request(app).get('/docs.json');
    expect(res.status).toBe(200);
    expect(Object.keys(res.body.paths)).not.toContain('/dev/token');
  });

  it('/health shows only status, timestamp and version', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(Object.keys(res.body).sort()).toEqual(['status', 'timestamp', 'version']);
  });
});
