// Security audit 2026-11-04 — DATA-2 regression: the server keeps feedback text only for a report
// (thumbs down, an issue or a comment) from a signed-in user who is 18+ with analytics consent
// on. A bare thumbs up, an under-18 user, consent off, no profile, or signed out = verdict only,
// with no anon_id / request_id in BigQuery.

jest.mock('../../../src/config/firebase', () => ({ firestoreDb: { collection: jest.fn() }, firebaseAuth: {} }));
jest.mock('../../../src/repositories/feedback.repository');
jest.mock('../../../src/services/access.service', () => ({
  accessService: { getAccess: jest.fn().mockResolvedValue({ role: 'user', tier: 'free', groupId: null }), invalidate: jest.fn() },
}));
const mockGetProfile = jest.fn();
jest.mock('../../../src/repositories/profile.repository', () => ({
  profileRepository: { get: (...a: unknown[]) => mockGetProfile(...a) },
}));

import express from 'express';
import request from 'supertest';
import feedbackRouter from '../../../src/modules/feedback/feedback.router';
import { errorMiddleware } from '../../../src/middleware/error.middleware';
import { analytics, type EventRow, type FeedbackRow } from '../../../src/analytics/analytics.service';
import { _clearEventUserContextCache } from '../../../src/analytics/user-context';
import { feedbackRepository } from '../../../src/repositories/feedback.repository';
import { createTokenPair } from '../../../src/utils/jwt';
import type { FeedbackDoc } from '../../../src/domain/feedback';

const repo = feedbackRepository as jest.Mocked<typeof feedbackRepository>;
const rows: FeedbackRow[] = [];
const events: EventRow[] = [];
const sink = {
  write: jest.fn(async (r: EventRow[]) => void events.push(...r)),
  writeFeedback: jest.fn(async (r: FeedbackRow[]) => void rows.push(...r)),
};

const bearer = (uid: string) =>
  `Bearer ${createTokenPair({ uid, email: 'a@b.c', name: 'A', picture: '' }).accessToken}`;
function app() {
  const a = express();
  a.use(express.json());
  a.use('/v1/feedback', feedbackRouter);
  a.use(errorMiddleware);
  return a;
}

const SECRET = 'my private diary sentence';
const withText = {
  feature: 'grammar',
  platform: 'web',
  anonId: 'anon-1',
  requestId: 'req-1',
  inputText: SECRET,
  outputText: SECRET,
  expectedText: SECRET,
  documentTitle: SECRET,
  suggestions: [{ original: SECRET, replacement: 'x', status: 'accepted' }],
};
const ADULT = { ageGroup: '25_34', consent: { analytics: true } };

const saved = () => repo.create.mock.calls[0][0] as FeedbackDoc;

beforeEach(() => {
  rows.length = 0;
  events.length = 0;
  jest.clearAllMocks();
  _clearEventUserContextCache();
  analytics._setSinkForTests(sink);
  repo.newId.mockReturnValue('fb1');
  repo.create.mockImplementation(async (d) => d);
  mockGetProfile.mockResolvedValue(ADULT);
});
afterAll(() => analytics._setSinkForTests(null));

describe('DATA-2: feedback text needs a report and a profile that allows it', () => {
  it('keeps the text of a report (issues) from an adult with consent, with a retention date', async () => {
    const res = await request(app())
      .post('/v1/feedback')
      .set('Authorization', bearer('u1'))
      .send({ ...withText, rating: 'down', issues: ['missed_error'] });
    expect(res.status).toBe(201);
    expect(res.body.data.textStored).toBe(true);
    expect(saved()).toMatchObject({ inputText: SECRET, outputText: SECRET, expectedText: SECRET, anonId: 'anon-1' });
    const days = (Date.parse(saved().textExpiresAt!) - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(179);
    expect(days).toBeLessThanOrEqual(180);
    expect(rows[0]).toMatchObject({ input_text: SECRET, anon_id: 'anon-1', request_id: 'req-1' });
  });

  it('never keeps text on a bare thumbs down (sheet cancelled), even with consent', async () => {
    const res = await request(app()).post('/v1/feedback').set('Authorization', bearer('u1')).send({ ...withText, rating: 'down' });
    expect(res.body.data.textStored).toBe(false);
    expect(JSON.stringify(saved())).not.toContain(SECRET);
  });

  it('never keeps text on a bare thumbs up, even with consent', async () => {
    const res = await request(app()).post('/v1/feedback').set('Authorization', bearer('u1')).send({ ...withText, rating: 'up' });
    expect(res.body.data.textStored).toBe(false);
    expect(saved()).toMatchObject({ rating: 'up', textExpiresAt: null });
    expect(JSON.stringify(saved())).not.toContain(SECRET);
    expect(JSON.stringify(rows[0])).not.toContain(SECRET);
  });

  it.each([
    ['under 18 (even with consent on)', { ageGroup: 'under_18', consent: { analytics: true } }],
    ['analytics consent off', { ageGroup: '25_34', consent: { analytics: false } }],
    ['no profile yet (age unknown)', null],
  ])('keeps only the verdict when the user is %s', async (_name, profile) => {
    mockGetProfile.mockResolvedValue(profile);
    const res = await request(app())
      .post('/v1/feedback')
      .set('Authorization', bearer('u1'))
      .send({ ...withText, rating: 'down', issues: ['missed_error'] });
    expect(res.status).toBe(201);
    expect(res.body.data.textStored).toBe(false);
    expect(saved()).toMatchObject({ uid: 'u1', rating: 'down', issues: ['missed_error'], anonId: null });
    expect(JSON.stringify(saved())).not.toContain(SECRET);
    expect(JSON.stringify(rows[0])).not.toContain(SECRET);
    expect(rows[0]).toMatchObject({ user_id: null, anon_id: null, request_id: null });
    await analytics.flush();
    expect(events.find((e) => e.event === 'feedback_submitted')).toMatchObject({ user_id: null, anon_id: null, request_id: null });
  });

  it('keeps only the verdict when signed out', async () => {
    const res = await request(app()).post('/v1/feedback').send({ ...withText, rating: 'down', issues: ['other'] });
    expect(res.body.data.textStored).toBe(false);
    expect(JSON.stringify(saved())).not.toContain(SECRET);
    expect(rows[0].anon_id).toBeNull();
  });

  it("keeps the user's own comment (with a retention date) but not the checked text", async () => {
    mockGetProfile.mockResolvedValue({ ageGroup: 'under_18', consent: { analytics: false } });
    await request(app())
      .post('/v1/feedback')
      .set('Authorization', bearer('kid'))
      .send({ ...withText, comment: 'The button is broken' });
    expect(saved()).toMatchObject({ comment: 'The button is broken', inputText: null });
    expect(saved().textExpiresAt).toEqual(expect.any(String));
  });
});
