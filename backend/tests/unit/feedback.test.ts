/**
 * Feedback: POST /v1/feedback (Firestore record + BigQuery row + event), the model taken
 * from the server's record of the request, and the admin review routes. The repository
 * and the BigQuery sink are fakes.
 */

jest.mock('../../src/config/firebase', () => ({ firestoreDb: { collection: jest.fn() }, firebaseAuth: {} }));
jest.mock('../../src/middleware/admin.middleware', () => ({
  adminMiddleware: (_req: unknown, _res: unknown, next: () => void) => next(),
}));
jest.mock('../../src/repositories/feedback.repository');
jest.mock('../../src/repositories/audit.repository');
jest.mock('../../src/services/access.service', () => ({
  accessService: {
    getAccess: jest.fn().mockResolvedValue({ role: 'admin', tier: 'paid', groupId: null }),
    invalidate: jest.fn(),
    invalidateAll: jest.fn(),
  },
}));
const mockGetProfile = jest.fn();
jest.mock('../../src/repositories/profile.repository', () => ({
  profileRepository: { get: (...a: unknown[]) => mockGetProfile(...a) },
}));

import express from 'express';
import request from 'supertest';
import feedbackRouter from '../../src/modules/feedback/feedback.router';
import adminRouter from '../../src/modules/admin/admin.router';
import { apiRequestEvents } from '../../src/middleware/analytics.middleware';
import { requestIdMiddleware } from '../../src/middleware/request-id.middleware';
import { errorMiddleware } from '../../src/middleware/error.middleware';
import { analytics, type EventRow, type FeedbackRow } from '../../src/analytics/analytics.service';
import { requestMeta } from '../../src/analytics/request-meta';
import { _clearEventUserContextCache } from '../../src/analytics/user-context';
import { feedbackRepository } from '../../src/repositories/feedback.repository';
import { auditRepository } from '../../src/repositories/audit.repository';
import { createTokenPair } from '../../src/utils/jwt';

const repo = feedbackRepository as jest.Mocked<typeof feedbackRepository>;
const audit = auditRepository as jest.Mocked<typeof auditRepository>;

const events: EventRow[] = [];
const feedbackRows: FeedbackRow[] = [];
const fakeSink = {
  write: jest.fn(async (rows: EventRow[]) => void events.push(...rows)),
  writeFeedback: jest.fn(async (rows: FeedbackRow[]) => void feedbackRows.push(...rows)),
};

const bearer = (uid: string) =>
  `Bearer ${createTokenPair({ uid, email: 'a@b.c', name: 'A', picture: '' }).accessToken}`;

function app() {
  const a = express();
  a.use(express.json());
  a.use(requestIdMiddleware);
  a.use(apiRequestEvents);
  a.post('/v1/translation/translate', (req, res) => {
    req.user = { uid: 'u1', email: '', name: '', picture: '' };
    res.status(200).json({ success: true, data: { translated: 'བཀྲ་ཤིས་བདེ་ལེགས', meta: { model: 'gemini-2.5-pro', provider: 'google' } } });
  });
  a.use('/v1/feedback', feedbackRouter);
  a.use('/admin', adminRouter);
  a.use(errorMiddleware);
  return a;
}

const base = {
  feature: 'translation',
  platform: 'web',
  rating: 'down',
  issues: ['wrong_translation'],
  comment: 'Too formal',
  inputText: 'Hello',
  outputText: 'བཀྲ་ཤིས་བདེ་ལེགས',
};

beforeEach(() => {
  events.length = 0;
  feedbackRows.length = 0;
  jest.clearAllMocks();
  requestMeta._clearForTests();
  _clearEventUserContextCache();
  analytics._setSinkForTests(fakeSink);
  mockGetProfile.mockResolvedValue({ ageGroup: '25_34', consent: { analytics: true } });
  repo.newId.mockReturnValue('fb1');
  repo.create.mockImplementation(async (d) => d);
});

afterAll(() => analytics._setSinkForTests(null));

describe('POST /v1/feedback', () => {
  it('stores input, output, model and verdict in one record, and in BigQuery', async () => {
    const a = app();
    const ai = await request(a).post('/v1/translation/translate').send({ text: 'Hello', sourceLang: 'en', targetLang: 'bo' });
    const requestId = ai.headers['x-request-id'];

    const res = await request(a)
      .post('/v1/feedback')
      .set('Authorization', bearer('u1'))
      .send({ ...base, requestId, model: 'made-up-model' });

    expect(res.status).toBe(201);
    expect(res.body.data.id).toBe('fb1');
    expect(repo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        uid: 'u1',
        feature: 'translation',
        requestId,
        rating: 'down',
        issues: ['wrong_translation'],
        inputText: 'Hello',
        outputText: 'བཀྲ་ཤིས་བདེ་ལེགས',
        model: 'gemini-2.5-pro', // the server's record wins over what the app sent
        provider: 'google',
        sourceLanguage: 'en',
        targetLanguage: 'bo',
        status: 'new',
      }),
    );
    expect(feedbackRows[0]).toMatchObject({
      feedback_id: 'fb1',
      user_id: 'u1',
      role: 'admin',
      model: 'gemini-2.5-pro',
      meta_source: 'server',
      input_text: 'Hello',
      rating: 'down',
    });

    await analytics.flush();
    const submitted = events.find((e) => e.event === 'feedback_submitted')!;
    expect(submitted.props).toMatchObject({ feature: 'translation', rating: 'down', model: 'gemini-2.5-pro' });
    expect(JSON.stringify(submitted)).not.toContain('Hello'); // no text in events
    const apiEvent = events.find((e) => e.event === 'api_request')!;
    expect(apiEvent.props).toMatchObject({ model: 'gemini-2.5-pro', provider: 'google', target_language: 'bo' });
  });

  it("does not borrow another user's request metadata", async () => {
    requestMeta.remember('r-1', {
      uid: 'someone-else', feature: 'translation', model: 'secret-model', provider: 'x',
      language: null, sourceLanguage: null, targetLanguage: null, tone: null, voice: null,
    });
    await request(app()).post('/v1/feedback').set('Authorization', bearer('u1')).send({ ...base, requestId: 'r-1', model: 'app-model' });
    expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({ model: 'app-model' }));
    expect(feedbackRows[0].meta_source).toBe('client');
  });

  it('stores a full report on a check: every suggestion with its status, the expected text and the document', async () => {
    const report = {
      feature: 'grammar',
      platform: 'android',
      issues: ['missed_error'],
      comment: 'It left "phon" alone in the second sentence.',
      inputText: 'I lost my phon. Can you ply?',
      outputText: 'spelling: "ply" → "play"',
      expectedText: 'I lost my phone. Can you play?',
      suggestions: [{ original: 'ply', replacement: 'play', type: 'spelling', status: 'accepted' }],
      documentId: 'doc-42',
      documentTitle: 'Untitled document',
    };
    const res = await request(app()).post('/v1/feedback').set('Authorization', bearer('u1')).send(report);
    expect(res.status).toBe(201);
    expect(repo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        rating: null,
        expectedText: report.expectedText,
        suggestions: [{ original: 'ply', replacement: 'play', type: 'spelling', status: 'accepted' }],
        documentId: 'doc-42',
        documentTitle: 'Untitled document',
      }),
    );
    expect(feedbackRows[0]).toMatchObject({ document_id: 'doc-42', expected_text: report.expectedText });
    expect(JSON.parse(feedbackRows[0].suggestions!)).toEqual(report.suggestions);
    await analytics.flush();
    const submitted = events.find((e) => e.event === 'feedback_submitted')!;
    expect(submitted.props).toMatchObject({ suggestion_count: 1, has_expected: true, has_document: true });
    expect(JSON.stringify(submitted)).not.toContain('phon');
  });

  it('accepts anonymous feedback from the website free tools (verdict only: age unknown)', async () => {
    const res = await request(app()).post('/v1/feedback').send({ feature: 'grammar', platform: 'web', rating: 'up', anonId: 'anon-9' });
    expect(res.status).toBe(201);
    expect(res.body.data.textStored).toBe(false);
    expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({ uid: null, anonId: null, rating: 'up' }));
  });

  it('leaves the user id out of BigQuery when analytics consent is off, but keeps it in Firestore', async () => {
    mockGetProfile.mockResolvedValue({ ageGroup: 'under_18', consent: { analytics: false } });
    await request(app()).post('/v1/feedback').set('Authorization', bearer('kid')).send(base);
    expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({ uid: 'kid' }));
    expect(feedbackRows[0].user_id).toBeNull();
  });

  it('still saves the record when BigQuery is off or failing', async () => {
    fakeSink.writeFeedback.mockRejectedValueOnce(new Error('bigquery down'));
    expect((await request(app()).post('/v1/feedback').send(base)).status).toBe(201);
    analytics._setSinkForTests(null);
    expect((await request(app()).post('/v1/feedback').send(base)).status).toBe(201);
    expect(repo.create).toHaveBeenCalledTimes(2);
  });

  it('rejects empty feedback, unknown issues and server as platform', async () => {
    const a = app();
    expect((await request(a).post('/v1/feedback').send({ feature: 'grammar', platform: 'web' })).status).toBe(422);
    expect((await request(a).post('/v1/feedback').send({ ...base, issues: ['meh'] })).status).toBe(422);
    expect((await request(a).post('/v1/feedback').send({ ...base, platform: 'server' })).status).toBe(422);
    expect(repo.create).not.toHaveBeenCalled();
  });
});

describe('admin feedback review', () => {
  it('lists with filters and sets a review status with an audit entry', async () => {
    repo.list.mockResolvedValue([]);
    const list = await request(app()).get('/admin/feedback?rating=down&feature=translation&status=bogus&limit=10');
    expect(list.status).toBe(200);
    expect(repo.list).toHaveBeenCalledWith({ rating: 'down', feature: 'translation', status: undefined, uid: undefined }, 10);

    repo.setStatus.mockResolvedValue({ id: 'fb1', status: 'fixed' } as never);
    const res = await request(app()).patch('/admin/feedback/fb1').send({ status: 'fixed', note: 'Prompt updated' });
    expect(res.status).toBe(200);
    expect(repo.setStatus).toHaveBeenCalledWith('fb1', 'fixed', 'Prompt updated');
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'feedback.review', targetId: 'fb1' }));
  });

  it('404s for unknown feedback', async () => {
    repo.get.mockResolvedValue(null);
    expect((await request(app()).get('/admin/feedback/nope')).status).toBe(404);
  });
});
