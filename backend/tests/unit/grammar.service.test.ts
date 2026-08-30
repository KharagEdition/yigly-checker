/**
 * Grammar service unit tests.
 * The AI provider is mocked — no real API calls are made.
 */

import { grammarService } from '../../src/modules/grammar/grammar.service';
import { AppError } from '../../src/middleware/error.middleware';

// Create shared mock at module level
const mockInvoke = jest.fn();

// Mock the AI factory module before importing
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

// Mock Firebase to prevent real initialization in tests
jest.mock('../../src/config/firebase', () => ({
  firestoreDb: {},
  firebaseAuth: {},
  firebaseMessaging: {},
}));

// Mock env to disable AI fallback for error testing
jest.mock('../../src/config/env', () => ({
  env: {
    // Add all required env vars (default values from env.ts)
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
    // Disable fallback for error testing
    AI_FALLBACK_ENABLED: false,
  },
}));

// Token-optimized model output: only fixed_text + honorific_register.
// The corrections array is now reconstructed server-side from the diff.
const TIBETAN_ORIGINAL = 'ཁྱེད་རངསྐུ་གཟགས་བདེ་པོ་ཡིན་ནམ།';
const TIBETAN_FIXED = 'ཁྱེད་རང་སྐུ་གཟུགས་བདེ་པོ་ཡིན་ནམ།';

const MOCK_GRAMMAR_RESPONSE = JSON.stringify({
  fixed_text: TIBETAN_FIXED,
  honorific_register: 'honorific',
});

describe('grammarService.check()', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockInvoke.mockResolvedValue(MOCK_GRAMMAR_RESPONSE);
  });

  it('returns a structured grammar result for Tibetan text', async () => {
    const result = await grammarService.check({
      text: TIBETAN_ORIGINAL,
      language: 'auto',
    });

    expect(result.original).toBe(TIBETAN_ORIGINAL);
    expect(result.corrected).toBe(TIBETAN_FIXED);
    expect(result.language).toBe('bo');
    expect(result.isCorrect).toBe(false);
    // Corrections are derived from the diff — at least one for the fixes above.
    expect(result.corrections.length).toBeGreaterThanOrEqual(1);
    // Every correction must index back into the original text exactly.
    for (const c of result.corrections) {
      expect(TIBETAN_ORIGINAL.slice(c.start_index, c.end_index)).toBe(c.original);
    }
    expect(result.honorificRegister).toBe('honorific');
    expect(result.meta.provider).toBeDefined();
    expect(result.meta.processingTimeMs).toBeGreaterThanOrEqual(0);
  });

  it('returns isCorrect=true and empty corrections for correct text', async () => {
    const correctResponse = JSON.stringify({
      fixed_text: 'Hello',
      honorific_register: 'unknown',
    });
    mockInvoke.mockResolvedValueOnce(correctResponse);

    const result = await grammarService.check({ text: 'Hello', language: 'en' });
    expect(result.isCorrect).toBe(true);
    expect(result.corrections).toHaveLength(0);
  });

  it('derives English corrections from the diff with correct offsets', async () => {
    mockInvoke.mockResolvedValueOnce(JSON.stringify({
      fixed_text: 'hello world',
      honorific_register: 'unknown',
    }));

    const result = await grammarService.check({ text: 'helllo world', language: 'en' });
    expect(result.isCorrect).toBe(false);
    expect(result.corrections).toHaveLength(1);
    const [c] = result.corrections;
    expect(c.original).toBe('helllo');
    expect(c.replacement).toBe('hello');
    expect(c.error_type).toBe('spelling');
    expect('helllo world'.slice(c.start_index, c.end_index)).toBe('helllo');
  });

  it('rejects gibberish input before calling the AI provider', async () => {
    await expect(
      grammarService.check({ text: 'aaaaaa', language: 'auto' }),
    ).rejects.toMatchObject({ code: 'UNINTELLIGIBLE_INPUT', statusCode: 400 });
    expect(mockInvoke).not.toHaveBeenCalled();
  });

  it('throws AppError when provider rejects', async () => {
    mockInvoke.mockRejectedValueOnce(new Error('API quota exceeded'));
    await expect(
      grammarService.check({ text: 'test', language: 'auto' }),
    ).rejects.toBeInstanceOf(AppError);
  });

  it('throws AppError with code AI_QUOTA_EXCEEDED when provider signals quota error', async () => {
    mockInvoke.mockRejectedValueOnce(new Error('API quota exceeded'));
    await expect(
      grammarService.check({ text: 'test', language: 'auto' }),
    ).rejects.toMatchObject({ code: 'AI_QUOTA_EXCEEDED', statusCode: 429 });
  });

  it('throws AppError with code AI_PROVIDER_ERROR for generic provider failure', async () => {
    mockInvoke.mockRejectedValueOnce(new Error('Something went wrong internally'));
    await expect(
      grammarService.check({ text: 'test', language: 'auto' }),
    ).rejects.toMatchObject({ code: 'AI_PROVIDER_ERROR', statusCode: 502 });
  });

  it('throws AppError with code AI_TIMEOUT when provider times out', async () => {
    mockInvoke.mockRejectedValueOnce(new Error('timed out'));
    await expect(
      grammarService.check({ text: 'test', language: 'auto' }),
    ).rejects.toMatchObject({ code: 'AI_TIMEOUT', statusCode: 504 });
  });

  it('throws AppError with code AI_UNAVAILABLE when service is down', async () => {
    mockInvoke.mockRejectedValueOnce(new Error('503 Service unavailable'));
    await expect(
      grammarService.check({ text: 'test', language: 'auto' }),
    ).rejects.toMatchObject({ code: 'AI_UNAVAILABLE', statusCode: 503 });
  });

  it('throws AppError when provider returns non-JSON', async () => {
    mockInvoke.mockResolvedValueOnce('I cannot process this request.');

    await expect(
      grammarService.check({ text: 'test', language: 'auto' }),
    ).rejects.toMatchObject({ code: 'AI_PROVIDER_ERROR' });
  });

  it('strips markdown code fences before parsing', async () => {
    const withFences = `\`\`\`json\n${MOCK_GRAMMAR_RESPONSE}\n\`\`\``;
    mockInvoke.mockResolvedValueOnce(withFences);

    const result = await grammarService.check({ text: TIBETAN_ORIGINAL, language: 'auto' });
    expect(result.corrected).toBe(TIBETAN_FIXED);
    expect(result.corrections.length).toBeGreaterThanOrEqual(1);
  });

  it('calls AI provider once per check request', async () => {
    await grammarService.check({ text: 'test', language: 'auto' });
    expect(mockInvoke).toHaveBeenCalledTimes(1);
  });
});
