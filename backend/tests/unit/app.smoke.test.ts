/**
 * App-level smoke test: boots the real Express app (all routers + middleware)
 * with only Firebase, quota storage and the AI call mocked.
 */
jest.mock('../../src/config/firebase', () => ({
  firestoreDb: { collection: jest.fn() },
  firebaseAuth: {},
  firebaseMessaging: {},
}));
jest.mock('../../src/repositories/blocklist.repository', () => ({
  blocklistRepository: { isBlocked: jest.fn().mockResolvedValue(false) },
}));
jest.mock('../../src/repositories/token-quota.repository', () => ({
  tokenQuotaRepository: {
    checkAndReserve: jest.fn().mockResolvedValue({
      allowed: true,
      reservation: { reservationId: 'r1', estimatedTokens: 100, dateKey: '2026-01-01' },
      status: { used: { totalTokens: 0 }, limits: { dailyTokens: 1000 }, tier: 'free' },
    }),
    recordUsage: jest.fn().mockResolvedValue(undefined),
  },
}));
jest.mock('../../src/services/access.service', () => ({
  accessService: {
    getAccess: jest.fn().mockResolvedValue({ tier: 'free', role: 'user' }),
    invalidate: jest.fn(),
    invalidateAll: jest.fn(),
  },
}));
jest.mock('../../src/utils/ai-executor', () => ({
  ...jest.requireActual('../../src/utils/ai-executor'),
  executeAiCall: jest
    .fn()
    .mockResolvedValue('{"fixed_text":"She goes to school every day.","honorific_register":"unknown"}'),
  getAiModelInfo: () => ({ model: 'mock', provider: 'mock' }),
}));

import request from 'supertest';
import app from '../../src/app';
import { createTokenPair } from '../../src/utils/jwt';
import { accessService } from '../../src/services/access.service';
import { executeAiCall } from '../../src/utils/ai-executor';

const bearer = () =>
  `Bearer ${createTokenPair({ uid: 'u1', email: 'a@b.c', name: 'A', picture: '' }).accessToken}`;

describe('app smoke', () => {
  it('GET /health', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });

  it('POST /v1/humanize refuses free users without calling the AI', async () => {
    (executeAiCall as jest.Mock).mockClear();
    const res = await request(app)
      .post('/v1/humanize')
      .set('Authorization', bearer())
      .send({ text: 'Moreover, this plays a pivotal role in our work.', voice: 'natural' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('PREMIUM_REQUIRED');
    expect(executeAiCall).not.toHaveBeenCalled();
  });

  it('POST /v1/humanize rewrites text for Premium users', async () => {
    (accessService.getAccess as jest.Mock).mockResolvedValueOnce({ tier: 'paid', role: 'user' });
    (executeAiCall as jest.Mock).mockResolvedValueOnce('{"text":"This matters to our work."}');
    const res = await request(app)
      .post('/v1/humanize')
      .set('Authorization', bearer())
      .send({ text: 'Moreover, this plays a pivotal role in our work.', voice: 'concise' });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ humanized: 'This matters to our work.', voice: 'concise', language: 'en' });
  });

  it('POST /v1/humanize validates the custom voice sample', async () => {
    const res = await request(app)
      .post('/v1/humanize')
      .set('Authorization', bearer())
      .send({ text: 'Some text to rewrite here.', voice: 'custom' });
    expect(res.status).toBe(422);
  });

  it('GET /docs.json lists grammar endpoints', async () => {
    const res = await request(app).get('/docs.json');
    expect(res.status).toBe(200);
    expect(Object.keys(res.body.paths)).toEqual(
      expect.arrayContaining(['/v1/grammar/check', '/v1/grammar/check-v2', '/v1/humanize']),
    );
  });

  it('returns 404 for unknown routes', async () => {
    expect((await request(app).get('/nope')).status).toBe(404);
  });

  it('rejects grammar check without a token', async () => {
    const res = await request(app).post('/v1/grammar/check').send({ text: 'hi there' });
    expect(res.status).toBe(401);
  });

  it('rejects admin routes without an admin key', async () => {
    expect((await request(app).get('/admin/config')).status).toBe(401);
  });

  it('returns 422 for an invalid grammar body', async () => {
    const res = await request(app).post('/v1/grammar/check').set('Authorization', bearer()).send({});
    expect(res.status).toBe(422);
  });

  it('rejects keyboard-mash text without calling the AI', async () => {
    const res = await request(app)
      .post('/v1/grammar/check')
      .set('Authorization', bearer())
      .send({ text: 'asdkjh qwpoei zxmnbv', language: 'en' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('UNINTELLIGIBLE_INPUT');
  });

  it('corrects text end to end', async () => {
    const res = await request(app)
      .post('/v1/grammar/check')
      .set('Authorization', bearer())
      .send({ text: 'She go to school every day.', language: 'en' });
    expect(res.status).toBe(200);
    expect(res.body.data.corrected).toBe('She goes to school every day.');
    expect(res.body.data.corrections[0]).toMatchObject({ original: 'go', replacement: 'goes' });
  });
});
