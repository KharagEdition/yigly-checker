/**
 * Unit tests for AI executor utilities with task-based routing support.
 * Tests the updated executeAiCall and getAiModelInfo functions.
 */

import {
  executeAiCall,
  getAiModelInfo,
  cleanAiJsonResponse,
  parseAiJson,
} from '../../src/utils/ai-executor';
import { getAiProvider, getAiProviderForTask } from '../../src/providers/ai/ai.factory';
import type { BaseMessage } from '@langchain/core/messages';
import { AppError } from '../../src/middleware/error.middleware';
import { aiFailureMeta } from '../../src/analytics/ai-failure-meta';

// Mock Firebase to prevent real initialization in tests
jest.mock('../../src/config/firebase', () => ({
  firestoreDb: {},
  firebaseAuth: {},
  firebaseMessaging: {},
}));

// Mock the AI factory functions
jest.mock('../../src/providers/ai/ai.factory', () => ({
  getAiProvider: jest.fn(),
  getAiProviderForTask: jest.fn(),
  resetAiProvider: jest.fn(),
}));

const mockGetAiProvider = getAiProvider as jest.MockedFunction<typeof getAiProvider>;
const mockGetAiProviderForTask = getAiProviderForTask as jest.MockedFunction<typeof getAiProviderForTask>;

describe('getAiModelInfo()', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('with task parameter (task-based routing)', () => {
    it('returns gemini-2.5-flash-lite and gemini provider for grammar task', () => {
      const info = getAiModelInfo('grammar');
      expect(info.model).toBe('gemini-2.5-flash-lite');
      expect(info.provider).toBe('gemini');
    });

    it('returns gemini-2.5-flash-lite and gemini provider for tone task', () => {
      const info = getAiModelInfo('tone');
      expect(info.model).toBe('gemini-2.5-flash-lite');
      expect(info.provider).toBe('gemini');
    });

    it('returns gemini-2.5-flash-lite and gemini provider for translation task', () => {
      const info = getAiModelInfo('translation');
      expect(info.model).toBe('gemini-2.5-flash-lite');
      expect(info.provider).toBe('gemini');
    });

    it('returns gemini-2.5-flash-lite and gemini provider for general task', () => {
      const info = getAiModelInfo('general');
      expect(info.model).toBe('gemini-2.5-flash-lite');
      expect(info.provider).toBe('gemini');
    });
  });

  describe('without task parameter (legacy mode)', () => {
    // Note: env is loaded at module import time, so we test based on current env config
    // rather than trying to modify process.env which won't affect the imported env object
    it('returns model based on current AI_PROVIDER env var', () => {
      const info = getAiModelInfo();
      // Just verify the function returns a valid provider/model combination
      expect(['gemini', 'openai', 'anthropic']).toContain(info.provider);
      expect(info.model).toBeTruthy();
      expect(typeof info.model).toBe('string');
    });
  });
});

describe('executeAiCall()', () => {
  let mockProvider: { invoke: jest.Mock; model: unknown };

  beforeEach(() => {
    mockProvider = {
      invoke: jest.fn().mockResolvedValue('Test response'),
      model: {},
    };
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('with task parameter (task-based routing)', () => {
    beforeEach(() => {
      mockGetAiProviderForTask.mockReturnValue(mockProvider as never);
    });

    it('uses getAiProviderForTask when task is provided', async () => {
      const messages: BaseMessage[] = [] as unknown as BaseMessage[];

      await executeAiCall({
        service: 'grammar',
        messages,
        task: 'grammar',
      });

      expect(mockGetAiProviderForTask).toHaveBeenCalledWith('grammar', undefined);
      expect(mockGetAiProviderForTask).toHaveBeenCalledTimes(1);
      expect(mockGetAiProvider).not.toHaveBeenCalled();
    });

    it('calls invoke on the provider', async () => {
      const messages: BaseMessage[] = [] as unknown as BaseMessage[];

      const response = await executeAiCall({
        service: 'tone',
        messages,
        task: 'tone',
      });

      expect(mockProvider.invoke).toHaveBeenCalledWith(messages, { signal: expect.any(AbortSignal) });
      expect(response).toBe('Test response');
    });

    it('passes through provider errors as AppError', async () => {
      const messages: BaseMessage[] = [] as unknown as BaseMessage[];
      mockProvider.invoke.mockRejectedValue(new Error('API quota exceeded'));

      await expect(
        executeAiCall({
          service: 'translation',
          messages,
          task: 'translation',
        })
      ).rejects.toThrow(AppError);
    });

    it('notes the provider and model that failed for the ai_failed event (no text)', async () => {
      const messages: BaseMessage[] = [] as unknown as BaseMessage[];
      mockProvider.invoke.mockRejectedValue(new Error('API quota exceeded'));
      await expect(
        executeAiCall({ service: 'translation', messages, task: 'translation', requestId: 'req-fail' }),
      ).rejects.toThrow(AppError);
      const note = aiFailureMeta.take('req-fail');
      expect(note).toEqual({ provider: expect.any(String), model: expect.any(String) });
      expect(note!.model.length).toBeGreaterThan(0);
    });
  });

  describe('without task parameter (legacy mode)', () => {
    beforeEach(() => {
      mockGetAiProvider.mockReturnValue(mockProvider as never);
    });

    it('uses getAiProvider when no task is provided', async () => {
      const messages: BaseMessage[] = [] as unknown as BaseMessage[];

      await executeAiCall({
        service: 'grammar',
        messages,
      });

      expect(mockGetAiProvider).toHaveBeenCalledWith();
      expect(mockGetAiProvider).toHaveBeenCalledTimes(1);
      expect(mockGetAiProviderForTask).not.toHaveBeenCalled();
    });

    it('calls invoke on the default provider', async () => {
      const messages: BaseMessage[] = [] as unknown as BaseMessage[];

      const response = await executeAiCall({
        service: 'grammar',
        messages,
      });

      expect(mockProvider.invoke).toHaveBeenCalledWith(messages, { signal: expect.any(AbortSignal) });
      expect(response).toBe('Test response');
    });
  });
});

describe('cleanAiJsonResponse()', () => {
  it('removes markdown code blocks with json label', () => {
    const raw = '```json\n{"key": "value"}\n```';
    expect(cleanAiJsonResponse(raw)).toBe('{"key": "value"}');
  });

  it('removes markdown code blocks without json label', () => {
    const raw = '```\n{"key": "value"}\n```';
    expect(cleanAiJsonResponse(raw)).toBe('{"key": "value"}');
  });

  it('removes only starting code block', () => {
    const raw = '```json\n{"key": "value"}';
    expect(cleanAiJsonResponse(raw)).toBe('{"key": "value"}');
  });

  it('removes only ending code block', () => {
    const raw = '{"key": "value"}\n```';
    expect(cleanAiJsonResponse(raw)).toBe('{"key": "value"}');
  });

  it('trims whitespace from result', () => {
    const raw = '  {"key": "value"}  ';
    expect(cleanAiJsonResponse(raw)).toBe('{"key": "value"}');
  });

  it('handles content without code blocks', () => {
    const raw = '{"key": "value"}';
    expect(cleanAiJsonResponse(raw)).toBe('{"key": "value"}');
  });
});

describe('parseAiJson()', () => {
  it('parses valid JSON successfully', async () => {
    const parser = {
      parse: jest.fn().mockResolvedValue({ key: 'value' }),
    };

    const result = await parseAiJson(parser, '{"key": "value"}', 'test');
    expect(result).toEqual({ key: 'value' });
  });

  it('throws AppError for invalid JSON', async () => {
    const parser = {
      parse: jest.fn().mockRejectedValue(new Error('Unexpected token')),
    };

    await expect(
      parseAiJson(parser, 'invalid json', 'test')
    ).rejects.toThrow(AppError);
  });

  it('tells the user only the error type, never why the reply could not be read', async () => {
    const parser = {
      parse: jest.fn().mockRejectedValue(new Error('Unexpected token S in JSON at position 0')),
    };

    try {
      await parseAiJson(parser, 'invalid', 'grammar');
      fail('Should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      if (err instanceof AppError) {
        expect(err.code).toBe('AI_PROVIDER_ERROR');
        expect(err.message).toContain('Error type: AI_PROVIDER_ERROR');
        expect(err.message).not.toMatch(/JSON|token|parse|grammar/i);
      }
    }
  });
});
