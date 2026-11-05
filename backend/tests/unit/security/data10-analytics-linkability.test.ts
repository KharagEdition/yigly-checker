// Security audit 2026-11-04 — DATA-10 regression: events of users who are under 18, have analytics
// consent off, or have no profile yet carry no linkable ids (anon_id, session_id, device, request
// id); event props and screen hold codes, never prose.

jest.mock('../../../src/config/firebase', () => ({ firestoreDb: { collection: jest.fn() }, firebaseAuth: {} }));
const mockGetProfile = jest.fn();
jest.mock('../../../src/services/access.service', () => ({
  accessService: { getAccess: jest.fn().mockResolvedValue({ role: 'user', tier: 'free', groupId: null }), invalidate: jest.fn() },
}));
jest.mock('../../../src/repositories/profile.repository', () => ({
  profileRepository: { get: (...a: unknown[]) => mockGetProfile(...a) },
}));

import express from 'express';
import request from 'supertest';
import { analytics, type EventRow } from '../../../src/analytics/analytics.service';
import { _clearEventUserContextCache, forgetEventUserContext, userFields } from '../../../src/analytics/user-context';
import eventsRouter from '../../../src/modules/events/events.router';
import { apiRequestEvents } from '../../../src/middleware/analytics.middleware';
import { errorMiddleware } from '../../../src/middleware/error.middleware';
import { createTokenPair } from '../../../src/utils/jwt';

const written: EventRow[] = [];
const sink = { write: jest.fn(async (rows: EventRow[]) => void written.push(...rows)) };
const bearer = (uid: string) =>
  `Bearer ${createTokenPair({ uid, email: 'a@b.c', name: 'A', picture: '' }).accessToken}`;

function app() {
  const a = express();
  a.use(express.json());
  a.use(apiRequestEvents);
  a.use('/v1/events', eventsRouter);
  a.use(errorMiddleware);
  return a;
}

const batch = {
  platform: 'android',
  anonId: 'anon-forever',
  sessionId: 'sess-1',
  osVersion: '15',
  deviceModel: 'Pixel 9',
  events: [{ event: 'screen_viewed', screen: 'editor' }],
};

beforeEach(() => {
  written.length = 0;
  jest.clearAllMocks();
  _clearEventUserContextCache();
  analytics._setSinkForTests(sink);
});
afterAll(() => analytics._setSinkForTests(null));

describe('DATA-10: unlinkable events without consent', () => {
  it.each([
    ['under 18 with consent switched on', { ageGroup: 'under_18', consent: { analytics: true } }],
    ['analytics consent off', { ageGroup: '25_34', consent: { analytics: false } }],
    ['no profile yet', null],
  ])('drops user and linkable ids when the user is %s', async (_name, profile) => {
    mockGetProfile.mockResolvedValue(profile);
    await request(app()).post('/v1/events').set('Authorization', bearer('u1')).send(batch);
    await analytics.flush();
    const e = written.find((r) => r.event === 'screen_viewed')!;
    expect(e).toMatchObject({
      user_id: null, anon_id: null, session_id: null, device_model: null, os_version: null,
      request_id: null, age_group: null, country: null,
    });
    expect(e).toMatchObject({ platform: 'android', screen: 'editor' }); // still countable
  });

  it('keeps the ids for an adult with consent on', async () => {
    mockGetProfile.mockResolvedValue({ ageGroup: '25_34', country: 'IN', consent: { analytics: true } });
    await request(app()).post('/v1/events').set('Authorization', bearer('u1')).send(batch);
    await analytics.flush();
    expect(written[0]).toMatchObject({ user_id: 'u1', anon_id: 'anon-forever', session_id: 'sess-1', device_model: 'Pixel 9' });
  });

  it('applies a consent change at once, not after the cache minute', async () => {
    mockGetProfile.mockResolvedValue({ ageGroup: '25_34', consent: { analytics: true } });
    expect((await userFields('u1')).user_id).toBe('u1');
    mockGetProfile.mockResolvedValue({ ageGroup: '25_34', consent: { analytics: false } });
    forgetEventUserContext('u1');
    expect((await userFields('u1')).user_id).toBeNull();
  });
});

describe('DATA-10: props and screen are codes, not prose', () => {
  it('stores prose and non-ASCII prop values as null, keeps codes, numbers and flags', async () => {
    await request(app())
      .post('/v1/events')
      .send({
        ...batch,
        events: [{
          event: 'error_shown',
          screen: 'my secret sentence here',
          props: { code: 'QUOTA_EXCEEDED', language: 'bo', note: 'I lost my phone today', bo: 'བཀྲ་ཤིས', count: 3, ok: true },
        }],
      })
      .expect(202);
    await analytics.flush();
    expect(written[0].props).toEqual({ code: 'QUOTA_EXCEEDED', language: 'bo', note: null, bo: null, count: 3, ok: true });
    expect(written[0].screen).toBeNull();
  });

  it('rejects prop names that are not identifiers', async () => {
    const res = await request(app())
      .post('/v1/events')
      .send({ ...batch, events: [{ event: 'cta_clicked', props: { 'my secret sentence': 1 } }] });
    expect(res.status).toBe(422);
  });
});
