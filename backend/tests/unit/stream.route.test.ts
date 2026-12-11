/**
 * Opt-in streaming for Reply and Rewrite (tone): `Accept: text/event-stream` with AI_STREAMING_ENABLED gets
 * server-sent events whose `done.data` is the JSON answer's `data`; everyone else gets JSON as before.
 * The real routers, schemas, access rules, word-quota middleware and services run. Mocked: sign-in, blocklist,
 * rate limiter, Firestore, word usage, AI provider. No network.
 */

const mockUserGet = jest.fn();
const mockReserve = jest.fn();
const mockRelease = jest.fn();
const mockInvoke = jest.fn();
const mockStream = jest.fn();
const mockEnv: Record<string, unknown> = {
  NODE_ENV: 'test',
  AI_PROVIDER: 'gemini',
  GEMINI_MODEL: 'gemini-2.5-flash-lite',
  OPENAI_MODEL: 'gpt-4o',
  ANTHROPIC_MODEL: 'claude-opus-4-6',
  AI_FALLBACK_ENABLED: false,
  AI_ACTIONS_TIBETAN_ENABLED: false,
  AI_STREAMING_ENABLED: true,
};

jest.mock('../../src/config/firebase', () => ({
  firestoreDb: { collection: () => ({ doc: () => ({ get: (...a: unknown[]) => mockUserGet(...a) }) }) },
  firebaseAuth: {},
  firebaseMessaging: {},
}));
jest.mock('../../src/config/env', () => ({ env: mockEnv }));
jest.mock('../../src/providers/ai/ai.factory', () => {
  const provider = () => ({ invoke: mockInvoke, stream: (...a: unknown[]) => mockStream(...a), model: {} });
  return {
    getAiProvider: jest.fn(provider),
    getAiProviderForTask: jest.fn(provider),
    getAiProviderForModel: jest.fn(provider),
    initAiProvider: jest.fn(),
    resetAiProvider: jest.fn(),
  };
});
jest.mock('../../src/repositories/config.repository', () => ({
  configRepository: {
    getDefaultTier: async () => 'free',
    getTokenLimitsForTier: async () => ({ dailyTokens: 999999999, maxRequestTokens: 65536 }),
    getWordLimits: async () => jest.requireActual('../../src/domain/plans').DEFAULT_WORD_LIMITS,
  },
}));
jest.mock('../../src/repositories/group.repository', () => ({ groupRepository: { get: async () => null } }));
jest.mock('../../src/repositories/limit-override.repository', () => ({ limitOverrideRepository: { get: async () => null } }));
jest.mock('../../src/repositories/word-usage.repository', () => {
  const actual = jest.requireActual('../../src/repositories/word-usage.repository');
  return {
    ...actual,
    wordUsageRepository: {
      reserve: (...a: unknown[]) => mockReserve(...a),
      add: jest.fn().mockResolvedValue(undefined),
      release: (...a: unknown[]) => mockRelease(...a),
    },
  };
});
jest.mock('../../src/repositories/token-quota.repository', () => ({ tokenQuotaRepository: { recordUsage: jest.fn() } }));
jest.mock('../../src/middleware/auth.middleware', () => ({
  authMiddleware: (req: { headers: Record<string, string>; user?: { uid: string } }, _res: unknown, next: () => void) => {
    req.user = { uid: req.headers['x-test-uid'] ?? 'u1' };
    next();
  },
}));
jest.mock('../../src/middleware/blocklist.middleware', () => ({
  blocklistMiddleware: (_req: unknown, _res: unknown, next: () => void) => next(),
}));
jest.mock('../../src/middleware/rateLimit.middleware', () => ({
  userRateLimiter: (_req: unknown, _res: unknown, next: () => void) => next(),
}));

import express from 'express';
import request from 'supertest';
import replyRouter from '../../src/modules/reply/reply.router';
import toneRouter from '../../src/modules/tone/tone.router';
import { errorMiddleware } from '../../src/middleware/error.middleware';
import { accessService } from '../../src/services/access.service';

const MESSAGE = 'Hi! Are you free to join us for dinner on Friday at 7?';
const REPLIES = ['Yes, I would love to come!', 'Count me in for Friday.', 'Sounds great, see you then.'];

function app() {
  const a = express();
  a.use(express.json());
  a.use('/v1/reply', replyRouter);
  a.use('/v1/tone', toneRouter);
  a.use(errorMiddleware);
  return a;
}

/** The events of an SSE body, in order. */
function events(body: string): Array<{ event: string; data: Record<string, unknown> }> {
  return body.split('\n\n').filter(Boolean).map((block) => ({
    event: /^event: (.*)$/m.exec(block)![1],
    data: JSON.parse(/^data: (.*)$/m.exec(block)![1]) as Record<string, unknown>,
  }));
}

function streamOf(...pieces: string[]) {
  return (async function* () {
    for (const p of pieces) yield p;
  })();
}

const asText = (req: request.Test) => req.buffer(true).parse((res, cb) => {
  let data = '';
  res.on('data', (c: Buffer) => { data += c.toString('utf8'); });
  res.on('end', () => cb(null, data));
});

beforeEach(() => {
  jest.clearAllMocks();
  accessService.invalidateAll();
  mockEnv.AI_STREAMING_ENABLED = true;
  mockUserGet.mockImplementation(async () => ({ data: () => ({ tier: 'free' }) }));
  mockReserve.mockImplementation(async (uid: string, words: number, extra: boolean) => ({
    reservation: { uid, words, extra, day: 'd', month: 'm', hour: 'h' },
    counts: { today: 0, thisMonth: 0, extrasToday: 0, extrasThisMonth: 0, hours: {} },
  }));
  mockRelease.mockResolvedValue(undefined);
  mockInvoke.mockResolvedValue(JSON.stringify({ variations: REPLIES }));
  const json = JSON.stringify({ variations: REPLIES });
  mockStream.mockImplementation(() => streamOf(json.slice(0, 25), json.slice(25, 60), json.slice(60)));
});

describe('streamed Reply', () => {
  it('streams each reply as it is written, then the same data as the JSON answer', async () => {
    const res = await asText(request(app()).post('/v1/reply').set('Accept', 'text/event-stream').send({ text: MESSAGE }));
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/event-stream');
    const ev = events(res.body as string);
    expect(ev[0].event).toBe('start');
    expect(ev[ev.length - 1].event).toBe('done');
    const deltas = ev.filter((e) => e.event === 'delta');
    for (let i = 0; i < REPLIES.length; i++) {
      expect(deltas.filter((d) => d.data.index === i).map((d) => d.data.text).join('')).toBe(REPLIES[i]);
    }
    const data = ev[ev.length - 1].data.data as Record<string, unknown>;
    expect(data.replies).toEqual(REPLIES);
    expect(data.mood).toBe('neutral');
    expect(mockInvoke).not.toHaveBeenCalled();
    expect(mockRelease).not.toHaveBeenCalled(); // charged as usual
  });

  it('sends an error event and refunds the words when the model fails', async () => {
    mockStream.mockImplementation(() => (async function* () {
      throw new Error('503 Service Unavailable');
    })());
    const res = await asText(request(app()).post('/v1/reply').set('Accept', 'text/event-stream').send({ text: MESSAGE }));
    const ev = events(res.body as string);
    expect(ev[ev.length - 1]).toMatchObject({ event: 'error', data: { code: expect.stringMatching(/^AI_/) } });
    expect(mockRelease).toHaveBeenCalled();
  });

  it('keeps the words when the replies were streamed and then refused by the check (regression: free answers)', async () => {
    // Every model writes the three replies and then an empty one, which fails the reply schema: the client has
    // read every reply, so a refund would make "reply, then add an invalid item" free.
    const bad = JSON.stringify({ variations: [...REPLIES, ''] });
    mockStream.mockImplementation(() => streamOf(bad.slice(0, 40), bad.slice(40)));
    const res = await asText(request(app()).post('/v1/reply').set('Accept', 'text/event-stream').send({ text: MESSAGE }));
    const ev = events(res.body as string);
    expect(ev.some((e) => e.event === 'delta')).toBe(true);
    expect(ev[ev.length - 1].event).toBe('error');
    expect(mockRelease).not.toHaveBeenCalled();
  });

  it('refunds when every model writes something the client never sees (no versions) and it is refused', async () => {
    mockStream.mockImplementation(() => streamOf('Sorry, I cannot help with that.'));
    const res = await asText(request(app()).post('/v1/reply').set('Accept', 'text/event-stream').send({ text: MESSAGE }));
    const ev = events(res.body as string);
    expect(ev.some((e) => e.event === 'delta')).toBe(false);
    expect(ev[ev.length - 1].event).toBe('error');
    expect(mockRelease).toHaveBeenCalled();
  });

    it('refunds when models fail mid-answer and no whole answer is ever shown', async () => {
    mockStream.mockImplementation(() => (async function* () {
      yield '{"variations": ["Yes, I wou';
      throw new Error('socket hang up');
    })());
    const res = await asText(request(app()).post('/v1/reply').set('Accept', 'text/event-stream').send({ text: MESSAGE }));
    const ev = events(res.body as string);
    expect(ev.some((e) => e.event === 'delta')).toBe(true);
    expect(ev[ev.length - 1].event).toBe('error');
    expect(mockRelease).toHaveBeenCalled();
  });

  it('answers JSON as before without the Accept header', async () => {
    const res = await request(app()).post('/v1/reply').send({ text: MESSAGE });
    expect(res.status).toBe(200);
    expect(res.body.data.replies).toEqual(REPLIES);
    expect(mockStream).not.toHaveBeenCalled();
  });

  it('answers JSON as before with the flag off, even when the client asks for a stream', async () => {
    mockEnv.AI_STREAMING_ENABLED = false;
    const res = await request(app()).post('/v1/reply').set('Accept', 'text/event-stream, application/json').send({ text: MESSAGE });
    expect(res.headers['content-type']).toContain('application/json');
    expect(res.body.data.replies).toEqual(REPLIES);
    expect(mockStream).not.toHaveBeenCalled();
  });
});

describe('streamed Rewrite (tone)', () => {
  it('streams the versions and ends with the same data as the JSON answer', async () => {
    const res = await asText(request(app()).post('/v1/tone/adjust').set('Accept', 'text/event-stream').send({ text: 'please send me teh report', tone: 'formal' }));
    const ev = events(res.body as string);
    const done = ev[ev.length - 1];
    expect(done.event).toBe('done');
    expect((done.data.data as Record<string, unknown>).variations).toEqual(REPLIES);
    expect((done.data.data as Record<string, unknown>).tone).toBe('formal');
    expect(ev.some((e) => e.event === 'delta')).toBe(true);
  });
});
