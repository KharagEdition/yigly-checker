/**
 * Grammar service unit tests.
 * The AI provider is mocked — no real API calls are made.
 */

import { grammarService } from '../../src/modules/grammar/grammar.service';
import * as aiFactory from '../../src/providers/ai/ai.factory';
import type { AiProvider } from '../../src/providers/ai/ai.provider';
import { AppError } from '../../src/middleware/error.middleware';

// Mock Firebase to prevent real initialization in tests
jest.mock('../../src/config/firebase', () => ({
  firestoreDb: {},
  firebaseAuth: {},
  firebaseMessaging: {},
}));

const MOCK_GRAMMAR_RESPONSE = JSON.stringify({
  original_text: 'ཁྱེད་རངསྐུ་གཟགས་བདེ་པོ་ཡིན་ནམ།',
  language: 'bo',
  is_correct: false,
  corrections: [
    {
      error_type: 'punctuation',
      original: 'རང',
      replacement: 'རང་',
      start_index: 5,
      end_index: 7,
      explanation: "Missing tsheg (་) after syllable 'rang'.",
    },
  ],
  fixed_text: 'ཁྱེད་རང་སྐུ་གཟུགས་བདེ་པོ་ཡིན་ནམ།',
  suggestions: ['ཁྱེད་རང་སྐུ་གཟུགས་བདེ་པོ་ཡིན་ནམ། (Honorific)'],
  honorific_register: 'honorific',
});

describe('grammarService.check()', () => {
  let mockProvider: jest.Mocked<AiProvider>;

  beforeEach(() => {
    mockProvider = {
      invoke: jest.fn().mockResolvedValue(MOCK_GRAMMAR_RESPONSE),
      stream: jest.fn(),
      model: {} as never,
    };
    jest.spyOn(aiFactory, 'getAiProvider').mockReturnValue(mockProvider);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('returns a structured grammar result for Tibetan text', async () => {
    const result = await grammarService.check({
      text: 'ཁྱེད་རངསྐུ་གཟགས་བདེ་པོ་ཡིན་ནམ།',
      language: 'auto',
    });

    expect(result.original).toBe('ཁྱེད་རངསྐུ་གཟགས་བདེ་པོ་ཡིན་ནམ།');
    expect(result.language).toBe('bo');
    expect(result.isCorrect).toBe(false);
    expect(result.corrections).toHaveLength(1);
    expect(result.corrections[0].error_type).toBe('punctuation');
    expect(result.corrections[0].start_index).toBe(5);
    expect(result.corrections[0].end_index).toBe(7);
    expect(result.honorificRegister).toBe('honorific');
    expect(result.meta.provider).toBeDefined();
    expect(result.meta.processingTimeMs).toBeGreaterThanOrEqual(0);
  });

  it('returns isCorrect=true and empty corrections for correct text', async () => {
    const correctResponse = JSON.stringify({
      original_text: 'Hello',
      language: 'en',
      is_correct: true,
      corrections: [],
      fixed_text: 'Hello',
      suggestions: [],
      honorific_register: 'unknown',
    });
    mockProvider.invoke.mockResolvedValueOnce(correctResponse);

    const result = await grammarService.check({ text: 'Hello', language: 'en' });
    expect(result.isCorrect).toBe(true);
    expect(result.corrections).toHaveLength(0);
  });

  it('throws AppError when provider rejects', async () => {
    mockProvider.invoke.mockRejectedValueOnce(new Error('API quota exceeded'));
    await expect(
      grammarService.check({ text: 'test', language: 'auto' }),
    ).rejects.toBeInstanceOf(AppError);
  });

  it('throws AppError with code AI_QUOTA_EXCEEDED when provider signals quota error', async () => {
    mockProvider.invoke.mockRejectedValueOnce(new Error('API quota exceeded'));
    await expect(
      grammarService.check({ text: 'test', language: 'auto' }),
    ).rejects.toMatchObject({ code: 'AI_QUOTA_EXCEEDED', statusCode: 429 });
  });

  it('throws AppError with code AI_PROVIDER_ERROR for generic provider failure', async () => {
    mockProvider.invoke.mockRejectedValueOnce(new Error('Something went wrong internally'));
    await expect(
      grammarService.check({ text: 'test', language: 'auto' }),
    ).rejects.toMatchObject({ code: 'AI_PROVIDER_ERROR', statusCode: 502 });
  });

  it('throws AppError with code AI_TIMEOUT when provider times out', async () => {
    mockProvider.invoke.mockRejectedValueOnce(new Error('timed out'));
    await expect(
      grammarService.check({ text: 'test', language: 'auto' }),
    ).rejects.toMatchObject({ code: 'AI_TIMEOUT', statusCode: 504 });
  });

  it('throws AppError with code AI_UNAVAILABLE when service is down', async () => {
    mockProvider.invoke.mockRejectedValueOnce(new Error('503 Service unavailable'));
    await expect(
      grammarService.check({ text: 'test', language: 'auto' }),
    ).rejects.toMatchObject({ code: 'AI_UNAVAILABLE', statusCode: 503 });
  });

  it('throws AppError when provider returns non-JSON', async () => {
    mockProvider.invoke.mockResolvedValueOnce('I cannot process this request.');

    await expect(
      grammarService.check({ text: 'test', language: 'auto' }),
    ).rejects.toMatchObject({ code: 'AI_PROVIDER_ERROR' });
  });

  it('strips markdown code fences before parsing', async () => {
    const withFences = `\`\`\`json\n${MOCK_GRAMMAR_RESPONSE}\n\`\`\``;
    mockProvider.invoke.mockResolvedValueOnce(withFences);

    const result = await grammarService.check({ text: 'test', language: 'auto' });
    expect(result.corrections).toHaveLength(1);
  });

  it('calls AI provider once per check request', async () => {
    await grammarService.check({ text: 'test', language: 'auto' });
    expect(mockProvider.invoke).toHaveBeenCalledTimes(1);
  });
});
