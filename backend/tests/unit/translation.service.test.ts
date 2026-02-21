/**
 * Translation service unit tests — AI provider is mocked.
 */

import { translationService } from '../../src/modules/translation/translation.service';
import * as aiFactory from '../../src/providers/ai/ai.factory';
import type { AiProvider } from '../../src/providers/ai/ai.provider';

jest.mock('../../src/config/firebase', () => ({
  firestoreDb: {},
  firebaseAuth: {},
  firebaseMessaging: {},
}));

const MOCK_TRANSLATION_RESPONSE = JSON.stringify({
  original_text: 'Good morning, how are you?',
  translated_text: 'བཀྲ་ཤིས་བདེ་ལེགས། ཁྱེད་རང་བདེ་པོ་ཡིན་ནམ།',
  source_language: 'en',
  target_language: 'bo',
  notes: null,
});

describe('translationService.translate()', () => {
  let mockProvider: jest.Mocked<AiProvider>;

  beforeEach(() => {
    mockProvider = {
      invoke: jest.fn().mockResolvedValue(MOCK_TRANSLATION_RESPONSE),
      stream: jest.fn(),
      model: {} as never,
    };
    jest.spyOn(aiFactory, 'getAiProvider').mockReturnValue(mockProvider);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('translates English to Tibetan and returns structured result', async () => {
    const result = await translationService.translate({
      text: 'Good morning, how are you?',
      sourceLang: 'en',
      targetLang: 'bo',
    });

    expect(result.original).toBe('Good morning, how are you?');
    expect(result.translated).toBe('བཀྲ་ཤིས་བདེ་ལེགས། ཁྱེད་རང་བདེ་པོ་ཡིན་ནམ།');
    expect(result.sourceLang).toBe('en');
    expect(result.targetLang).toBe('bo');
    expect(result.notes).toBeNull();
    expect(result.meta.processingTimeMs).toBeGreaterThanOrEqual(0);
  });

  it('auto-detects Tibetan source language', async () => {
    const tibetanResponse = JSON.stringify({
      original_text: 'ཁྱེད་རང་བདེ་པོ་ཡིན་ནམ།',
      translated_text: 'Are you well?',
      source_language: 'bo',
      target_language: 'en',
      notes: null,
    });
    mockProvider.invoke.mockResolvedValueOnce(tibetanResponse);

    const result = await translationService.translate({
      text: 'ཁྱེད་རང་བདེ་པོ་ཡིན་ནམ།',
      sourceLang: 'auto',
      targetLang: 'en',
    });

    expect(result.sourceLang).toBe('bo');
  });

  it('throws AppError with AI_TIMEOUT when provider times out', async () => {
    mockProvider.invoke.mockRejectedValueOnce(new Error('timed out'));
    await expect(
      translationService.translate({ text: 'hello', sourceLang: 'en', targetLang: 'bo' }),
    ).rejects.toMatchObject({ code: 'AI_TIMEOUT', statusCode: 504 });
  });

  it('throws AppError with AI_QUOTA_EXCEEDED on rate limit error', async () => {
    mockProvider.invoke.mockRejectedValueOnce(new Error('429 resource_exhausted'));
    await expect(
      translationService.translate({ text: 'hello', sourceLang: 'en', targetLang: 'bo' }),
    ).rejects.toMatchObject({ code: 'AI_QUOTA_EXCEEDED', statusCode: 429 });
  });

  it('throws AppError with AI_PROVIDER_ERROR on generic failure', async () => {
    mockProvider.invoke.mockRejectedValueOnce(new Error('Something went wrong'));
    await expect(
      translationService.translate({ text: 'hello', sourceLang: 'en', targetLang: 'bo' }),
    ).rejects.toMatchObject({ code: 'AI_PROVIDER_ERROR', statusCode: 502 });
  });

  it('includes notes in result when AI returns them', async () => {
    const withNotes = JSON.stringify({
      original_text: 'Hello',
      translated_text: 'སྐུ་གཟུགས་བདེ་པོ།',
      source_language: 'en',
      target_language: 'bo',
      notes: 'Honorific form used.',
    });
    mockProvider.invoke.mockResolvedValueOnce(withNotes);
    const result = await translationService.translate({ text: 'Hello', sourceLang: 'en', targetLang: 'bo' });
    expect(result.notes).toBe('Honorific form used.');
  });
});
