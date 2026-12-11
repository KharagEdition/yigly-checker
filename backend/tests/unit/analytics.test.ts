/**
 * Analytics: the in-memory queue/flush, the /v1/events endpoint, consent handling,
 * and the per-request server event. The BigQuery sink is replaced by a fake.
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

import express from 'express';
import request from 'supertest';
import { analytics, type CheckResultRow, type EventRow } from '../../src/analytics/analytics.service';
import { _clearEventUserContextCache } from '../../src/analytics/user-context';
import eventsRouter from '../../src/modules/events/events.router';
import { apiRequestEvents } from '../../src/middleware/analytics.middleware';
import { errorMiddleware } from '../../src/middleware/error.middleware';
import { createTokenPair } from '../../src/utils/jwt';

const written: EventRow[] = [];
const fakeSink = { write: jest.fn(async (rows: EventRow[]) => void written.push(...rows)), ensureTable: jest.fn() };

const bearer = (uid = 'u1') =>
  `Bearer ${createTokenPair({ uid, email: 'a@b.c', name: 'A', picture: '' }).accessToken}`;

function app() {
  const a = express();
  a.use(express.json());
  a.use(apiRequestEvents);
  a.use('/v1/events', eventsRouter);
  a.post('/v1/grammar/check', (req, res) => {
    req.user = { uid: 'u1', email: '', name: '', picture: '' };
    res.status(200).json({ ok: true });
  });
  a.use(errorMiddleware);
  return a;
}

beforeEach(() => {
  written.length = 0;
  jest.clearAllMocks();
  _clearEventUserContextCache();
  analytics._setSinkForTests(fakeSink);
  mockGetAccess.mockResolvedValue({ role: 'tester', tier: 'paid', groupId: 'qa-team' });
  mockGetProfile.mockResolvedValue({ ageGroup: '25_34', country: 'IN', consent: { analytics: true } });
});

afterAll(() => analytics._setSinkForTests(null));

describe('analytics service', () => {
  it('does nothing when no sink is configured', async () => {
    analytics._setSinkForTests(null);
    analytics.track({ event: 'api_request' });
    await analytics.flush();
    expect(analytics._queueLengthForTests()).toBe(0);
    expect(fakeSink.write).not.toHaveBeenCalled();
  });

  it('queues and writes events in one batch', async () => {
    analytics.track({ event: 'api_request', props: { feature: 'grammar' } });
    analytics.track({ event: 'user_logged_in' });
    expect(fakeSink.write).not.toHaveBeenCalled();
    await analytics.flush();
    expect(fakeSink.write).toHaveBeenCalledTimes(1);
    expect(written.map((r) => r.event)).toEqual(['api_request', 'user_logged_in']);
    expect(written[0]).toMatchObject({ source: 'server', platform: 'server' });
    expect(written[0].event_id).toMatch(/[0-9a-f-]{36}/);
  });

  it('drops a failed batch without throwing', async () => {
    fakeSink.write.mockRejectedValueOnce(new Error('bigquery down'));
    analytics.track({ event: 'api_request' });
    await expect(analytics.flush()).resolves.toBeUndefined();
    expect(analytics._queueLengthForTests()).toBe(0);
  });

  it('check results (rules vs AI) are queued and written in their own batch; a failed write does not drop events', async () => {
    const checks: CheckResultRow[] = [];
    const sink = { ...fakeSink, writeCheckResults: jest.fn(async (r: CheckResultRow[]) => void checks.push(...r)) };
    analytics._setSinkForTests(sink);
    const row = (user_id: string | null) => ({ row_id: `r-${user_id}`, user_id }) as unknown as CheckResultRow;
    analytics.trackCheckResult(row('u1'));
    analytics.trackCheckResult(row('u2'));
    await analytics.eraseUser('u2'); // account deletion drops queued rows too
    analytics.track({ event: 'api_request' });
    await analytics.flush();
    expect(checks.map((r) => r.user_id)).toEqual(['u1']);
    expect(written.map((r) => r.event)).toEqual(['api_request']);

    sink.writeCheckResults.mockRejectedValueOnce(new Error('no table'));
    analytics.trackCheckResult(row('u3'));
    analytics.track({ event: 'user_logged_in' });
    await expect(analytics.flush()).resolves.toBeUndefined();
    expect(written.map((r) => r.event)).toEqual(['api_request', 'user_logged_in']);
  });

  it('self test reports success and failure', async () => {
    expect(await analytics.selfTest()).toMatchObject({ ok: true });
    fakeSink.write.mockRejectedValueOnce(new Error('Permission denied'));
    expect(await analytics.selfTest()).toMatchObject({ ok: false, error: expect.stringContaining('Permission denied') });
    analytics._setSinkForTests(null);
    expect(await analytics.selfTest()).toMatchObject({ ok: false, sink: 'none' });
  });
});

describe('POST /v1/events', () => {
  const batch = {
    platform: 'web',
    anonId: 'anon-1',
    sessionId: 's-1',
    appVersion: '1.0.0',
    events: [
      { event: 'screen_viewed', screen: 'editor' },
      { event: 'suggestion_accepted', props: { type: 'spelling', language: 'bo' } },
    ],
  };

  it('accepts an anonymous batch', async () => {
    const res = await request(app()).post('/v1/events').send(batch);
    expect(res.status).toBe(202);
    await analytics.flush();
    expect(written).toHaveLength(2);
    expect(written[0]).toMatchObject({
      event: 'screen_viewed', source: 'client', platform: 'web', anon_id: 'anon-1', screen: 'editor', user_id: null,
    });
    expect(written[1].props).toEqual({ type: 'spelling', language: 'bo' });
  });

  it('stamps user id, role, tier, group, age group and country for a signed-in user', async () => {
    await request(app()).post('/v1/events').set('Authorization', bearer('u7')).send(batch);
    await analytics.flush();
    expect(written[0]).toMatchObject({
      user_id: 'u7', role: 'tester', tier: 'paid', group_id: 'qa-team', age_group: '25_34', country: 'IN',
    });
  });

  it('leaves out user id, age group and country when analytics consent is off', async () => {
    mockGetProfile.mockResolvedValue({ ageGroup: 'under_18', country: 'IN', consent: { analytics: false } });
    await request(app()).post('/v1/events').set('Authorization', bearer('kid')).send(batch);
    await analytics.flush();
    expect(written[0]).toMatchObject({ user_id: null, age_group: null, country: null });
  });

  it('treats a bad token as anonymous, not as an error', async () => {
    const res = await request(app()).post('/v1/events').set('Authorization', 'Bearer nonsense').send(batch);
    expect(res.status).toBe(202);
  });

  it('rejects unknown event names, nested props and oversized batches', async () => {
    const a = app();
    expect((await request(a).post('/v1/events').send({ ...batch, events: [{ event: 'clicked_thing' }] })).status).toBe(422);
    expect(
      (await request(a).post('/v1/events').send({ ...batch, events: [{ event: 'cta_clicked', props: { a: { b: 1 } } }] }))
        .status,
    ).toBe(422);
    const many = Array.from({ length: 51 }, () => ({ event: 'app_opened' }));
    expect((await request(a).post('/v1/events').send({ ...batch, events: many })).status).toBe(422);
    expect((await request(a).post('/v1/events').send({ ...batch, platform: 'server' })).status).toBe(422);
  });

  it('replaces a client timestamp that is more than a day off', async () => {
    await request(app())
      .post('/v1/events')
      .send({ ...batch, events: [{ event: 'app_opened', ts: '2001-01-01T00:00:00.000Z' }] });
    await analytics.flush();
    expect(Date.parse(written[0].ts)).toBeGreaterThan(Date.parse('2026-01-01'));
  });
});

describe('api_request server event', () => {
  it('records feature, status, latency and text length — not the text', async () => {
    await request(app()).post('/v1/grammar/check').send({ text: 'secret words here', language: 'en' });
    await new Promise((r) => setTimeout(r, 20));
    await analytics.flush();
    const e = written.find((r) => r.event === 'api_request')!;
    expect(e.props).toMatchObject({ feature: 'grammar', status: 200, ok: true, text_chars: 17, language: 'en' });
    expect(JSON.stringify(e)).not.toContain('secret words');
  });

  it('a normal answer has fallback null', async () => {
    await request(app()).post('/v1/grammar/check').send({ text: 'hi', language: 'en' });
    await new Promise((r) => setTimeout(r, 20));
    await analytics.flush();
    expect(written.find((r) => r.event === 'api_request')!.props).toMatchObject({ ok: true, fallback: null });
  });

  it('a rules answer because the AI failed (200, fallback "rules") is recorded not ok, with the flag', async () => {
    const a = express();
    a.use(express.json());
    a.use(apiRequestEvents);
    a.post('/v1/grammar/check-v2', (_req, res) => {
      res.status(200).json({ success: true, data: { corrections: [], fallback: 'rules', meta: { model: 'rules', provider: 'rules' } } });
    });
    await request(a).post('/v1/grammar/check-v2').send({ text: 'secret words here' });
    await new Promise((r) => setTimeout(r, 20));
    await analytics.flush();
    const e = written.find((r) => r.event === 'api_request')!;
    expect(e.props).toMatchObject({ status: 200, ok: false, fallback: 'rules', model: 'rules', fair_use: false });
    expect(JSON.stringify(e)).not.toContain('secret words');
  });

  it('a rules answer over the fair-use limit (no model tried) is marked fair_use, so it is not counted as an AI failure', async () => {
    const a = express();
    a.use(express.json());
    a.use(apiRequestEvents);
    a.post('/v1/grammar/check-v2', (_req, res) => {
      res.status(200).json({ success: true, data: { corrections: [], fallback: 'rules', fairUse: { limited: true, windowHours: 5 } } });
    });
    await request(a).post('/v1/grammar/check-v2').send({ text: 'secret words here' });
    await new Promise((r) => setTimeout(r, 20));
    await analytics.flush();
    const e = written.find((r) => r.event === 'api_request')!;
    expect(e.props).toMatchObject({ status: 200, fallback: 'rules', fair_use: true });
  });
});
