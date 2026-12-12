// Security audit 2026-11-04: regression tests for BE-14 (placeholder secrets), BE-15 (CORS) and
// BE-18 (body and query parsing).

jest.mock('../../../src/config/firebase', () => ({
  firestoreDb: { collection: jest.fn() },
  firebaseAuth: {},
  firebaseMessaging: {},
}));

import { gzipSync } from 'zlib';
import request from 'supertest';
import app from '../../../src/app';
import { DEFAULT_CORS_ORIGINS, productionSecretProblems } from '../../../src/config/env';

const REAL = 'k3J9-vQ2x_Lw8RtY5nZpA7cE1fH4gM6s';

describe('BE-14: production refuses placeholder secrets', () => {
  it('the .env.example JWT_SECRET is refused', () => {
    expect(productionSecretProblems({ JWT_SECRET: 'your_jwt_secret_minimum_32_chars_here' })).toEqual([
      'JWT_SECRET is a placeholder value',
    ]);
  });

  it('the .env.example ADMIN_SECRET is refused', () => {
    expect(productionSecretProblems({ JWT_SECRET: REAL, ADMIN_SECRET: 'your_admin_secret_here' })).toEqual([
      'ADMIN_SECRET is a placeholder value',
    ]);
  });

  it('a secret of one repeated character is refused', () => {
    expect(productionSecretProblems({ JWT_SECRET: 'a'.repeat(40) })).toHaveLength(1);
  });

  it('real-looking secrets pass, and an unset ADMIN_SECRET is allowed', () => {
    expect(productionSecretProblems({ JWT_SECRET: REAL, ADMIN_SECRET: `${REAL}-admin` })).toEqual([]);
    expect(productionSecretProblems({ JWT_SECRET: REAL })).toEqual([]);
    expect(productionSecretProblems({ JWT_SECRET: REAL, ADMIN_SECRET: '' })).toEqual([]);
  });
});

describe('BE-15: CORS allows the website only, never X-Admin-Key', () => {
  const preflight = (origin: string, headers: string) =>
    request(app)
      .options('/v1/grammar/check')
      .set('Origin', origin)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', headers);

  it('the default list covers every domain the website is served on (yigly.app, www, old host)', () => {
    expect(DEFAULT_CORS_ORIGINS.split(',')).toEqual([
      'https://yigly.app',
      'https://www.yigly.app',
      'https://yiglychecker.kharagedition.com',
      'https://yiglychecker.com',
      'https://www.yiglychecker.com',
    ]);
  });

  it.each(['https://yigly.app', 'https://www.yigly.app', 'https://yiglychecker.kharagedition.com'])(
    'the website origin %s is allowed with Authorization and X-Request-ID',
    async (origin) => {
      const res = await preflight(origin, 'authorization,content-type,x-request-id');
      expect(res.headers['access-control-allow-origin']).toBe(origin);
      expect(res.headers['access-control-allow-headers']).toBe('Authorization,Content-Type,X-Request-ID,X-Client-Platform,X-Client-Version,X-Client-TZ,Idempotency-Key');
    },
  );

  it('look-alike hosts of yigly.app are refused', async () => {
    for (const origin of ['http://yigly.app', 'https://yigly.app.evil.example', 'https://evilyigly.app', 'https://yigly.app:8443']) {
      const res = await preflight(origin, 'authorization');
      expect(res.headers['access-control-allow-origin']).toBeUndefined();
    }
  });

  it('an unknown origin gets no Access-Control-Allow-Origin', async () => {
    const res = await preflight('https://evil.example', 'authorization');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('X-Admin-Key is not an allowed cross-origin header', async () => {
    const res = await preflight('https://yigly.app', 'x-admin-key');
    expect(String(res.headers['access-control-allow-headers']).toLowerCase()).not.toContain('x-admin-key');
  });

  it('a local dev server is allowed outside production', async () => {
    const res = await preflight('http://localhost:3001', 'authorization');
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:3001');
  });

  it('requests without an Origin (apps, Desktop, curl) still work', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
  });
});

describe('BE-18: only plain JSON bodies and flat query strings are parsed', () => {
  it('a gzip-encoded JSON body is refused with 415 before any route runs', async () => {
    const res = await request(app)
      .post('/v1/auth/login')
      .set('Content-Type', 'application/json')
      .set('Content-Encoding', 'gzip')
      .send(gzipSync(JSON.stringify({ idToken: 'x' })));
    expect(res.status).toBe(415);
    expect(res.body.error.code).toBe('INVALID_REQUEST_BODY');
  });

  it('malformed JSON is a 400, not a 500', async () => {
    const res = await request(app).post('/v1/auth/login').set('Content-Type', 'application/json').send('{"idToken":');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_REQUEST_BODY');
  });

  it('a form-encoded body is not parsed', async () => {
    const res = await request(app)
      .post('/v1/auth/login')
      .set('Content-Type', 'application/x-www-form-urlencoded')
      .send('idToken=x');
    // The login schema sees no body (422), not idToken=x.
    expect(res.status).toBe(422);
  });

  it('query strings use the simple parser (no qs nesting such as a[b]=c)', () => {
    expect(app.get('query parser')).toBe('simple');
  });
});
