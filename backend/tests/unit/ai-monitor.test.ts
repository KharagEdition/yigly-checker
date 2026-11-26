/**
 * A broken primary provider must be visible (utils/ai-monitor.ts).
 *
 * Regression: from 2026-11-05 to 2026-11-26 every OpenRouter call returned 401, Gemini answered,
 * and the only trace was a warning in a logger that is silent in production.
 *
 * ChatOpenAI (the client the OpenRouter provider uses) is real here; the network is a local server
 * that answers 401, so a library change that hides the status would fail this test.
 */

import http from 'http';
import type { AddressInfo } from 'net';
import { HumanMessage } from '@langchain/core/messages';
import { ChatOpenAI } from '@langchain/openai';

jest.mock('../../src/config/firebase', () => ({ firestoreDb: {}, firebaseAuth: {}, firebaseMessaging: {} }));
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

import { env } from '../../src/config/env';
import { AppError } from '../../src/middleware/error.middleware';
import { getAiProviderForModel, getAiProviderForTask } from '../../src/providers/ai/ai.factory';
import { executeAiCall } from '../../src/utils/ai-executor';
import { recordAiFailure, REFUSED_LOG_INTERVAL_MS } from '../../src/utils/ai-monitor';
import { lifecycleLog } from '../../src/utils/logger';

const record = (jest.requireMock('newrelic') as { recordCustomEvent: jest.Mock }).recordCustomEvent;
const lifecycle = lifecycleLog as jest.MockedFunction<typeof lifecycleLog>;
const forModel = getAiProviderForModel as jest.Mock;
const forTask = getAiProviderForTask as jest.Mock;

const USER_TEXT = 'my private sentence';
const events = (type: string) => record.mock.calls.filter(c => c[0] === type).map(c => c[1]);
const sent = () => JSON.stringify([record.mock.calls, lifecycle.mock.calls]);

const gemini = { invoke: jest.fn().mockResolvedValue('gemini reply') };

let server: http.Server;
let broken: ChatOpenAI;
const original = { openrouter: env.OPENROUTER_API_KEY, gemini: env.GEMINI_API_KEY, delay: env.AI_CHAIN_RETRY_DELAY_MS };
let now = Date.parse('2026-11-26T00:00:00Z');

beforeAll(async () => {
  env.OPENROUTER_API_KEY = 'sk-or-test';
  env.GEMINI_API_KEY = 'test-gemini-key';
  env.AI_CHAIN_RETRY_DELAY_MS = '0';
  server = http.createServer((_req, res) => {
    res.writeHead(401, { 'content-type': 'application/json' });
    // A provider that echoes the request in its error message.
    res.end(JSON.stringify({ error: { message: `No auth credentials found for: ${USER_TEXT}`, code: 401 } }));
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  broken = new ChatOpenAI({
    model: 'inclusionai/ling-3.0-flash',
    apiKey: 'sk-or-test',
    maxRetries: 0,
    configuration: { baseURL: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1` },
  });
});

afterAll(async () => {
  env.OPENROUTER_API_KEY = original.openrouter;
  env.GEMINI_API_KEY = original.gemini;
  env.AI_CHAIN_RETRY_DELAY_MS = original.delay;
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
});

beforeEach(() => {
  jest.clearAllMocks();
  // Past the throttle window of the previous test.
  now += REFUSED_LOG_INTERVAL_MS + 1;
  jest.spyOn(Date, 'now').mockImplementation(() => now);
  forModel.mockImplementation((model: string) =>
    model.startsWith('gemini')
      ? gemini
      : { invoke: async (messages: HumanMessage[]) => String((await broken.invoke(messages)).content) },
  );
});

afterEach(() => jest.restoreAllMocks());

const run = (language = 'en') =>
  executeAiCall({ service: 'grammar', task: 'grammar', language, messages: [new HumanMessage(USER_TEXT)] });

describe('OpenRouter answers 401 and Gemini covers', () => {
  it.each(['en', 'bo'])('%s: records the refusals and a last-resort answer', async language => {
    await expect(run(language)).resolves.toBe('gemini reply');

    const failures = events('AiFailure');
    expect(failures).toHaveLength(2);
    expect(failures[0]).toMatchObject({
      task: 'grammar', language, provider: 'openrouter', errorCode: 'AI_AUTH_ERROR', httpStatus: 401, refused: true,
    });
    expect(events('AiAnswer')).toEqual([
      expect.objectContaining({ language, provider: 'gemini', fallbackUsed: true, lastResort: true, attempts: 3 }),
    ]);
  });

  it('prints one fixed line per provider per window, however many calls fail', async () => {
    await run();
    await run();
    expect(lifecycle.mock.calls).toEqual([
      ['AI provider openrouter refused our account (HTTP 401): check its API key and credit', 'error'],
    ]);
    now += REFUSED_LOG_INTERVAL_MS;
    await run();
    expect(lifecycle).toHaveBeenCalledTimes(2);
  });

  it('never sends the text or the provider error message', async () => {
    await run();
    expect(sent()).not.toContain(USER_TEXT);
    expect(sent()).not.toContain('No auth credentials');
  });

  it('a failing New Relic agent does not fail the request', async () => {
    record.mockImplementationOnce(() => { throw new Error('agent broke'); });
    await expect(run()).resolves.toBe('gemini reply');
  });
});

describe('other outcomes', () => {
  it('a healthy primary records an answer, no failure and no log line', async () => {
    forModel.mockReturnValue({ invoke: jest.fn().mockResolvedValue('ok') });
    await run();
    expect(events('AiAnswer')).toEqual([
      expect.objectContaining({ provider: 'openrouter', fallbackUsed: false, lastResort: false }),
    ]);
    expect(events('AiFailure')).toEqual([]);
    expect(lifecycle).not.toHaveBeenCalled();
  });

  it('a rejected reply is not a refused account', async () => {
    forModel.mockReturnValue({ invoke: jest.fn().mockResolvedValue('not json') });
    await expect(executeAiCall({
      service: 'grammar', task: 'grammar', language: 'en', messages: [new HumanMessage(USER_TEXT)],
      validate: () => { throw new Error('API key not valid'); },
    })).rejects.toThrow();
    expect(events('AiFailure')[0]).toMatchObject({ errorCode: 'REJECTED_REPLY', refused: false });
  });

  it('the server budget running out is not a provider failure', async () => {
    forModel.mockReturnValue({
      invoke: jest.fn().mockRejectedValue(new AppError('AI_BUDGET_EXCEEDED', 'budget', 429)),
    });
    await expect(run()).rejects.toThrow('budget');
    expect(record).not.toHaveBeenCalled();
  });

  it('default-model path: records the fallback model as the one that answered', async () => {
    forTask.mockReturnValue({ invoke: jest.fn().mockResolvedValue('ok') });
    await executeAiCall({ service: 'translation', task: 'translation', language: 'fr', messages: [new HumanMessage('x')] });
    expect(events('AiAnswer')).toEqual([
      expect.objectContaining({ task: 'translation', language: 'other', provider: 'gemini', lastResort: false }),
    ]);
  });

  it.each([
    ['402 out of credit', { status: 402, message: 'Insufficient credits' }, true],
    ['403', { status: 403, message: 'Forbidden' }, true],
    ['Gemini bad key (400)', { status: 400, message: '[400 Bad Request] API key not valid. API_KEY_INVALID' }, true],
    ['429', { status: 429, message: 'Too many requests' }, false],
    ['timeout', { message: 'timed out' }, false],
  ])('%s -> refused=%s', (_name, error, refused) => {
    recordAiFailure({ provider: 'x', model: 'm', errorCode: 'AI_PROVIDER_ERROR', error });
    expect(events('AiFailure')[0].refused).toBe(refused);
  });
});

describe('the real New Relic agent', () => {
  it('still has recordCustomEvent (the mock above cannot show a rename)', () => {
    const real = jest.requireActual<{ recordCustomEvent?: unknown }>('newrelic');
    expect(typeof real.recordCustomEvent).toBe('function');
  });
});
