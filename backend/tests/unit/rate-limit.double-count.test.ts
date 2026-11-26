// Regression: production logged ERR_ERL_DOUBLE_COUNT soon after each dyno start. express-rate-limit
// tells two stores apart by class name + `prefix` + client key, and SharedCounterStore had no
// `prefix`, so the API limiter and a second per-IP limiter on one request looked like one counter
// hit twice. The counts themselves were always separate (`api:<ip>`, `sse:<ip>`).

jest.mock('../../src/utils/cache', () => ({ readyClient: () => null }));

import express, { type RequestHandler } from 'express';
import rateLimit from 'express-rate-limit';
import request from 'supertest';
import { sharedCounter, SharedCounterStore } from '../../src/utils/shared-counter';

/** The library reports a failed validation once, through console.error or console.warn. */
let logged: jest.SpyInstance[];
const doubleCountReports = () =>
  logged.flatMap((spy) => spy.mock.calls).filter((args) => args.some((a: unknown) => String((a as Error)?.message ?? a).includes('more than once')));

beforeEach(() => {
  sharedCounter.clearMemory();
  logged = [jest.spyOn(console, 'error').mockImplementation(), jest.spyOn(console, 'warn').mockImplementation()];
});
afterEach(() => jest.restoreAllMocks());

// A fresh limiter each time: the library only validates a limiter's first request.
const limiter = (name: string, max: number) =>
  rateLimit({ windowMs: 60_000, max, store: new SharedCounterStore(name), standardHeaders: 'draft-7', legacyHeaders: false });

function app(...limiters: RequestHandler[]) {
  const a = express();
  a.post('/', ...limiters, (_req, res) => {
    res.status(200).end();
  });
  return a;
}

describe('two per-IP limiters on one request', () => {
  it('are not reported as a double count', async () => {
    const res = await request(app(limiter('api', 60), limiter('sse', 5))).post('/');
    expect(res.status).toBe(200);
    expect(doubleCountReports()).toEqual([]);
  });

  it('each count the request once, so neither limit is halved', async () => {
    const a = app(limiter('api', 60), limiter('sse', 5));
    const codes = [];
    for (let i = 0; i < 6; i++) codes.push((await request(a).post('/')).status);
    expect(codes).toEqual([200, 200, 200, 200, 200, 429]);
  });

  it('are still reported when the same counter really is hit twice', async () => {
    await request(app(limiter('api', 60), limiter('api', 60))).post('/');
    expect(doubleCountReports()).toHaveLength(1);
  });
});
