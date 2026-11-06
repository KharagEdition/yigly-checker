// Security audit 2026-11-04, BE-25: the rate limiters and the free-try counters lived in process
// memory, so every dyno restart or deploy reset them. Regression test for the fix: with Redis they
// count in Redis (a "restart" is simulated by loading the modules again), and without Redis, or
// when it fails, they fall back to memory.
//
// Redis is a fake that implements the counter script's INCR + PEXPIRE + PTTL.

const mockStore = new Map<string, { count: number; expiresAt: number }>();
let mockRedisUp = true;
let mockRedisThrows = false;
const mockRedis = {
  eval: jest.fn(async (_script: string, { keys, arguments: args }: { keys: string[]; arguments: string[] }) => {
    if (mockRedisThrows) throw new Error('connection reset');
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
jest.mock('../../../src/utils/cache', () => ({ readyClient: () => (mockRedisUp ? mockRedis : null) }));

jest.mock('../../../src/config/firebase', () => ({ firestoreDb: {}, firebaseAuth: {}, firebaseMessaging: {} }));
jest.mock('../../../src/modules/tone/tone.service', () => ({
  toneService: {
    adjust: jest.fn().mockResolvedValue({ original: 'hi', tone: 'formal', language: 'en', variations: ['Good day.'] }),
  },
}));

import express, { type RequestHandler, type Router } from 'express';
import request from 'supertest';
import { errorMiddleware } from '../../../src/middleware/error.middleware';

/** Load the module again with fresh in-memory state, as a restarted dyno would. */
function freshDyno<T>(path: string): T {
  let mod: T | undefined;
  jest.isolateModules(() => {
    mod = jest.requireActual(path) as T;
  });
  return mod!;
}

function limitedApp(limiter: RequestHandler) {
  const a = express();
  a.set('trust proxy', 1);
  a.post('/', limiter, (_req, res) => {
    res.status(200).end();
  });
  return a;
}

const RATE_LIMIT = '../../../src/middleware/rateLimit.middleware';
type RateLimitModule = typeof import('../../../src/middleware/rateLimit.middleware');

beforeEach(() => {
  mockStore.clear();
  mockRedisUp = true;
  mockRedisThrows = false;
  mockRedis.eval.mockClear();
});

describe('BE-25: rate limits survive a restart when Redis is up', () => {
  it('the SSE limiter (5 per window per IP) still refuses after a restart', async () => {
    const before = freshDyno<RateLimitModule>(RATE_LIMIT);
    for (let i = 0; i < 5; i++) {
      expect((await request(limitedApp(before.sseRateLimiter)).post('/').set('X-Forwarded-For', '10.0.0.1')).status).toBe(200);
    }
    const after = freshDyno<RateLimitModule>(RATE_LIMIT);
    expect((await request(limitedApp(after.sseRateLimiter)).post('/').set('X-Forwarded-For', '10.0.0.1')).status).toBe(429);
  });

  it('the free-try daily caps still refuse after a restart', async () => {
    process.env.TRY_DAILY_LIMIT_PER_IP = '2';
    try {
      const tryApp = (router: Router) => {
        const a = express();
        a.set('trust proxy', 1);
        a.use(express.json());
        a.use('/v1/try', router);
        a.use(errorMiddleware);
        return a;
      };
      const before = freshDyno<{ default: Router }>('../../../src/modules/try/try.router').default;
      for (let i = 0; i < 2; i++) {
        const r = await request(tryApp(before)).post('/v1/try/tone').set('X-Forwarded-For', '10.0.0.2').send({ text: 'hi' });
        expect(r.status).toBe(200);
      }
      const after = freshDyno<{ default: Router }>('../../../src/modules/try/try.router').default;
      const r = await request(tryApp(after)).post('/v1/try/tone').set('X-Forwarded-For', '10.0.0.2').send({ text: 'hi' });
      expect(r.status).toBe(429);
      expect(r.body.error.code).toBe('FREE_TRY_LIMIT');
      // Two counters per visit (per IP + site-wide), and Redis sees only hashed keys, never the IP.
      expect(mockStore.size).toBe(2);
      expect([...mockStore.keys()].every((k) => /^yigly:rl:[\w-]{32}$/.test(k))).toBe(true);
      expect([...mockStore.keys()].join()).not.toContain('10.0.0.2');
    } finally {
      delete process.env.TRY_DAILY_LIMIT_PER_IP;
    }
  });
});

describe('BE-25: falls back to memory without Redis', () => {
  it('still limits when Redis is not connected', async () => {
    mockRedisUp = false;
    const { sseRateLimiter } = freshDyno<RateLimitModule>(RATE_LIMIT);
    const app = limitedApp(sseRateLimiter);
    const codes = [];
    for (let i = 0; i < 6; i++) codes.push((await request(app).post('/').set('X-Forwarded-For', '10.0.0.3')).status);
    expect(codes).toEqual([200, 200, 200, 200, 200, 429]);
    expect(mockRedis.eval).not.toHaveBeenCalled();
  });

  it('still limits when a Redis command fails', async () => {
    mockRedisThrows = true;
    const { sseRateLimiter } = freshDyno<RateLimitModule>(RATE_LIMIT);
    const app = limitedApp(sseRateLimiter);
    const codes = [];
    for (let i = 0; i < 6; i++) codes.push((await request(app).post('/').set('X-Forwarded-For', '10.0.0.4')).status);
    expect(codes).toEqual([200, 200, 200, 200, 200, 429]);
  });
});
