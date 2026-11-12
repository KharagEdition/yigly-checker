/**
 * Tone service unit tests — AI provider is mocked.
 */

import { toneService } from '../../src/modules/tone/tone.service';

// Create shared mock at module level
const mockInvoke = jest.fn();

jest.mock('../../src/providers/ai/ai.factory', () => ({
  getAiProvider: jest.fn(() => ({
    invoke: mockInvoke,
    stream: jest.fn(),
    model: {},
  })),
  getAiProviderForTask: jest.fn(() => ({
    invoke: mockInvoke,
    stream: jest.fn(),
    model: {},
  })),
  getAiProviderForModel: jest.fn(() => ({
    invoke: mockInvoke,
    stream: jest.fn(),
    model: {},
  })),
  initAiProvider: jest.fn(),
  resetAiProvider: jest.fn(),
}));

jest.mock('../../src/config/firebase', () => ({
  firestoreDb: {},
  firebaseAuth: {},
  firebaseMessaging: {},
}));

// Mock env to disable AI fallback for error testing
jest.mock('../../src/config/env', () => ({
  env: {
    PORT: '3000',
    NODE_ENV: 'test',
    JWT_SECRET: 'test_jwt_secret_minimum_32_chars_here',
    JWT_ACCESS_EXPIRY: '1h',
    JWT_REFRESH_EXPIRY: '30d',
    FIREBASE_PROJECT_ID: 'test-project',
    AI_PROVIDER: 'gemini',
    GEMINI_API_KEY: 'test-key',
    GEMINI_MODEL: 'gemini-2.5-flash-lite',
    OPENAI_API_KEY: 'test-key',
    OPENAI_MODEL: 'gpt-4o',
    ANTHROPIC_API_KEY: 'test-key',
    ANTHROPIC_MODEL: 'claude-opus-4-6',
    NEW_RELIC_LICENSE_KEY: undefined,
    NEW_RELIC_APP_NAME: 'yiglychecker-api',
    NEW_RELIC_ACCOUNT_ID: undefined,
    RATE_LIMIT_WINDOW_MS: '60000',
    RATE_LIMIT_MAX_REQUESTS: '60',
    SSE_RATE_LIMIT_MAX: '5',
    USER_RATE_LIMIT_MAX: '20',
    USER_DAILY_QUOTA: '50',
    CORS_ORIGINS: '*',
    ADMIN_SECRET: undefined,
    REDIS_URL: undefined,
    AI_FALLBACK_ENABLED: false,
  },
}));

const MOCK_TONE_RESPONSE = JSON.stringify({
  original_text: 'This report is okay I guess.',
  tone: 'formal',
  language: 'en',
  variations: [
    'This report meets the expected standards.',
    'The report is satisfactory and fulfills its objectives.',
    'Upon review, this report aligns with the required criteria.',
  ],
});

describe('toneService.adjust()', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockInvoke.mockResolvedValue(MOCK_TONE_RESPONSE);
  });

  it('returns structured tone result with correct variation count', async () => {
    const result = await toneService.adjust({
      text: 'This report is okay I guess.',
      tone: 'formal',
      language: 'auto',
      variations: 3,
    });

    expect(result.original).toBe('This report is okay I guess.');
    expect(result.tone).toBe('formal');
    expect(result.variations).toHaveLength(3);
    expect(result.language).toBe('en');
    expect(result.meta.processingTimeMs).toBeGreaterThanOrEqual(0);
  });

  it('throws AppError with AI_PROVIDER_ERROR on generic network failure', async () => {
    mockInvoke.mockRejectedValueOnce(new Error('Network error'));
    await expect(
      toneService.adjust({ text: 'test', tone: 'simple', language: 'auto', variations: 3 }),
    ).rejects.toMatchObject({ code: 'AI_PROVIDER_ERROR', statusCode: 502 });
  });

  it('throws AppError with AI_QUOTA_EXCEEDED on rate limit', async () => {
    mockInvoke.mockRejectedValueOnce(new Error('429 rate limit exceeded'));
    await expect(
      toneService.adjust({ text: 'test', tone: 'formal', language: 'auto', variations: 3 }),
    ).rejects.toMatchObject({ code: 'AI_QUOTA_EXCEEDED', statusCode: 429 });
  });

  it('throws AppError with AI_TIMEOUT when timed out', async () => {
    mockInvoke.mockRejectedValueOnce(new Error('Request timeout'));
    await expect(
      toneService.adjust({ text: 'test', tone: 'academic', language: 'auto', variations: 2 }),
    ).rejects.toMatchObject({ code: 'AI_TIMEOUT', statusCode: 504 });
  });

  it('throws AppError on non-JSON response', async () => {
    mockInvoke.mockResolvedValueOnce('This is not valid JSON.');
    await expect(
      toneService.adjust({ text: 'test', tone: 'funny', language: 'auto', variations: 2 }),
    ).rejects.toMatchObject({ code: 'AI_PROVIDER_ERROR' });
  });

  // A reply without versions is not cached as "no versions": it is rejected (audit BE-11).
  it('rejects a reply without variations as AI_INVALID_RESPONSE', async () => {
    const noVariations = JSON.stringify({
      original_text: 'Test text',
      tone: 'simple',
      language: 'en',
    });
    mockInvoke.mockResolvedValueOnce(noVariations);

    await expect(toneService.adjust({
      text: 'Test',
      tone: 'simple',
      language: 'en',
      variations: 2,
    })).rejects.toMatchObject({ code: 'AI_INVALID_RESPONSE', statusCode: 502 });
  });

  it('calls AI provider exactly once per adjust request', async () => {
    await toneService.adjust({ text: 'test', tone: 'formal', language: 'auto', variations: 1 });
    expect(mockInvoke).toHaveBeenCalledTimes(1);
  });
});
