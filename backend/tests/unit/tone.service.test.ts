/**
 * Tone service unit tests — AI provider is mocked.
 */

import { toneService } from '../../src/modules/tone/tone.service';
import * as aiFactory from '../../src/providers/ai/ai.factory';
import type { AiProvider } from '../../src/providers/ai/ai.provider';

jest.mock('../../src/config/firebase', () => ({
  firestoreDb: {},
  firebaseAuth: {},
  firebaseMessaging: {},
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
  let mockProvider: jest.Mocked<AiProvider>;

  beforeEach(() => {
    mockProvider = {
      invoke: jest.fn().mockResolvedValue(MOCK_TONE_RESPONSE),
      stream: jest.fn(),
      model: {} as never,
    };
    jest.spyOn(aiFactory, 'getAiProvider').mockReturnValue(mockProvider);
  });

  afterEach(() => {
    jest.restoreAllMocks();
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
    mockProvider.invoke.mockRejectedValueOnce(new Error('Network error'));
    await expect(
      toneService.adjust({ text: 'test', tone: 'simple', language: 'auto', variations: 3 }),
    ).rejects.toMatchObject({ code: 'AI_PROVIDER_ERROR', statusCode: 502 });
  });

  it('throws AppError with AI_QUOTA_EXCEEDED on rate limit', async () => {
    mockProvider.invoke.mockRejectedValueOnce(new Error('429 rate limit exceeded'));
    await expect(
      toneService.adjust({ text: 'test', tone: 'formal', language: 'auto', variations: 3 }),
    ).rejects.toMatchObject({ code: 'AI_QUOTA_EXCEEDED', statusCode: 429 });
  });

  it('throws AppError with AI_TIMEOUT when timed out', async () => {
    mockProvider.invoke.mockRejectedValueOnce(new Error('timed out'));
    await expect(
      toneService.adjust({ text: 'test', tone: 'academic', language: 'auto', variations: 2 }),
    ).rejects.toMatchObject({ code: 'AI_TIMEOUT', statusCode: 504 });
  });

  it('throws AppError on non-JSON response', async () => {
    mockProvider.invoke.mockResolvedValueOnce('Sorry, I cannot do that.');
    await expect(
      toneService.adjust({ text: 'test', tone: 'funny', language: 'auto', variations: 2 }),
    ).rejects.toMatchObject({ code: 'AI_PROVIDER_ERROR' });
  });

  it('falls back to empty array when variations field is missing', async () => {
    const noVariations = JSON.stringify({
      original_text: 'Hello',
      tone: 'formal',
      language: 'en',
    });
    mockProvider.invoke.mockResolvedValueOnce(noVariations);
    const result = await toneService.adjust({ text: 'Hello', tone: 'formal', language: 'auto', variations: 3 });
    expect(result.variations).toEqual([]);
  });

  it('calls AI provider exactly once per adjust request', async () => {
    await toneService.adjust({ text: 'test', tone: 'simple', language: 'auto', variations: 3 });
    expect(mockProvider.invoke).toHaveBeenCalledTimes(1);
  });
});
