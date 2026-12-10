/**
 * Per-request latency stages (analytics/request-timings.ts): where the time of an AI request went,
 * on the `api_request` analytics event and the New Relic `AiAnswer` event. Numbers only.
 *
 * Also a regression: `latency_ms` was computed after the user lookup that runs once the response is
 * sent, so a slow lookup made every request look slower than it was.
 */

jest.mock('../../src/config/firebase', () => ({ firestoreDb: { collection: jest.fn() }, firebaseAuth: {}, firebaseMessaging: {} }));
jest.mock('newrelic', () => ({ recordCustomEvent: jest.fn() }));
jest.mock('../../src/utils/logger', () => ({
  __esModule: true,
  default: { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() },
  lifecycleLog: jest.fn(),
}));
jest.mock('../../src/providers/ai/ai.factory', () => ({
  getAiProvider: jest.fn(),
  getAiProviderForTask: jest.fn(),
  getAiProviderForModel: jest.fn(),
}));

const mockUserFields = jest.fn();
jest.mock('../../src/analytics/user-context', () => ({
  userFields: (...a: unknown[]) => mockUserFields(...a),
  _clearEventUserContextCache: jest.fn(),
}));

import express from 'express';
import request from 'supertest';
import { HumanMessage } from '@langchain/core/messages';
import { env } from '../../src/config/env';
import { requestTimings } from '../../src/analytics/request-timings';
import { analytics, type EventRow } from '../../src/analytics/analytics.service';
import { apiRequestEvents } from '../../src/middleware/analytics.middleware';
import { getAiProviderForModel, getAiProviderForTask } from '../../src/providers/ai/ai.factory';
import { executeAiCall } from '../../src/utils/ai-executor';

const record = (jest.requireMock('newrelic') as { recordCustomEvent: jest.Mock }).recordCustomEvent;
const forModel = getAiProviderForModel as jest.Mock;
const forTask = getAiProviderForTask as jest.Mock;
const answers = () => record.mock.calls.filter(c => c[0] === 'AiAnswer').map(c => c[1]);

const written: EventRow[] = [];
const fakeSink = { write: jest.fn(async (rows: EventRow[]) => void written.push(...rows)), ensureTable: jest.fn() };
const original = { openrouter: env.OPENROUTER_API_KEY, delay: env.AI_CHAIN_RETRY_DELAY_MS };

beforeAll(() => {
  env.OPENROUTER_API_KEY = 'sk-or-test';
  env.AI_CHAIN_RETRY_DELAY_MS = '0';
});
afterAll(() => {
  env.OPENROUTER_API_KEY = original.openrouter;
  env.AI_CHAIN_RETRY_DELAY_MS = original.delay;
  analytics._setSinkForTests(null);
});
beforeEach(() => {
  jest.clearAllMocks();
  requestTimings._clearForTests();
  written.length = 0;
  analytics._setSinkForTests(fakeSink);
  mockUserFields.mockResolvedValue({});
});
afterEach(() => jest.restoreAllMocks());

describe('requestTimings store', () => {
  it('splits a request into stages', () => {
    requestTimings.begin('r1', 1_000);
    requestTimings.quota('r1', 40);
    requestTimings.aiCall('r1', 1_100, 1_900); // a failed first attempt
    requestTimings.aiCall('r1', 1_950, 3_000); // the answer
    expect(requestTimings.take('r1', 3_200)).toEqual({ quota_ms: 40, before_ai_ms: 100, ai_ms: 1_850, ai_calls: 2, after_ai_ms: 200, chunk_count: null, chunk_cache_hits: null, time_to_first_chunk_ms: null, streamed: false });
    expect(requestTimings._sizeForTests()).toBe(0);
  });

  it('a request without a model call (cache hit) has null AI stages', () => {
    requestTimings.begin('r1', 1_000);
    expect(requestTimings.take('r1', 1_050)).toEqual({ quota_ms: null, before_ai_ms: null, ai_ms: 0, ai_calls: 0, after_ai_ms: null, chunk_count: null, chunk_cache_hits: null, time_to_first_chunk_ms: null, streamed: false });
  });

  it('notes a long text: pieces, cache hits, first piece time, streamed (numbers only)', () => {
    requestTimings.begin('r1', 1_000);
    requestTimings.firstChunk('r1', 2_400);
    requestTimings.firstChunk('r1', 2_100); // the earliest counts
    requestTimings.chunks('r1', 5, 2);
    requestTimings.streamed('r1');
    expect(requestTimings.take('r1', 4_000)).toMatchObject({ chunk_count: 5, chunk_cache_hits: 2, time_to_first_chunk_ms: 1_100, streamed: true });
  });

  it('ignores requests it did not begin, and bad ids', () => {
    requestTimings.aiCall('never-begun', 0, 10);
    requestTimings.quota('never-begun', 10);
    requestTimings.begin('unknown');
    requestTimings.begin(undefined);
    requestTimings.begin('x'.repeat(65));
    expect(requestTimings._sizeForTests()).toBe(0);
    expect(requestTimings.take('never-begun')).toBeUndefined();
  });

  it('drops entries nobody takes after a while', () => {
    let now = 1_000_000;
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    requestTimings.begin('r1');
    now += 5 * 60 * 1000 + 1;
    requestTimings.aiCall('r1', now - 10, now);
    expect(requestTimings.take('r1')).toBeUndefined();
  });

  it('stays bounded', () => {
    for (let i = 0; i < 5_010; i++) requestTimings.begin(`r${i}`, 1);
    expect(requestTimings._sizeForTests()).toBe(5_000);
    expect(requestTimings.take('r0')).toBeUndefined();
    expect(requestTimings.take('r5009')).toBeDefined();
  });
});

describe('the executor times every model call', () => {
  it('model chain: counts failed attempts too, and puts the answering call time on AiAnswer', async () => {
    let now = 10_000;
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    let call = 0;
    forModel.mockImplementation(() => ({
      invoke: async () => {
        call += 1;
        now += 700; // each call takes 700 ms
        if (call === 1) throw new Error('Provider returned error');
        return 'answer';
      },
    }));
    requestTimings.begin('req-1', now);
    now += 50;
    await executeAiCall({ service: 'grammar', task: 'grammar', language: 'en', requestId: 'req-1', messages: [new HumanMessage('x')] });
    now += 30;
    expect(requestTimings.take('req-1', now)).toEqual({ quota_ms: null, before_ai_ms: 50, ai_ms: 1_400, ai_calls: 2, after_ai_ms: 30, chunk_count: null, chunk_cache_hits: null, time_to_first_chunk_ms: null, streamed: false });
    expect(answers()).toEqual([expect.objectContaining({ attempts: 2, callMs: 700, elapsedMs: 1_400 })]);
  });

  it('default-model path: records the call', async () => {
    let now = 50_000;
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    forTask.mockReturnValue({ invoke: async () => { now += 900; return 'ok'; } });
    requestTimings.begin('req-2', now);
    await executeAiCall({ service: 'translation', task: 'translation', language: 'fr', requestId: 'req-2', messages: [new HumanMessage('x')] });
    expect(requestTimings.take('req-2', now)).toMatchObject({ ai_ms: 900, ai_calls: 1, before_ai_ms: 0, after_ai_ms: 0 });
    expect(answers()).toEqual([expect.objectContaining({ callMs: 900, elapsedMs: 900 })]);
  });
});

describe('api_request event', () => {
  function app() {
    const a = express();
    a.use(express.json());
    a.use((req, _res, next) => { (req as unknown as { id: string }).id = 'req-http'; next(); });
    a.use(apiRequestEvents);
    a.post('/v1/grammar/check', (_req, res) => {
      requestTimings.quota('req-http', 25);
      const start = Date.now();
      requestTimings.aiCall('req-http', start, start + 5);
      res.status(200).json({ ok: true });
    });
    return a;
  }

  it('carries the stages, numbers only, and leaves nothing behind', async () => {
    await request(app()).post('/v1/grammar/check').send({ text: 'secret words here', language: 'en' });
    await new Promise((r) => setTimeout(r, 20));
    await analytics.flush();
    const e = written.find((r) => r.event === 'api_request')!;
    expect(e.props).toMatchObject({ quota_ms: 25, ai_ms: 5, ai_calls: 1 });
    // Sent whole, not streamed: the long-text fields say so.
    expect(e.props).toMatchObject({ chunk_count: null, chunk_cache_hits: null, time_to_first_chunk_ms: null, streamed: false });
    expect(typeof (e.props as Record<string, unknown>).before_ai_ms).toBe('number');
    expect(typeof (e.props as Record<string, unknown>).after_ai_ms).toBe('number');
    expect(JSON.stringify(e)).not.toContain('secret words');
    expect(requestTimings._sizeForTests()).toBe(0);
  });

  it('latency_ms ends when the response is sent, not after the user lookup (regression)', async () => {
    mockUserFields.mockImplementation(() => new Promise((r) => setTimeout(() => r({}), 300)));
    await request(app()).post('/v1/grammar/check').send({ text: 'hi', language: 'en' });
    await new Promise((r) => setTimeout(r, 350));
    await analytics.flush();
    const e = written.find((r) => r.event === 'api_request')!;
    expect((e.props as { latency_ms: number }).latency_ms).toBeLessThan(250);
  });
});
