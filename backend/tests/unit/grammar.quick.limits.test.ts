/**
 * POST /v1/grammar/quick with the real router, the real sign-in and the real rate limiters (counted in
 * memory: no Redis). The limits are made small here. The controllers are fakes: this file is about
 * which middleware guards the route, not about the answers (grammar.quick.route.test.ts). No network.
 */

jest.mock('../../src/config/env', () => {
  const actual = jest.requireActual('../../src/config/env');
  return { env: { ...actual.env, USER_RATE_LIMIT_MAX: '2', QUICK_RATE_LIMIT_MAX: '3' } };
});
jest.mock('../../src/utils/cache', () => ({ readyClient: () => null }));
jest.mock('../../src/config/firebase', () => ({ firestoreDb: { collection: jest.fn() }, firebaseAuth: {}, firebaseMessaging: {} }));
jest.mock('../../src/middleware/blocklist.middleware', () => ({
  blocklistMiddleware: (_req: unknown, _res: unknown, next: () => void) => next(),
}));
jest.mock('../../src/services/access.service', () => ({
  accessService: { getAccess: async () => ({ plan: 'premium', words: { period: 'month', words: null, maxChars: null } }) },
}));
jest.mock('../../src/middleware/word-quota.middleware', () => {
  const actual = jest.requireActual('../../src/middleware/word-quota.middleware');
  return { ...actual, wordQuota: () => (_req: unknown, _res: unknown, next: () => void) => next() };
});
const mockAnalyze = jest.fn();
const mockQuick = jest.fn();
jest.mock('../../src/modules/grammar/grammar-v2.controller', () => ({
  grammarV2Controller: {
    analyze: (...a: unknown[]) => mockAnalyze(...a),
    quick: (...a: unknown[]) => mockQuick(...a),
  },
}));

import express from 'express';
import request from 'supertest';
import grammarRouter from '../../src/modules/grammar/grammar.router';
import { errorMiddleware } from '../../src/middleware/error.middleware';
import { sharedCounter } from '../../src/utils/shared-counter';
import { createTokenPair } from '../../src/utils/jwt';

const bearer = (uid: string) => `Bearer ${createTokenPair({ uid, email: 'a@b.c', name: 'A', picture: '' }).accessToken}`;

function makeApp() {
  const app = express();
  app.use(express.json());
  app.use('/v1/grammar', grammarRouter);
  app.use(errorMiddleware);
  return app;
}

const ok = (_req: unknown, res: { status: (n: number) => { json: (b: unknown) => void } }) => res.status(200).json({ success: true });

beforeEach(() => {
  sharedCounter.clearMemory();
  mockAnalyze.mockImplementation(ok);
  mockQuick.mockImplementation(ok);
});

describe('POST /v1/grammar/quick guards', () => {
  it('no sign-in: 401 and the rules never run', async () => {
    const res = await request(makeApp()).post('/v1/grammar/quick').send({ text: 'I ate a apple.' });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_TOKEN');
    expect(mockQuick).not.toHaveBeenCalled();
  });

  it('a bad token: 401', async () => {
    const res = await request(makeApp()).post('/v1/grammar/quick').set('Authorization', 'Bearer nope').send({ text: 'Hi there.' });
    expect(res.status).toBe(401);
    expect(mockQuick).not.toHaveBeenCalled();
  });

  it('has its own limit (QUICK_RATE_LIMIT_MAX), and using it up does not block /check-v2', async () => {
    const app = makeApp();
    const auth = bearer('u-quick');
    const quick = [];
    for (let i = 0; i < 4; i++) quick.push((await request(app).post('/v1/grammar/quick').set('Authorization', auth).send({ text: 'Hello there.' })).status);
    expect(quick).toEqual([200, 200, 200, 429]);

    // The paid check still has its whole bucket (USER_RATE_LIMIT_MAX = 2 here).
    const full = [];
    for (let i = 0; i < 3; i++) full.push((await request(app).post('/v1/grammar/check-v2').set('Authorization', auth).send({ text: 'Hello there.' })).status);
    expect(full).toEqual([200, 200, 429]);
  });

  it('using up /check-v2 does not block /quick either', async () => {
    const app = makeApp();
    const auth = bearer('u-full');
    for (let i = 0; i < 3; i++) await request(app).post('/v1/grammar/check-v2').set('Authorization', auth).send({ text: 'Hello there.' });
    const res = await request(app).post('/v1/grammar/quick').set('Authorization', auth).send({ text: 'Hello there.' });
    expect(res.status).toBe(200);
  });

  it('counts per user: another account has its own quick bucket', async () => {
    const app = makeApp();
    for (let i = 0; i < 3; i++) await request(app).post('/v1/grammar/quick').set('Authorization', bearer('u-a')).send({ text: 'Hello there.' });
    const res = await request(app).post('/v1/grammar/quick').set('Authorization', bearer('u-b')).send({ text: 'Hello there.' });
    expect(res.status).toBe(200);
  });
});
