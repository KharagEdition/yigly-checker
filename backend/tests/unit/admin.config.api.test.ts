/**
 * Admin config API endpoint tests
 */

// Mock Firebase before importing modules that use it
jest.mock('../../src/config/firebase', () => ({
  firestoreDb: {
    collection: jest.fn(),
  },
  initFirebase: jest.fn(),
}));

import request from 'supertest';
import express from 'express';
import adminRouter from '../../src/modules/admin/admin.router';
import { configRepository } from '../../src/repositories/config.repository';
import { errorMiddleware } from '../../src/middleware/error.middleware';

// Mock dependencies
jest.mock('../../src/repositories/config.repository');

// Mock admin middleware to bypass authentication in tests
jest.mock('../../src/middleware/admin.middleware', () => ({
  adminMiddleware: (_req: any, _res: any, next: any) => next(),
}));

describe('Admin Config API', () => {
  let app: express.Application;

  beforeEach(() => {
    app = express();
    app.use(express.json());
    app.use('/admin', adminRouter);
    app.use(errorMiddleware); // Add error handler middleware

    jest.clearAllMocks();
  });

  describe('GET /admin/config', () => {
    it('should return current config', async () => {
      const mockConfig = {
        ai: {
          provider: 'gemini' as const,
          model: 'gemini-2.5-flash-lite',
          maxTokens: 8192,
          temperature: 0.7,
          topP: 0.9,
          topK: 40,
        },
        limits: {
          userDailyQuota: 50,
          userRateLimitPerWindow: 20,
          maxConcurrentRequests: 10,
          maxTextLength: 5000,
          maxPromptLength: 2000,
        },
        features: {
          grammar: { enabled: true, languages: [], maxLength: 5000 },
          tone: { enabled: true, languages: [], maxLength: 5000 },
          translation: { enabled: true, languages: [], maxLength: 5000 },
          content: { enabled: true, languages: [], maxLength: 2000 },
        },
        rateLimits: {
          windowMs: 60000,
          maxRequests: 60,
          sseMaxRequests: 5,
          userRateLimitMax: 20,
        },
        version: 1,
        updatedAt: '2026-02-23T12:00:00.000Z',
        updatedBy: 'system',
      };

      (configRepository.get as jest.Mock).mockResolvedValue(mockConfig);

      const response = await request(app)
        .get('/admin/config')
        .expect(200)
        .expect('Content-Type', /json/);

      expect(response.body).toEqual({
        success: true,
        data: { config: mockConfig },
      });

      expect(configRepository.get).toHaveBeenCalledTimes(1);
    });

    it('should pass errors to error handler', async () => {
      (configRepository.get as jest.Mock).mockRejectedValue(
        new Error('Database connection failed')
      );

      await request(app)
        .get('/admin/config')
        .expect(500);
    });
  });

  describe('PATCH /admin/config', () => {
    it('should update config with valid data', async () => {
      const updates = {
        limits: {
          userDailyQuota: 100,
          userRateLimitPerWindow: 20,
          maxConcurrentRequests: 10,
          maxTextLength: 5000,
          maxPromptLength: 2000,
        },
      };

      const updatedConfig = {
        ai: {
          provider: 'gemini' as const,
          model: 'gemini-2.5-flash-lite',
          maxTokens: 8192,
          temperature: 0.7,
          topP: 0.9,
          topK: 40,
        },
        ...updates,
        features: {
          grammar: { enabled: true, languages: [], maxLength: 5000 },
          tone: { enabled: true, languages: [], maxLength: 5000 },
          translation: { enabled: true, languages: [], maxLength: 5000 },
          content: { enabled: true, languages: [], maxLength: 2000 },
        },
        rateLimits: {
          windowMs: 60000,
          maxRequests: 60,
          sseMaxRequests: 5,
          userRateLimitMax: 20,
        },
        version: 2,
        updatedAt: '2026-02-23T12:05:00.000Z',
        updatedBy: 'admin',
      };

      (configRepository.update as jest.Mock).mockResolvedValue(updatedConfig);

      const response = await request(app)
        .patch('/admin/config')
        .send(updates)
        .expect(200)
        .expect('Content-Type', /json/);

      expect(response.body).toEqual({
        success: true,
        data: { config: updatedConfig },
      });

      expect(configRepository.update).toHaveBeenCalledWith(updates, 'admin');
    });

    it('should reject empty update', async () => {
      const response = await request(app)
        .patch('/admin/config')
        .send({})
        .expect(400)
        .expect('Content-Type', /json/);

      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('should pass repository validation errors to error handler', async () => {
      // Passes the request schema; the repository's own checks (e.g. feature.enabled required) reject it.
      const updates = { features: { tone: { maxLength: 1000 } } };

      (configRepository.update as jest.Mock).mockRejectedValue(
        new Error('Invalid configuration: tone.enabled must be a boolean')
      );

      const response = await request(app)
        .patch('/admin/config')
        .send(updates)
        .expect(500);

      expect(response.body.success).toBe(false);
    });

    // BE-21: the body is checked against a schema before anything is stored.
    it.each([
      ['an unknown AI provider', { ai: { provider: 'invalid' } }],
      ['an unknown top-level key', { maintenance: true }],
      ['an unknown nested key', { limits: { userDailyQuota: 10, typo: 1 } }],
      ['a string word limit', { wordLimits: { free: { words: '5000' } } }],
      ['a negative word limit', { wordLimits: { starter: { words: -1 } } }],
      ['an unknown plan', { wordLimits: { gold: { words: 10 } } }],
      ['a bad period', { wordLimits: { free: { period: 'week' } } }],
    ])('rejects %s with 422 and stores nothing', async (_label, body) => {
      const response = await request(app).patch('/admin/config').send(body).expect(422);

      expect(response.body.error.code).toBe('VALIDATION_ERROR');
      expect(configRepository.update).not.toHaveBeenCalled();
    });

    it('accepts a valid word-limit change', async () => {
      (configRepository.update as jest.Mock).mockResolvedValue({});
      const updates = { wordLimits: { free: { words: 4000, maxChars: 400 }, premium: { words: null } } };

      await request(app).patch('/admin/config').send(updates).expect(200);

      expect(configRepository.update).toHaveBeenCalledWith(updates, 'admin');
    });
  });

  describe('POST /admin/config/reset', () => {
    it('should reset config to defaults', async () => {
      const defaultConfig = {
        ai: {
          provider: 'gemini' as const,
          model: 'gemini-2.5-flash-lite',
          maxTokens: 8192,
          temperature: 0.7,
          topP: 0.9,
          topK: 40,
        },
        limits: {
          userDailyQuota: 50,
          userRateLimitPerWindow: 20,
          maxConcurrentRequests: 10,
          maxTextLength: 5000,
          maxPromptLength: 2000,
        },
        features: {
          grammar: { enabled: true, languages: [], maxLength: 5000 },
          tone: { enabled: true, languages: [], maxLength: 5000 },
          translation: { enabled: true, languages: [], maxLength: 5000 },
          content: { enabled: true, languages: [], maxLength: 2000 },
        },
        rateLimits: {
          windowMs: 60000,
          maxRequests: 60,
          sseMaxRequests: 5,
          userRateLimitMax: 20,
        },
        version: 1,
        updatedAt: new Date().toISOString(),
        updatedBy: 'admin',
      };

      (configRepository.reset as jest.Mock).mockResolvedValue(defaultConfig);

      const response = await request(app)
        .post('/admin/config/reset')
        .expect(200)
        .expect('Content-Type', /json/);

      expect(response.body.success).toBe(true);
      expect(response.body.data.config).toMatchObject({
        ai: defaultConfig.ai,
        limits: defaultConfig.limits,
        features: defaultConfig.features,
        rateLimits: defaultConfig.rateLimits,
        version: 1,
        updatedBy: 'admin',
      });
      expect(response.body.data.config.updatedAt).toBeDefined();

      expect(configRepository.reset).toHaveBeenCalledWith('admin');
    });

    it('should pass errors to error handler', async () => {
      (configRepository.reset as jest.Mock).mockRejectedValue(
        new Error('Failed to reset config')
      );

      await request(app)
        .post('/admin/config/reset')
        .expect(500);
    });
  });
});
