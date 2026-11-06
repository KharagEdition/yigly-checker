// Security audit 2026-11-04, BE-7: the unauthenticated /v1/feedback and /v1/events accepted bodies of
// about 260 KB into Firestore and BigQuery with no per-identity cap. Regression test for the fix: a
// body-size cap (413), stored feedback text clipped, and daily caps per IP, per user and site-wide.

jest.mock('../../../src/config/firebase', () => ({ firestoreDb: { collection: jest.fn() }, firebaseAuth: {} }));
jest.mock('../../../src/repositories/feedback.repository');
// Feedback text is kept only for a report from a signed-in adult with analytics consent (DATA-2),
// so the clipping tests send one.
jest.mock('../../../src/repositories/profile.repository', () => ({
  profileRepository: { get: jest.fn().mockResolvedValue({ ageGroup: '25_34', consent: { analytics: true } }) },
}));

import express from 'express';
import request from 'supertest';
import feedbackRouter from '../../../src/modules/feedback/feedback.router';
import eventsRouter from '../../../src/modules/events/events.router';
import { dailyCaps } from '../../../src/middleware/write-caps.middleware';
import { errorMiddleware } from '../../../src/middleware/error.middleware';
import { feedbackRepository } from '../../../src/repositories/feedback.repository';
import { FEEDBACK_SUGGESTIONS_KEEP, FEEDBACK_TEXT_KEEP } from '../../../src/modules/feedback/feedback.schema';
import { sharedCounter } from '../../../src/utils/shared-counter';
import { createTokenPair } from '../../../src/utils/jwt';

const repo = feedbackRepository as jest.Mocked<typeof feedbackRepository>;

function app() {
  const a = express();
  a.set('trust proxy', 1);
  a.use(express.json({ limit: '1mb' })); // as in src/app.ts
  a.use('/v1/feedback', feedbackRouter);
  a.use('/v1/events', eventsRouter);
  a.use(errorMiddleware);
  return a;
}

const bearer = (uid: string) =>
  `Bearer ${createTokenPair({ uid, email: 'a@b.c', name: 'A', picture: '' }).accessToken}`;

const feedback = { feature: 'grammar', platform: 'web', rating: 'down' };

beforeEach(() => {
  jest.clearAllMocks();
  sharedCounter.clearMemory();
  repo.newId.mockReturnValue('fb1');
  repo.create.mockImplementation(async (d) => d);
});

describe('BE-7: /v1/feedback', () => {
  it('refuses a 250 KB body with 413 and stores nothing', async () => {
    const res = await request(app())
      .post('/v1/feedback')
      .set('X-Forwarded-For', '10.0.0.1')
      .send({ ...feedback, comment: 'x', padding: 'a'.repeat(250 * 1024) });
    expect(res.status).toBe(413);
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('still accepts the largest report the apps send, but stores only the first 5,000 characters of each text', async () => {
    const res = await request(app())
      .post('/v1/feedback')
      .set('X-Forwarded-For', '10.0.0.2')
      .set('Authorization', bearer('adult'))
      .send({
        ...feedback,
        issues: ['missed_error'],
        inputText: 'i'.repeat(10_000),
        outputText: 'o'.repeat(20_000),
        expectedText: 'e'.repeat(20_000),
        suggestions: Array.from({ length: 200 }, () => ({ original: 'x'.repeat(500), replacement: 'y', type: 'spelling' })),
      });
    expect(res.status).toBe(201);
    const stored = repo.create.mock.calls[0][0];
    expect(stored.inputText).toHaveLength(FEEDBACK_TEXT_KEEP);
    expect(stored.outputText).toHaveLength(FEEDBACK_TEXT_KEEP);
    expect(stored.expectedText).toHaveLength(FEEDBACK_TEXT_KEEP);
    expect(stored.suggestions).toHaveLength(FEEDBACK_SUGGESTIONS_KEEP);
    expect(stored.suggestions![0].original).toHaveLength(200);
  });

  it('does not cut a surrogate pair in half', async () => {
    await request(app())
      .post('/v1/feedback')
      .set('X-Forwarded-For', '10.0.0.3')
      .set('Authorization', bearer('adult'))
      .send({ ...feedback, issues: ['missed_error'], inputText: 'a'.repeat(FEEDBACK_TEXT_KEEP - 1) + '😀😀' });
    const stored = repo.create.mock.calls[0][0];
    expect(stored.inputText).toBe('a'.repeat(FEEDBACK_TEXT_KEEP - 1));
  });
});

describe('BE-7: /v1/events', () => {
  it('refuses a body over 64 KB with 413', async () => {
    const res = await request(app())
      .post('/v1/events')
      .set('X-Forwarded-For', '10.0.0.4')
      .send({ platform: 'web', events: [{ event: 'screen_viewed' }], padding: 'a'.repeat(70 * 1024) });
    expect(res.status).toBe(413);
  });

  it('accepts a normal batch', async () => {
    const res = await request(app())
      .post('/v1/events')
      .set('X-Forwarded-For', '10.0.0.5')
      .send({ platform: 'web', events: [{ event: 'screen_viewed', screen: 'editor' }] });
    expect(res.status).toBe(202);
  });
});

describe('BE-7: daily caps', () => {
  function capped(caps: { perIp: number; perUser: number; global: number }) {
    const a = express();
    a.set('trust proxy', 1);
    a.post('/', dailyCaps({ name: 'test', ...caps, code: 'RATE_LIMITED', message: 'Too many.' }), (_req, res) => {
      res.status(201).end();
    });
    a.use(errorMiddleware);
    return a;
  }

  it('caps one anonymous IP per day', async () => {
    const a = capped({ perIp: 2, perUser: 100, global: 100 });
    const codes = [];
    for (let i = 0; i < 3; i++) codes.push((await request(a).post('/').set('X-Forwarded-For', '10.1.0.1')).status);
    expect(codes).toEqual([201, 201, 429]);
    expect((await request(a).post('/').set('X-Forwarded-For', '10.1.0.2')).status).toBe(201);
  });

  it('caps one signed-in user per day, whatever the IP', async () => {
    const a = capped({ perIp: 100, perUser: 2, global: 100 });
    const auth = bearer('u1');
    const codes = [];
    for (let i = 0; i < 3; i++) {
      codes.push((await request(a).post('/').set('X-Forwarded-For', `10.2.0.${i}`).set('Authorization', auth)).status);
    }
    expect(codes).toEqual([201, 201, 429]);
  });

  it('counts a signed-in user per account, not against the shared IP', async () => {
    const a = capped({ perIp: 1, perUser: 100, global: 100 });
    expect((await request(a).post('/').set('X-Forwarded-For', '10.4.0.1')).status).toBe(201);
    expect((await request(a).post('/').set('X-Forwarded-For', '10.4.0.1')).status).toBe(429);
    expect((await request(a).post('/').set('X-Forwarded-For', '10.4.0.1').set('Authorization', bearer('u2'))).status).toBe(201);
  });

  it('caps the whole site per day', async () => {
    const a = capped({ perIp: 100, perUser: 100, global: 3 });
    const codes = [];
    for (let i = 0; i < 4; i++) codes.push((await request(a).post('/').set('X-Forwarded-For', `10.3.0.${i}`)).status);
    expect(codes).toEqual([201, 201, 201, 429]);
  });
});
