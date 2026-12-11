/**
 * Plan step 5 (docs/analytics/ANALYTICS-PLAN.md §5): the new api_request fields (words charged, fix
 * count, engine, cache hit) and the server events word_limit_reached, rate_limited, blocked_request
 * and ai_failed. The BigQuery sink is a fake; nothing leaves the process.
 */

jest.mock('../../src/config/firebase', () => ({ firestoreDb: { collection: jest.fn() }, firebaseAuth: {} }));

const mockGetAccess = jest.fn();
const mockGetProfile = jest.fn();
jest.mock('../../src/services/access.service', () => ({
  accessService: { getAccess: (...a: unknown[]) => mockGetAccess(...a), invalidate: jest.fn(), invalidateAll: jest.fn() },
}));
jest.mock('../../src/repositories/profile.repository', () => ({
  profileRepository: { get: (...a: unknown[]) => mockGetProfile(...a) },
}));

import express, { type Request, type Response, type NextFunction } from 'express';
import request from 'supertest';
import { analytics, type EventRow } from '../../src/analytics/analytics.service';
import { _clearEventUserContextCache } from '../../src/analytics/user-context';
import { aiFailureMeta } from '../../src/analytics/ai-failure-meta';
import { SERVER_EVENTS } from '../../src/analytics/event-names';
import { apiRequestEvents, cacheHitOf, engineOf, fixCountOf } from '../../src/middleware/analytics.middleware';
import { _clearServerEventsForTests, areaOf, classify, serverEvents } from '../../src/middleware/server-events.middleware';
import { AppError, errorMiddleware } from '../../src/middleware/error.middleware';
import { markAiFailed } from '../../src/middleware/word-quota.middleware';

const written: EventRow[] = [];
const fakeSink = { write: jest.fn(async (rows: EventRow[]) => void written.push(...rows)), ensureTable: jest.fn() };

const SECRET = 'my secret sentence';

/** Sets req.id and req.user like requestIdMiddleware and authMiddleware do. */
function as(uid: string | null, id = 'req-1') {
  return (req: Request, _res: Response, next: NextFunction) => {
    req.id = id;
    if (uid) req.user = { uid, email: '', name: '', picture: '' };
    next();
  };
}

function app(uid: string | null, mount: (a: express.Express) => void, id?: string) {
  const a = express();
  a.use(express.json());
  a.use(as(uid, id));
  a.use('/v1', serverEvents);
  a.use(apiRequestEvents);
  mount(a);
  a.use(errorMiddleware);
  return a;
}

async function events(): Promise<EventRow[]> {
  await new Promise((r) => setTimeout(r, 20));
  await analytics.flush();
  return written;
}

beforeEach(() => {
  written.length = 0;
  jest.clearAllMocks();
  _clearEventUserContextCache();
  _clearServerEventsForTests();
  aiFailureMeta._clearForTests();
  analytics._setSinkForTests(fakeSink);
  mockGetAccess.mockResolvedValue({ role: 'user', tier: 'free', groupId: null });
  mockGetProfile.mockResolvedValue({ ageGroup: '25_34', country: 'IN', consent: { analytics: true } });
});

afterAll(() => analytics._setSinkForTests(null));

describe('event names', () => {
  it('lists the new server events', () => {
    expect(SERVER_EVENTS).toEqual(expect.arrayContaining(['word_limit_reached', 'rate_limited', 'blocked_request', 'ai_failed']));
  });
});

describe('api_request: words charged, fix count, engine, cache hit', () => {
  it('pure helpers read the answer', () => {
    const ok = { success: true, data: { corrections: [{}, {}], meta: { cached: true, provider: 'openrouter' } } };
    expect(fixCountOf(200, ok)).toBe(2);
    expect(fixCountOf(500, ok)).toBeNull();
    expect(fixCountOf(200, { data: { text: 'x' } })).toBeNull();
    expect(cacheHitOf(200, ok)).toBe(true);
    expect(cacheHitOf(200, { data: {} })).toBeNull();
    expect(engineOf('/v1/grammar/check-v2', 200, ok, null)).toBe('ai');
    expect(engineOf('/v1/grammar/check-v2', 200, ok, 'rules')).toBe('rules_fallback');
    expect(engineOf('/v1/grammar/quick', 200, ok, null)).toBe('quick');
    expect(engineOf('/v1/grammar/check-v2', 200, { data: { engine: 'languagetool' } }, null)).toBe('languagetool');
    expect(engineOf('/v1/grammar/check-v2', 429, ok, null)).toBeNull();
  });

  it('a grammar answer records words charged, fixes, engine and cache hit, and no estimated_tokens', async () => {
    const a = app('u1', (x) =>
      x.post('/v1/grammar/check-v2', (req, res) => {
        req.chargedWords = 3;
        res.json({ success: true, data: { corrections: [{ original: SECRET }], meta: { cached: false, model: 'm', provider: 'p' } } });
      }),
    );
    await request(a).post('/v1/grammar/check-v2').send({ text: SECRET });
    const e = (await events()).find((r) => r.event === 'api_request')!;
    expect(e.props).toMatchObject({ words_charged: 3, fix_count: 1, engine: 'ai', cache_hit: false });
    expect(e.props).not.toHaveProperty('estimated_tokens');
    expect(JSON.stringify(written)).not.toContain(SECRET);
  });

  it('a refunded request (AI failed, rules answered) counts 0 words and engine rules_fallback', async () => {
    const a = app('u1', (x) =>
      x.post('/v1/grammar/check-v2', (req, res) => {
        req.chargedWords = 5;
        markAiFailed(res);
        res.json({ success: true, data: { corrections: [], fallback: 'rules', meta: { model: 'rules', provider: 'rules', cached: false } } });
      }),
    );
    await request(a).post('/v1/grammar/check-v2').send({ text: SECRET });
    const e = (await events()).find((r) => r.event === 'api_request')!;
    expect(e.props).toMatchObject({ words_charged: 0, fix_count: 0, engine: 'rules_fallback' });
  });

  it('the quick check has no words charged and engine quick', async () => {
    const a = app('u1', (x) => x.post('/v1/grammar/quick', (_req, res) => res.json({ success: true, data: { corrections: [{}], meta: { cached: false } } })));
    await request(a).post('/v1/grammar/quick').send({ text: SECRET });
    const e = (await events()).find((r) => r.event === 'api_request')!;
    expect(e.props).toMatchObject({ words_charged: null, fix_count: 1, engine: 'quick' });
  });
});

describe('server events', () => {
  it('classify: a failed streamed answer (200, no JSON body) is an ai_failed from its noted code', () => {
    expect(classify(200, undefined, '/v1/reply', 'AI_TIMEOUT')).toMatchObject({ event: 'ai_failed', props: { area: 'reply', error_code: 'AI_TIMEOUT', answered_by_rules: false } });
    expect(classify(200, undefined, '/v1/reply', null)).toBeNull();
    expect(classify(200, undefined, '/v1/reply', 'VALIDATION_ERROR')).toBeNull();
  });

    it('classify: one event per kind, codes only', () => {
    expect(classify(429, { error: { code: 'WORD_LIMIT_REACHED', details: { plan: 'free', limit: 2000 } } }, '/v1/grammar/check', null))
      .toMatchObject({ event: 'word_limit_reached', props: { area: 'grammar', scope: 'words', plan: 'free' } });
    expect(classify(429, { error: { code: 'WORD_LIMIT_REACHED', details: { plan: 'free', scope: 'extras' } } }, '/v1/tone/adjust', null)!.props.scope).toBe('extras');
    expect(classify(429, { error: { code: 'WORD_LIMIT_REACHED', details: { plan: 'premium', limit: null } } }, '/v1/tone', null)!.props.scope).toBe('fair_use');
    expect(classify(429, { error: { code: 'USER_RATE_LIMIT_EXCEEDED' } }, '/v1/grammar/check', null)).toMatchObject({ event: 'rate_limited', props: { code: 'USER_RATE_LIMIT_EXCEEDED' } });
    expect(classify(403, { error: { code: 'ACCOUNT_SUSPENDED' } }, '/v1/tone', null)!.event).toBe('blocked_request');
    expect(classify(403, { error: { code: 'TIER_REQUIRED' } }, '/v1/tone', null)).toBeNull();
    expect(classify(504, { error: { code: 'AI_TIMEOUT' } }, '/v1/try/grammar', null)).toMatchObject({
      event: 'ai_failed',
      props: { feature: 'try_grammar', error_code: 'AI_TIMEOUT', answered_by_rules: false },
    });
    expect(classify(200, { data: { fallback: 'rules' } }, '/v1/grammar/check-v2', 'AI_UNAVAILABLE')).toMatchObject({
      event: 'ai_failed',
      props: { error_code: 'AI_UNAVAILABLE', answered_by_rules: true },
    });
    expect(classify(200, { data: { corrections: [] } }, '/v1/grammar/check-v2', null)).toBeNull();
  });

  it('area keeps only the first path segment, never an id', () => {
    expect(areaOf('/v1/documents/AbC123xyz?x=1')).toBe('documents');
    expect(areaOf('/v1/%20weird')).toBeNull();
  });

  it('word_limit_reached from a refused request, with the user (consent on)', async () => {
    const a = app('u1', (x) =>
      x.post('/v1/grammar/check', (_req, _res, next) =>
        next(new AppError('WORD_LIMIT_REACHED', 'used up', 429, { plan: 'free', used: 2000, limit: 2000 })),
      ),
    );
    await request(a).post('/v1/grammar/check').send({ text: SECRET });
    const e = (await events()).find((r) => r.event === 'word_limit_reached')!;
    expect(e).toMatchObject({ user_id: 'u1', source: 'server', props: { area: 'grammar', scope: 'words', plan: 'free', signed_in: true } });
    expect(JSON.stringify(written)).not.toContain(SECRET);
  });

  it('no user id when analytics consent is off, or the user is under 18', async () => {
    mockGetProfile.mockResolvedValue({ ageGroup: 'under_18', country: 'IN', consent: { analytics: true } });
    const a = app('kid', (x) => x.post('/v1/tone/adjust', (_req, _res, next) => next(new AppError('ACCOUNT_SUSPENDED', 'no', 403))));
    await request(a).post('/v1/tone/adjust').send({ text: SECRET });
    const e = (await events()).find((r) => r.event === 'blocked_request')!;
    expect(e.user_id).toBeNull();
    expect(e.request_id).toBeNull();
    expect(e.age_group).toBeNull();
  });

  it('rate_limited from a limiter that answers with res.send(object), at most once a minute per user', async () => {
    const a = app('u1', (x) =>
      x.post('/v1/grammar/check', (_req, res) => {
        res.status(429).send({ success: false, error: { code: 'USER_RATE_LIMIT_EXCEEDED', message: 'slow down' } });
      }),
    );
    await request(a).post('/v1/grammar/check').send({ text: SECRET });
    await request(a).post('/v1/grammar/check').send({ text: SECRET });
    const rows = (await events()).filter((r) => r.event === 'rate_limited');
    expect(rows).toHaveLength(1);
    expect(rows[0].props).toMatchObject({ area: 'grammar', code: 'USER_RATE_LIMIT_EXCEEDED' });
  });

  it('ai_failed carries the provider and model that failed last, then forgets them', async () => {
    const a = app('u1', (x) =>
      x.post('/v1/grammar/check', (req, _res, next) => {
        aiFailureMeta.note(req.id, { provider: 'openrouter', model: 'some/model' });
        next(new AppError('AI_UNAVAILABLE', 'down', 503));
      }),
    'req-ai');
    await request(a).post('/v1/grammar/check').send({ text: SECRET });
    const e = (await events()).find((r) => r.event === 'ai_failed')!;
    expect(e.props).toMatchObject({ feature: 'grammar', error_code: 'AI_UNAVAILABLE', provider: 'openrouter', model: 'some/model' });
    expect(aiFailureMeta._sizeForTests()).toBe(0);
    expect(JSON.stringify(written)).not.toContain(SECRET);
  });

  it('a request a later model answered emits no ai_failed and leaves no note', async () => {
    const a = app('u1', (x) =>
      x.post('/v1/grammar/check', (req, res) => {
        aiFailureMeta.note(req.id, { provider: 'a', model: 'first' });
        res.json({ success: true, data: { corrections: [] } });
      }),
    );
    await request(a).post('/v1/grammar/check').send({ text: 'hi' });
    expect((await events()).some((r) => r.event === 'ai_failed')).toBe(false);
    expect(aiFailureMeta._sizeForTests()).toBe(0);
  });

  it('nothing is written when analytics is off', async () => {
    analytics._setSinkForTests(null);
    const a = app('u1', (x) => x.post('/v1/grammar/check', (_req, _res, next) => next(new AppError('ACCOUNT_SUSPENDED', 'no', 403))));
    await request(a).post('/v1/grammar/check').send({ text: 'x' });
    expect(fakeSink.write).not.toHaveBeenCalled();
  });
});
