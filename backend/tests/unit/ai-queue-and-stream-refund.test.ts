/**
 * Audit 2026-11-17:
 *  - API-3: a content stream that ends with an `error` event (after HTTP 200) kept the words it was
 *    charged, because wordQuota only refunded responses with status >= 400.
 *  - API-4: the global AI semaphore had no wait limit, and the AI deadline started after the wait,
 *    so a request could queue and then run its whole budget past the router cut-off; a timed-out
 *    provider call kept running.
 * No network: providers, Firestore and the content service are mocked.
 */

const mockGetAccess = jest.fn();
const mockReserve = jest.fn();
const mockAdd = jest.fn();
const mockRelease = jest.fn();
const mockGenerateStream = jest.fn();

jest.mock('../../src/config/firebase', () => ({ firestoreDb: {}, firebaseAuth: {}, firebaseMessaging: {} }));
jest.mock('../../src/services/access.service', () => ({
  accessService: { getAccess: (...a: unknown[]) => mockGetAccess(...a) },
}));
jest.mock('../../src/repositories/word-usage.repository', () => {
  const actual = jest.requireActual('../../src/repositories/word-usage.repository');
  return {
    ...actual,
    wordUsageRepository: {
      reserve: (...a: unknown[]) => mockReserve(...a),
      add: (...a: unknown[]) => mockAdd(...a),
      release: (...a: unknown[]) => mockRelease(...a),
    },
  };
});
jest.mock('../../src/modules/content/content.service', () => ({
  contentService: { generateStream: (...a: unknown[]) => mockGenerateStream(...a) },
}));
jest.mock('../../src/providers/ai/ai.factory', () => ({
  getAiProvider: jest.fn(),
  getAiProviderForTask: jest.fn(),
  getAiProviderForModel: jest.fn(),
  resetAiProvider: jest.fn(),
}));

import express from 'express';
import request from 'supertest';
import type { BaseMessage } from '@langchain/core/messages';
import { DEFAULT_WORD_LIMITS } from '../../src/domain/plans';
import { wordQuota } from '../../src/middleware/word-quota.middleware';
import { contentController } from '../../src/modules/content/content.controller';
import { AppError } from '../../src/middleware/error.middleware';
import { Semaphore, aiRequestLimiter, AI_QUEUE_MAX_WAIT_MS } from '../../src/utils/concurrency';
import { withAiTimeout } from '../../src/utils/ai.error';
import { executeAiCall } from '../../src/utils/ai-executor';
import { getAiProvider } from '../../src/providers/ai/ai.factory';

const flush = () => new Promise((r) => setImmediate(r));

function contentApp() {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as unknown as { user: { uid: string } }).user = { uid: 'u1' };
    next();
  });
  app.post('/content', wordQuota('content'), contentController.generate);
  return app;
}

describe('API-3: a failed content stream refunds its words', () => {
  beforeEach(() => {
    mockGetAccess.mockReset().mockResolvedValue({ plan: 'free', words: DEFAULT_WORD_LIMITS.free });
    mockReserve.mockReset().mockResolvedValue({ reservation: { uid: 'u1', words: 10, extra: true, day: 'd', month: 'm' } });
    mockAdd.mockReset().mockResolvedValue(undefined);
    mockRelease.mockReset().mockResolvedValue(undefined);
    mockGenerateStream.mockReset();
  });

  it('refunds and sends an error code when the stream fails after it started', async () => {
    mockGenerateStream.mockImplementation(async function* () {
      yield 'Hello';
      throw new AppError('AI_TIMEOUT', 'That took too long. Please try again. (Error type: AI_TIMEOUT)', 504);
    });
    const res = await request(contentApp()).post('/content').send({ prompt: 'write a poem', maxLength: 60 });
    await flush();
    expect(res.status).toBe(200);
    expect(res.text).toContain('event: error');
    expect(res.text).toContain('"code":"AI_TIMEOUT"');
    expect(mockRelease).toHaveBeenCalledTimes(1);
  });

  it('a non-AppError failure is sent as AI_PROVIDER_ERROR with no internal detail, and refunded', async () => {
    mockGenerateStream.mockImplementation(async function* () {
      throw new Error('socket hang up at provider-internal-host');
    });
    const res = await request(contentApp()).post('/content').send({ prompt: 'write a poem', maxLength: 60 });
    await flush();
    expect(res.text).toContain('"code":"AI_PROVIDER_ERROR"');
    expect(res.text).not.toContain('provider-internal-host');
    expect(mockRelease).toHaveBeenCalledTimes(1);
  });

  it('keeps the charge for a stream that completes', async () => {
    mockGenerateStream.mockImplementation(async function* () {
      yield 'Hello';
    });
    const res = await request(contentApp()).post('/content').send({ prompt: 'write a poem', maxLength: 60 });
    await flush();
    expect(res.text).toContain('event: done');
    expect(mockRelease).not.toHaveBeenCalled();
  });
});

describe('API-4: the AI queue has a wait limit', () => {
  afterEach(() => jest.useRealTimers());

  it('refuses a waiter with 503 AI_UNAVAILABLE after maxWaitMs and drops it from the queue', async () => {
    jest.useFakeTimers();
    const s = new Semaphore(1, 100);
    await s.acquire();
    const waiting = s.acquire();
    const caught = waiting.catch((e) => e);
    expect(s.waiting()).toBe(1);
    await jest.advanceTimersByTimeAsync(101);
    const err = await caught;
    expect(err).toBeInstanceOf(AppError);
    expect(err).toMatchObject({ code: 'AI_UNAVAILABLE', statusCode: 503 });
    expect(s.waiting()).toBe(0);
    // The holder's release returns the permit (the refused waiter does not take it).
    s.release();
    expect(s.available()).toBe(1);
  });

  it('a waiter that gets a permit in time is not refused later', async () => {
    jest.useFakeTimers();
    const s = new Semaphore(1, 100);
    await s.acquire();
    const waiting = s.acquire();
    await jest.advanceTimersByTimeAsync(50);
    s.release();
    await expect(waiting).resolves.toBeUndefined();
    await jest.advanceTimersByTimeAsync(200);
    expect(s.available()).toBe(0); // still held by the second caller
  });

  it('the global limiter waits at most 3 s', () => {
    expect(AI_QUEUE_MAX_WAIT_MS).toBe(3000);
    expect((aiRequestLimiter as unknown as { maxWaitMs: number }).maxWaitMs).toBe(AI_QUEUE_MAX_WAIT_MS);
  });

  it('a request refused by the queue (503) gets its words back', async () => {
    mockGetAccess.mockResolvedValue({ plan: 'free', words: DEFAULT_WORD_LIMITS.free });
    mockReserve.mockResolvedValue({ reservation: { uid: 'u1', words: 3, extra: false, day: 'd', month: 'm' } });
    mockRelease.mockReset().mockResolvedValue(undefined);
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
      (req as unknown as { user: { uid: string } }).user = { uid: 'u1' };
      next();
    });
    app.post('/g', wordQuota('grammar'), (_req, _res, next) => {
      next(new AppError('AI_UNAVAILABLE', 'busy', 503));
    });
    app.use((err: AppError, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      res.status(err.statusCode).json({ code: err.code });
    });
    const res = await request(app).post('/g').send({ text: 'one two three' });
    await flush();
    expect(res.status).toBe(503);
    expect(mockRelease).toHaveBeenCalledTimes(1);
  });
});

describe('API-4: deadline from arrival, provider call aborted on timeout', () => {
  afterEach(() => jest.useRealTimers());

  it('withAiTimeout aborts the controller when it times out', async () => {
    jest.useFakeTimers();
    const abort = new AbortController();
    const p = withAiTimeout(new Promise<string>(() => undefined), 1000, abort).catch((e) => e);
    await jest.advanceTimersByTimeAsync(1001);
    expect((await p).message).toBe('timed out');
    expect(abort.signal.aborted).toBe(true);
  });

  it('counts the budget from startedAt and aborts the provider request', async () => {
    jest.useFakeTimers();
    let seenSignal: AbortSignal | undefined;
    (getAiProvider as jest.Mock).mockReturnValue({
      invoke: jest.fn((_m: BaseMessage[], opts?: { signal?: AbortSignal }) => {
        seenSignal = opts?.signal;
        return new Promise<string>(() => undefined);
      }),
      stream: jest.fn(),
      model: {},
    });
    // A short text has a 10 s budget; 8 s were already spent queueing, so the call gets the 4 s floor.
    const p = executeAiCall({ service: 'test', messages: [], textLength: 10, startedAt: Date.now() - 8_000 }).catch((e) => e);
    await jest.advanceTimersByTimeAsync(4_001);
    const err = await p;
    expect(err).toBeInstanceOf(AppError);
    expect(err.code).toBe('AI_TIMEOUT');
    expect(seenSignal?.aborted).toBe(true);
  });
});
