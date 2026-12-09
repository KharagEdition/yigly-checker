// Security audit 2026-11-04, BE-4 + BE-25 variant: the /admin failed-request limiter (BE-4) kept its
// count in process memory, so a dyno restart or deploy reset the cap on admin-key guesses. Regression
// test: it now counts in Redis when connected (a "restart" is simulated by loading the router again),
// and requests with the right key still don't use up the count (express-rate-limit's
// skipSuccessfulRequests takes the hit back through the store).
//
// Redis is a fake that implements the counter script's INCR + PEXPIRE + PTTL, and DECR.

const mockStore = new Map<string, { count: number; expiresAt: number }>();
const mockRedis = {
  eval: jest.fn(async (_script: string, { keys, arguments: args }: { keys: string[]; arguments: string[] }) => {
    const now = Date.now();
    let e = mockStore.get(keys[0]);
    if (!e || e.expiresAt <= now) {
      e = { count: 0, expiresAt: now + Number(args[0]) };
      mockStore.set(keys[0], e);
    }
    e.count++;
    return [e.count, e.expiresAt - now];
  }),
  decr: jest.fn(async (key: string) => {
    const e = mockStore.get(key);
    if (e) e.count--;
  }),
  del: jest.fn(async (key: string) => void mockStore.delete(key)),
};
jest.mock('../../../src/utils/cache', () => ({ readyClient: () => mockRedis }));

jest.mock('../../../src/config/firebase', () => ({
  firestoreDb: { collection: jest.fn() },
  firebaseAuth: {},
  firebaseMessaging: {},
}));
jest.mock('../../../src/repositories/config.repository', () => ({
  configRepository: { get: jest.fn().mockResolvedValue({ version: 1 }) },
}));

import express, { type Router } from 'express';
import request from 'supertest';

const SECRET = 'audit-test-admin-secret-that-is-long-enough';
const ROUTER = '../../../src/modules/admin/admin.router';
type AdminModule = { default: Router; ADMIN_FAILED_REQUESTS_PER_MINUTE: number };

/** Load the admin router again with fresh in-memory state, as a restarted dyno would. */
function freshDyno() {
  let mod: AdminModule | undefined;
  let errorMiddleware: express.ErrorRequestHandler | undefined;
  // Same registry for both, so the error handler recognises the router's AppError.
  jest.isolateModules(() => {
    mod = jest.requireActual(ROUTER) as AdminModule;
    ({ errorMiddleware } = jest.requireActual('../../../src/middleware/error.middleware'));
  });
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json());
  app.use('/admin', mod!.default);
  app.use(errorMiddleware!);
  return { app, limit: mod!.ADMIN_FAILED_REQUESTS_PER_MINUTE };
}

const original = process.env.ADMIN_SECRET;
beforeAll(() => {
  process.env.ADMIN_SECRET = SECRET;
});
afterAll(() => {
  if (original === undefined) delete process.env.ADMIN_SECRET;
  else process.env.ADMIN_SECRET = original;
});
beforeEach(() => mockStore.clear());

describe('BE-4/BE-25: the /admin guess limit survives a restart', () => {
  it('wrong-key guesses used up before a restart are still refused after it', async () => {
    const before = freshDyno();
    for (let i = 0; i < before.limit; i++) {
      const res = await request(before.app).get('/admin/config').set('X-Forwarded-For', '10.0.0.1').set('X-Admin-Key', `guess-${i}`);
      expect(res.status).toBe(401);
    }

    const after = freshDyno();
    const res = await request(after.app).get('/admin/config').set('X-Forwarded-For', '10.0.0.1').set('X-Admin-Key', 'one-more');
    expect(res.status).toBe(429);
  });

  it('requests with the right key still do not use up the count', async () => {
    const { app, limit } = freshDyno();
    for (let i = 0; i < limit + 5; i++) {
      const res = await request(app).get('/admin/config').set('X-Forwarded-For', '10.0.0.2').set('X-Admin-Key', SECRET);
      expect(res.status).toBe(200);
    }
    expect(mockRedis.decr).toHaveBeenCalled();
  });
});
