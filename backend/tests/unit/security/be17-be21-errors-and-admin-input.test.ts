// Security audit 2026-11-04: regression tests for BE-17 (SSE error text) and BE-21 (admin tier input).
// PATCH /admin/config schema tests are in tests/unit/admin.config.api.test.ts.

jest.mock('../../../src/config/firebase', () => ({ firestoreDb: { collection: jest.fn() }, initFirebase: jest.fn() }));
jest.mock('../../../src/middleware/admin.middleware', () => ({
  adminMiddleware: (_req: unknown, _res: unknown, next: () => void) => next(),
}));
jest.mock('../../../src/repositories/token-quota.repository');
jest.mock('../../../src/repositories/user.repository');
jest.mock('../../../src/repositories/audit.repository');
jest.mock('../../../src/modules/content/content.service', () => ({
  contentService: { generateStream: jest.fn() },
}));
jest.mock('../../../src/utils/ai-executor', () => ({
  getAiModelInfo: () => ({ model: 'mock', provider: 'mock' }),
}));

import express from 'express';
import request from 'supertest';
import adminRouter from '../../../src/modules/admin/admin.router';
import { AppError, errorMiddleware } from '../../../src/middleware/error.middleware';
import { contentController } from '../../../src/modules/content/content.controller';
import { contentService } from '../../../src/modules/content/content.service';
import { tokenQuotaRepository } from '../../../src/repositories/token-quota.repository';
import { customerMessage } from '../../../src/utils/ai.error';

describe('BE-17: the SSE error event never carries internal error text', () => {
  const app = express();
  app.use(express.json());
  app.post('/generate', (req, res, next) => void contentController.generate(req, res, next));

  function streamThatThrows(err: unknown) {
    (contentService.generateStream as jest.Mock).mockImplementation(async function* () {
      yield 'partial ';
      throw err;
    });
  }

  function errorEvent(text: string): { message: string } {
    const block = text.split('\n\n').find((b) => b.startsWith('event: error'));
    expect(block).toBeDefined();
    return JSON.parse(block!.split('\n')[1].replace(/^data: /, ''));
  }

  it('a plain Error is reported with the generic customer message', async () => {
    streamThatThrows(new Error('connect ECONNREFUSED 10.0.0.12:6379 at internal/redis.js'));
    const res = await request(app).post('/generate').send({});
    const event = errorEvent(res.text);
    expect(event.message).toBe(customerMessage('AI_PROVIDER_ERROR'));
    expect(res.text).not.toContain('ECONNREFUSED');
  });

  it('an AppError keeps its user-facing message', async () => {
    streamThatThrows(new AppError('AI_TIMEOUT', customerMessage('AI_TIMEOUT'), 504));
    const res = await request(app).post('/generate').send({});
    expect(errorEvent(res.text).message).toBe(customerMessage('AI_TIMEOUT'));
  });
});

describe('BE-21: PATCH /admin/users/:uid/tier validates its body', () => {
  const app = express();
  app.use(express.json());
  app.use('/admin', adminRouter);
  app.use(errorMiddleware);
  beforeEach(() => jest.clearAllMocks());

  it.each([
    ['an unknown tier', { tier: 'gold' }],
    ['a non-date expiresAt', { tier: 'premium', expiresAt: 'never' }],
    ['a numeric expiresAt', { tier: 'premium', expiresAt: 1767225600000 }],
  ])('rejects %s with 422 and changes nothing', async (_label, body) => {
    const res = await request(app).patch('/admin/users/u1/tier').send(body);
    expect(res.status).toBe(422);
    expect(tokenQuotaRepository.setUserTier).not.toHaveBeenCalled();
  });

  it('accepts a tier with an ISO expiry', async () => {
    const res = await request(app)
      .patch('/admin/users/u1/tier')
      .send({ tier: 'premium', expiresAt: '2027-01-01T00:00:00.000Z' });
    expect(res.status).toBe(200);
    expect(tokenQuotaRepository.setUserTier).toHaveBeenCalledWith('u1', 'premium', '2027-01-01T00:00:00.000Z');
  });
});
