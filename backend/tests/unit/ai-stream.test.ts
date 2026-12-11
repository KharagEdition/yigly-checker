/**
 * Streamed answers (utils/ai-stream.ts, utils/sse-answer.ts): the model chain for a stream, the JSON-versions
 * parser, and the opt-in switch. AI provider mocked; no network.
 */

const mockStreams: Array<(signal?: AbortSignal) => AsyncIterable<string>> = [];
const mockModels: string[] = [];
const mockEnv: Record<string, unknown> = {
  NODE_ENV: 'test',
  AI_PROVIDER: 'gemini',
  GEMINI_MODEL: 'gemini-2.5-flash-lite',
  GEMINI_API_KEY: 'test',
  OPENROUTER_API_KEY: 'test',
  AI_ENGLISH_CHAIN_ENABLED: true,
  AI_TIBETAN_CHAIN_ENABLED: true,
  AI_TIBETAN_PRIMARY_HOSTS: '',
  AI_TIBETAN_TRANSLATION_MODEL: '',
  AI_FALLBACK_ENABLED: false,
  AI_STREAMING_ENABLED: true,
};

jest.mock('../../src/config/env', () => ({ env: mockEnv }));
jest.mock('../../src/config/firebase', () => ({ firestoreDb: {}, firebaseAuth: {}, firebaseMessaging: {} }));
jest.mock('../../src/providers/ai/ai.factory', () => ({
  getAiProviderForModel: jest.fn((model: string) => {
    mockModels.push(model);
    const next = mockStreams.shift();
    return {
      invoke: jest.fn(),
      model: {},
      stream: (_m: unknown, o?: { signal?: AbortSignal }) => (next ? next(o?.signal) : (async function* () { /* nothing */ })()),
    };
  }),
  getAiProvider: jest.fn(),
  getAiProviderForTask: jest.fn(),
}));

const mockMarkAiFailed = jest.fn();
jest.mock('../../src/middleware/word-quota.middleware', () => ({ markAiFailed: (...a: unknown[]) => mockMarkAiFailed(...a) }));

import { EventEmitter } from 'events';
import type { Request, Response } from 'express';
import { HumanMessage } from '@langchain/core/messages';
import { streamAiCall } from '../../src/utils/ai-stream';
import { answerAsStream, partialVariations, VariationDeltas, wantsStream } from '../../src/utils/sse-answer';
import { AppError } from '../../src/middleware/error.middleware';
import { ENGLISH_MODEL_CHAIN } from '../../src/config/models';
import { requestTimings } from '../../src/analytics/request-timings';

function words(...pieces: string[]): () => AsyncIterable<string> {
  return () => (async function* () {
    for (const p of pieces) yield p;
  })();
}
function failing(after: string[], message: string): () => AsyncIterable<string> {
  return () => (async function* () {
    for (const p of after) yield p;
    throw new Error(message);
  })();
}

const base = { service: 'humanize', messages: [new HumanMessage('hi')], task: 'humanize' as const, language: 'en', textLength: 10 };

beforeEach(() => {
  mockStreams.length = 0;
  mockModels.length = 0;
  mockEnv.AI_STREAMING_ENABLED = true;
});

describe('streamAiCall', () => {
  it('passes the text on as it arrives and returns the whole answer from the first model of the chain', async () => {
    mockStreams.push(words('Hello', ', ', 'world.'));
    const seen: string[] = [];
    const { raw, result } = await streamAiCall({ ...base, onText: (t) => seen.push(t), onReset: jest.fn() });
    expect(seen).toEqual(['Hello', ', ', 'world.']);
    expect(raw).toBe('Hello, world.');
    expect(result).toMatchObject({ model: ENGLISH_MODEL_CHAIN[0].model, attempts: 1, fallbackUsed: false });
  });

  it('moves to the next model when one fails before any text, without a reset', async () => {
    mockStreams.push(failing([], '503 Service Unavailable'), words('Fine.'));
    const onReset = jest.fn();
    const { raw, result } = await streamAiCall({ ...base, onText: jest.fn(), onReset });
    expect(raw).toBe('Fine.');
    expect(onReset).not.toHaveBeenCalled();
    expect(mockModels).toEqual([ENGLISH_MODEL_CHAIN[0].model, ENGLISH_MODEL_CHAIN[1].model]);
    expect(result.fallbackUsed).toBe(true);
  });

  it('tells the client to clear what it showed when a model fails mid-answer or its answer is refused', async () => {
    mockStreams.push(failing(['Half an ans'], 'socket hang up'), words('A bad one'), words('Good answer.'));
    const onReset = jest.fn();
    const onComplete = jest.fn();
    const shown: string[] = [];
    const { raw } = await streamAiCall({
      ...base,
      validate: (r) => { if (r === 'A bad one') throw new Error('refused'); },
      onText: (t) => shown.push(t),
      onReset,
      onComplete,
    });
    expect(raw).toBe('Good answer.');
    expect(onReset).toHaveBeenCalledTimes(2);
    // Whole answers shown: the refused one and the good one, not the half answer.
    expect(onComplete).toHaveBeenCalledTimes(2);
    expect(mockModels).toHaveLength(3);
  });

  it('reports the chain call to the request analytics: first model, who answered, no hedge', async () => {
    requestTimings.begin('rt-1');
    mockStreams.push(failing([], '503 Service Unavailable'), words('Fine.'));
    await streamAiCall({ ...base, requestId: 'rt-1', onText: jest.fn(), onReset: jest.fn() });
    expect(requestTimings.take('rt-1')).toMatchObject({
      first_model: ENGLISH_MODEL_CHAIN[0].model,
      first_attempt_ms: expect.any(Number),
      hedge_fired: false,
      hedge_won: false,
      answered_model: ENGLISH_MODEL_CHAIN[1].model,
    });

    requestTimings.begin('rt-2');
    for (let i = 0; i < 6; i++) mockStreams.push(failing([], '503 Service Unavailable'));
    await expect(streamAiCall({ ...base, requestId: 'rt-2', onText: jest.fn(), onReset: jest.fn() })).rejects.toBeDefined();
    expect(requestTimings.take('rt-2')).toMatchObject({ first_model: ENGLISH_MODEL_CHAIN[0].model, answered_model: null });
  });

  it('fails with an AI error when every planned call fails, within the per-request call cap', async () => {
    for (let i = 0; i < 6; i++) mockStreams.push(failing([], '503 Service Unavailable'));
    await expect(streamAiCall({ ...base, onText: jest.fn(), onReset: jest.fn() })).rejects.toMatchObject({ code: expect.stringMatching(/^AI_/) });
    expect(mockModels.length).toBeLessThanOrEqual(3);
  });

  it('stops the model call when the client goes away', async () => {
    const abort = new AbortController();
    let stoppedBy: AbortSignal | undefined;
    mockStreams.push((signal) => (async function* () {
      stoppedBy = signal;
      yield 'first';
      await new Promise((r) => setTimeout(r, 20));
      yield 'second';
    })());
    const done = streamAiCall({ ...base, onText: () => abort.abort(), onReset: jest.fn(), signal: abort.signal });
    await expect(done).rejects.toMatchObject({ code: 'AI_TIMEOUT' });
    expect(stoppedBy?.aborted).toBe(true);
  });
});

describe('partialVariations', () => {
  it('reads complete and half-written versions, escapes decoded', () => {
    expect(partialVariations('')).toEqual([]);
    expect(partialVariations('{"varia')).toEqual([]);
    expect(partialVariations('{"variations": [')).toEqual([]);
    expect(partialVariations('{"variations": ["Hel')).toEqual(['Hel']);
    expect(partialVariations('{"variations": ["He said \\"hi\\"\\n", "Seco')).toEqual(['He said "hi"\n', 'Seco']);
    expect(partialVariations('{"variations": ["a", "b"]}')).toEqual(['a', 'b']);
    expect(partialVariations('```json\n{"variations": ["\\u0f40x"]}')).toEqual(['ཀx']);
  });

  it('leaves out a half-written escape until it is complete', () => {
    expect(partialVariations('{"variations": ["ab\\')).toEqual(['ab']);
    expect(partialVariations('{"variations": ["ab\\u0f4')).toEqual(['ab']);
  });
});

describe('VariationDeltas', () => {
  it('sends only the new text of each version, and starts over after a reset', () => {
    const out: Array<[number, string]> = [];
    const d = new VariationDeltas((i, t) => out.push([i, t]));
    for (const piece of ['{"variations": ["Hel', 'lo", "Wor', 'ld"]}']) d.push(piece);
    expect(out).toEqual([[0, 'Hel'], [0, 'lo'], [1, 'Wor'], [1, 'ld']]);
    d.reset();
    out.length = 0;
    d.push('{"variations": ["New"]}');
    expect(out).toEqual([[0, 'New']]);
  });
});

describe('wantsStream', () => {
  const req = (accept?: string) => ({ headers: accept ? { accept } : {} }) as unknown as Request;
  it('is on only with the flag and the Accept header', () => {
    expect(wantsStream(req('text/event-stream'))).toBe(true);
    expect(wantsStream(req('application/json'))).toBe(false);
    expect(wantsStream(req())).toBe(false);
    mockEnv.AI_STREAMING_ENABLED = false;
    expect(wantsStream(req('text/event-stream'))).toBe(false);
  });
});

describe('answerAsStream refunds', () => {
  function fakeRes() {
    const res = new EventEmitter() as EventEmitter & Record<string, unknown>;
    const written: string[] = [];
    Object.assign(res, {
      writableEnded: false, writableFinished: false, locals: {} as Record<string, unknown>,
      setHeader: jest.fn(), status: jest.fn(), flushHeaders: jest.fn(),
      write: (t: string) => { written.push(t); return true; },
      end: () => { res.writableEnded = true; },
    });
    return { res: res as unknown as Response, emitter: res, written };
  }
  const req = { id: 'r1', headers: {} } as unknown as Request;

  beforeEach(() => mockMarkAiFailed.mockReset());

  it('refunds when the model fails', async () => {
    const { res, written } = fakeRes();
    await answerAsStream(req, res, async () => { throw new AppError('AI_PROVIDER_ERROR', 'Try again.', 502); });
    expect(mockMarkAiFailed).toHaveBeenCalledTimes(1);
    expect(written.join('')).toContain('event: error');
  });

  it('does not refund a client that read the text and hung up before the end (regression: free answers)', async () => {
    const { res, emitter } = fakeRes();
    // (A hang-up mid-answer is charged by word-quota's close handler, which settles before this one runs.)
    await answerAsStream(req, res, async (out) => {
      out.delta(0, 'The whole answer');
      out.complete();
      emitter.emit('close');
      throw new AppError('AI_TIMEOUT', 'Took too long.', 504);
    });
    expect(mockMarkAiFailed).not.toHaveBeenCalled();
  });

  it('keeps the words when a whole answer was streamed and then refused, without a hang-up (regression: free answers)', async () => {
    const { res } = fakeRes();
    await answerAsStream(req, res, async (out) => {
      out.delta(0, 'A whole reply the client has read');
      out.complete();
      out.reset(); // its final check refused it
      throw new AppError('AI_PROVIDER_ERROR', 'Try again.', 502);
    });
    expect(mockMarkAiFailed).not.toHaveBeenCalled();
  });

  it('refunds a "whole answer" the client saw no text of, and one completed only before a reset', async () => {
    for (const steps of [['complete'], ['delta', 'reset', 'complete']]) {
      mockMarkAiFailed.mockReset();
      const { res } = fakeRes();
      await answerAsStream(req, res, async (out) => {
        for (const step of steps) {
          if (step === 'delta') out.delta(0, 'Half');
          if (step === 'reset') out.reset();
          if (step === 'complete') out.complete();
        }
        throw new AppError('AI_PROVIDER_ERROR', 'Try again.', 502);
      });
      expect(mockMarkAiFailed).toHaveBeenCalledTimes(1);
    }
  });

  it('refunds a half answer cut off by a failing model when no whole answer followed', async () => {
    const { res } = fakeRes();
    await answerAsStream(req, res, async (out) => {
      out.delta(0, 'Half an ans');
      out.reset();
      throw new AppError('AI_PROVIDER_ERROR', 'Try again.', 502);
    });
    expect(mockMarkAiFailed).toHaveBeenCalledTimes(1);
  });

  it('does not note a hang-up as an AI failure', async () => {
    const { res, emitter } = fakeRes();
    await answerAsStream(req, res, async () => {
      emitter.emit('close');
      throw new AppError('AI_TIMEOUT', 'Took too long.', 504);
    });
    expect(res.locals.aiErrorCode).toBeUndefined();
  });

  it('notes the AI error code for analytics on error, and the output and model for the safety store on done', async () => {
    const failed = fakeRes();
    await answerAsStream(req, failed.res, async () => { throw new AppError('AI_TIMEOUT', 'Took too long.', 504); });
    expect(failed.res.locals.aiErrorCode).toBe('AI_TIMEOUT');
    expect(failed.res.locals.safetyOutput).toBeUndefined();

    const ok = fakeRes();
    const data = { replies: ['Yes'], meta: { model: 'm1', provider: 'openrouter' } };
    await answerAsStream(req, ok.res, async () => data);
    expect(ok.res.locals.safetyOutput).toBe(JSON.stringify(data));
    expect(ok.res.locals.aiMeta).toEqual({ model: 'm1', provider: 'openrouter' });
    expect(ok.res.locals.aiErrorCode).toBeUndefined();
  });
});
