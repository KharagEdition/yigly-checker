/**
 * POST /v1/device-ai/results: the text and answer of an AI check run on the device (web editor, Chrome's
 * Gemini Nano), stored encrypted in `safety.texts` (feature 'device_ai'), research use only with consent.
 * Real router, real sign-in, real limiters (in memory), real encryption, real safety middleware; the sink,
 * the profile and the plan are fakes. Nothing calls BigQuery, Firebase or Redis.
 */
const mockGetProfile = jest.fn();
const mockGetAccess = jest.fn();
jest.mock('../../src/utils/cache', () => ({ readyClient: () => null }));
jest.mock('../../src/config/firebase', () => ({ firestoreDb: { collection: jest.fn() }, firebaseAuth: {}, firebaseMessaging: {} }));
jest.mock('../../src/middleware/blocklist.middleware', () => ({
  blocklistMiddleware: (_req: unknown, _res: unknown, next: () => void) => next(),
}));
jest.mock('../../src/services/access.service', () => ({
  accessService: { getAccess: (...a: unknown[]) => mockGetAccess(...a) },
}));
jest.mock('../../src/repositories/profile.repository', () => ({
  profileRepository: { get: (...a: unknown[]) => mockGetProfile(...a) },
}));

import { randomBytes } from 'crypto';
import express from 'express';
import request from 'supertest';
import { env } from '../../src/config/env';
import logger from '../../src/utils/logger';
import deviceAiRouter, { DEVICE_AI_FEATURE, DEVICE_AI_PER_MINUTE } from '../../src/modules/device-ai/device-ai.router';
import { DEVICE_AI_LIMITS } from '../../src/modules/device-ai/device-ai.schema';
import { errorMiddleware } from '../../src/middleware/error.middleware';
import { safetyRequests, SAFETY_TRACKED, TEXT_FEATURES } from '../../src/middleware/safety.middleware';
import { sharedCounter } from '../../src/utils/shared-counter';
import { createTokenPair } from '../../src/utils/jwt';
import { textCrypto } from '../../src/safety/text-crypto';
import { safety, decryptTextRow, type SafetySink, type SafetyTextRow, type SafetyRequestRow } from '../../src/safety/safety.service';
import { _clearSafetyUserSnapshotCache } from '../../src/safety/user-snapshot';

const setKey = (v: string | undefined) => {
  (env as { SAFETY_TEXT_KEY?: string }).SAFETY_TEXT_KEY = v;
  textCrypto._resetForTests();
};

const written: { requests: SafetyRequestRow[]; texts: SafetyTextRow[] } = { requests: [], texts: [] };
const fakeSink: SafetySink = {
  write: jest.fn(async (table, rows) => {
    if (table === 'requests' || table === 'texts') (written[table] as unknown[]).push(...rows);
  }),
  eraseUser: jest.fn(async () => undefined),
};

const bearer = (uid: string) => `Bearer ${createTokenPair({ uid, email: 'a@b.c', name: 'A', picture: '' }).accessToken}`;
const TEXT = 'i wnat to go to delhi';

function makeApp() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));
  app.use(safetyRequests);
  app.use('/v1/device-ai', deviceAiRouter);
  app.use(errorMiddleware);
  return app;
}

function item(text = TEXT, extra: Record<string, unknown> = {}) {
  const at = text.indexOf('wnat');
  return {
    text,
    language: 'en',
    model: 'gemini-nano',
    engine: 'chrome-prompt-api',
    promptVersion: 'min-1',
    fieldId: 'editor',
    trigger: 'pause',
    fixedText: text.replace('wnat', 'want'),
    corrections: at >= 0 ? [{ start: at, end: at + 4, original: 'wnat', replacement: 'want', errorType: 'spelling' }] : [],
    latencyMs: 2400,
    checkedAt: new Date().toISOString(),
    ...extra,
  };
}

const post = (app: express.Express, uid: string, items: unknown[]) =>
  request(app).post('/v1/device-ai/results').set('Authorization', bearer(uid)).send({ platform: 'web', appVersion: '1.0.0', items });

const answerOf = (row: SafetyTextRow) => JSON.parse(decryptTextRow(row).output!) as Record<string, unknown>;
const inputOf = (row: SafetyTextRow) => JSON.parse(decryptTextRow(row).input!) as { text: string };

beforeEach(() => {
  written.requests.length = 0;
  written.texts.length = 0;
  jest.clearAllMocks();
  sharedCounter.clearMemory();
  _clearSafetyUserSnapshotCache();
  safety._setSinkForTests(fakeSink);
  setKey(`v1:${randomBytes(32).toString('base64')}`);
  mockGetProfile.mockResolvedValue({ ageGroup: '25_34', consent: { analytics: true, research: true } });
  mockGetAccess.mockResolvedValue({ plan: 'premium', words: { period: 'month', words: null, maxChars: null } });
});

afterAll(() => {
  safety._setSinkForTests(null);
  setKey(undefined);
});

describe('POST /v1/device-ai/results', () => {
  it('is tracked by the safety layer but not as a server AI text feature', () => {
    expect(SAFETY_TRACKED.test('/v1/device-ai/results')).toBe(true);
    // The router writes its own text rows; the generic one would store the request JSON again.
    expect(TEXT_FEATURES.test('/v1/device-ai/results')).toBe(false);
  });

  it('needs sign-in (401) and stores no text', async () => {
    const res = await request(makeApp()).post('/v1/device-ai/results').send({ platform: 'web', items: [item()] });
    expect(res.status).toBe(401);
    await safety.flush();
    expect(written.texts).toHaveLength(0);
  });

  it('stores the text and the model answer encrypted, research_ok with consent', async () => {
    const res = await post(makeApp(), 'u1', [item()]);
    expect(res.status).toBe(202);
    expect(res.body.data).toEqual({ accepted: 1, dropped: 0, stored: true });
    await safety.flush();
    expect(written.texts).toHaveLength(1);
    const row = written.texts[0]!;
    expect(row).toMatchObject({ uid: 'u1', feature: DEVICE_AI_FEATURE, language: 'en', research_ok: true, under_18: false });
    // Encrypted at rest: the plain text is in no column.
    expect(JSON.stringify(row)).not.toContain('wnat');
    expect(inputOf(row).text).toBe(TEXT);
    expect(answerOf(row)).toMatchObject({
      source: 'client',
      model: 'gemini-nano',
      engine: 'chrome-prompt-api',
      prompt_version: 'min-1',
      platform: 'web',
      trigger: 'pause',
      fixed_text: 'i want to go to delhi',
      corrections: [{ start: 2, end: 6, original: 'wnat', replacement: 'want', error_type: 'spelling' }],
    });
  });

  it('without research consent the row is analytics only (research_ok false)', async () => {
    mockGetProfile.mockResolvedValue({ ageGroup: '25_34', consent: { analytics: true, research: false } });
    await post(makeApp(), 'u2', [item()]);
    await safety.flush();
    expect(written.texts[0]).toMatchObject({ feature: DEVICE_AI_FEATURE, research_ok: false });
  });

  it('an under-18 user is never research, even with consent', async () => {
    mockGetProfile.mockResolvedValue({ ageGroup: 'under_18', consent: { analytics: true, research: true } });
    await post(makeApp(), 'u3', [item()]);
    await safety.flush();
    expect(written.texts[0]).toMatchObject({ research_ok: false, under_18: true });
  });

  it('keeps only the final draft of one field', async () => {
    const app = makeApp();
    for (const t of ['i wnat', 'i wnat to go', TEXT]) await post(app, 'u4', [item(t)]);
    await safety.flush();
    expect(written.texts).toHaveLength(1);
    expect(inputOf(written.texts[0]!).text).toBe(TEXT);
    expect(written.texts[0]!.superseded).toBe(2);
  });

  it('records the call with provider "device", the model and no words charged', async () => {
    await post(makeApp(), 'u5', [item()]);
    await safety.flush();
    const call = written.requests.find((r) => r.endpoint.startsWith('/v1/device-ai'));
    expect(call).toMatchObject({ provider: 'device', model: 'gemini-nano', status: 202 });
    expect(call!.words_charged ?? 0).toBe(0);
  });

  it('drops checks queued offline for more than 7 days', async () => {
    const old = new Date(Date.now() - DEVICE_AI_LIMITS.maxAgeMs - 60_000).toISOString();
    const res = await post(makeApp(), 'u6', [item(TEXT, { checkedAt: old, fieldId: 'a' }), item('she go home', { fieldId: 'b' })]);
    expect(res.body.data).toEqual({ accepted: 1, dropped: 1, stored: true });
    await safety.flush();
    expect(written.texts.map((r) => inputOf(r).text)).toEqual(['she go home']);
  });

  it('answers stored: false and keeps nothing when the text key is missing', async () => {
    setKey(undefined);
    const res = await post(makeApp(), 'u7', [item()]);
    expect(res.status).toBe(202);
    expect(res.body.data.stored).toBe(false);
    await safety.flush();
    expect(written.texts).toHaveLength(0);
  });

  it.each([
    ['no items', []],
    ['a correction outside the text', [item(TEXT, { corrections: [{ start: 0, end: 999, original: 'x', replacement: 'y', errorType: 'spelling' }] })]],
    ['a long model name carrying text', [item(TEXT, { model: 'this is not a code at all' })]],
    ['a model that is not an on-device one', [item(TEXT, { model: 'gpt-4o' })]],
    ['an unknown engine', [item(TEXT, { engine: 'server' })]],
    ['an unknown field', [{ ...item(), extra: 'x' }]],
  ])('refuses %s (422)', async (_name, items) => {
    const res = await post(makeApp(), 'u8', items);
    expect(res.status).toBe(422);
  });

  it('refuses a text over the plan limit (413) and stores nothing', async () => {
    mockGetAccess.mockResolvedValue({ plan: 'free', words: { period: 'day', words: 500, maxChars: 10 } });
    const res = await post(makeApp(), 'u9', [item()]);
    expect(res.status).toBe(413);
    await safety.flush();
    expect(written.texts).toHaveLength(0);
  });

  it('rate-limits batches per minute', async () => {
    const app = makeApp();
    for (let i = 0; i < DEVICE_AI_PER_MINUTE; i++) expect((await post(app, 'u10', [item(`text ${i}`, { corrections: [] })])).status).toBe(202);
    expect((await post(app, 'u10', [item()])).status).toBe(429);
  });

  it('never logs the text', async () => {
    const spies = (['info', 'warn', 'error', 'debug'] as const).map((l) => jest.spyOn(logger, l));
    await post(makeApp(), 'u11', [item()]);
    await safety.flush();
    for (const s of spies) for (const call of s.mock.calls) expect(JSON.stringify(call)).not.toContain('wnat');
  });
});
