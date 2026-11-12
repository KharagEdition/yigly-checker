/**
 * What users are told when something fails: a plain summary and the error type, never the cause.
 * The real cause (provider names, models, keys, raw messages, stack traces) is for the dev-only logs.
 */

import type { Request, Response } from 'express';
import { customerMessage, parseAiError } from '../../src/utils/ai.error';
import { AppError } from '../../src/middleware/error.middleware';

jest.mock('../../src/config/firebase', () => ({ firestoreDb: {}, firebaseAuth: {}, firebaseMessaging: {} }));

const AI_CODES = ['AI_QUOTA_EXCEEDED', 'AI_AUTH_ERROR', 'AI_UNAVAILABLE', 'AI_TIMEOUT', 'AI_PROVIDER_ERROR', 'AI_INVALID_RESPONSE', 'AI_BUDGET_EXCEEDED'];

/** Words that would tell a user how our system works inside. */
const FORBIDDEN = /gemini|openai|anthropic|claude|gpt|openrouter|deepseek|ling-|novita|deepinfra|model|provider|api key|api_key|quota|plan|server configuration|stack|sk-|token|firestore|redis|json/i;

describe('customerMessage()', () => {
  it.each(AI_CODES)('%s: a plain summary that ends with its own error type', code => {
    const msg = customerMessage(code);
    expect(msg.endsWith(`(Error type: ${code})`)).toBe(true);
    expect(msg.length).toBeGreaterThan(`(Error type: ${code})`.length + 15);
  });

  it.each(AI_CODES)('%s: says nothing about how the system works', code => {
    // The error type itself is allowed (it is a label for support); check the sentence before it.
    const sentence = customerMessage(code).replace(/\(Error type: [A-Z_]+\)$/, '');
    expect(sentence).not.toMatch(FORBIDDEN);
  });

  it('faults on our side point to support', () => {
    ['AI_AUTH_ERROR', 'AI_PROVIDER_ERROR', 'AI_INVALID_RESPONSE'].forEach(code => {
      expect(customerMessage(code)).toMatch(/contact support/i);
    });
  });

  it('an unknown code still gives a safe generic message', () => {
    const msg = customerMessage('SOMETHING_ELSE');
    expect(msg).toContain('(Error type: SOMETHING_ELSE)');
    expect(msg.replace(/\(Error type: [A-Z_]+\)$/, '')).not.toMatch(FORBIDDEN);
  });

  it('adds the wait time for rate limits when it is known', () => {
    expect(customerMessage('AI_QUOTA_EXCEEDED', 42)).toContain('42 seconds');
  });
});

describe('parseAiError(): a raw provider message never reaches the user', () => {
  const rawMessages = [
    'Request failed with status 401: Incorrect API key provided: sk-abc123SECRET for gemini-2.5-flash-lite',
    '429 You exceeded your current quota, please check your plan and billing details (openrouter ling-3.0-flash)',
    'Provider returned error: deepinfra upstream 503 service unavailable',
    'timed out after 12000ms calling inclusionai/ling-3.0-flash',
    'fetch failed: connect ECONNREFUSED 10.0.0.5:443 firestore.googleapis.com',
    '',
  ];

  it.each(rawMessages)('hides: %s', raw => {
    const parsed = parseAiError(new Error(raw));
    const sentence = parsed.message.replace(/\(Error type: [A-Z_]+\)$/, '');
    expect(sentence).not.toMatch(FORBIDDEN);
    expect(parsed.message).not.toContain('SECRET');
    expect(parsed.message).not.toContain('10.0.0.5');
    expect(parsed.message).toContain(`(Error type: ${parsed.code})`);
  });
});

describe('error middleware: unexpected errors', () => {
  type MakeError = (AppErrorClass: typeof AppError) => Error;

  function respond(nodeEnv: 'production' | 'development', makeError: MakeError) {
    let body: { error: Record<string, unknown> } | undefined;
    let status = 0;
    jest.resetModules();
    jest.doMock('../../src/config/env', () => ({ env: { NODE_ENV: nodeEnv, NEW_RELIC_APP_NAME: 'test' } }));
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { errorMiddleware, AppError: FreshAppError } = require('../../src/middleware/error.middleware');
    const res = {
      status: (s: number) => {
        status = s;
        return res;
      },
      json: (b: typeof body) => {
        body = b;
        return res;
      },
    } as unknown as Response;
    const req = { path: '/v1/grammar/check', method: 'POST', headers: {}, query: {}, body: { text: 'private user text' } } as unknown as Request;
    errorMiddleware(makeError(FreshAppError), req, res, jest.fn());
    return { status, body: body! };
  }

  afterEach(() => jest.dontMock('../../src/config/env'));

  it('production: only the error type and a summary; the real cause, the stack and the text are not in the response', () => {
    const { status, body } = respond('production', () => new Error('connect ECONNREFUSED db.internal:5432 password=hunter2'));
    expect(status).toBe(500);
    expect(body.error.code).toBe('INTERNAL_ERROR');
    const out = JSON.stringify(body);
    expect(out).toContain('Error type: INTERNAL_ERROR');
    expect(out).not.toMatch(/ECONNREFUSED|hunter2|db\.internal|private user text|stack/i);
  });

  it('development: the real cause is shown to help the developer', () => {
    const { body } = respond('development', () => new Error('connect ECONNREFUSED db.internal:5432'));
    expect(JSON.stringify(body)).toContain('ECONNREFUSED');
  });

  it('errors we raise on purpose keep their message and code', () => {
    const { status, body } = respond('production', Err => new Err('VALIDATION_ERROR', 'Text is required.', 400));
    expect(status).toBe(400);
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(body.error.message).toBe('Text is required.');
  });
});
