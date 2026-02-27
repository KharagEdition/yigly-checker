import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import type { BaseMessage } from '@langchain/core/messages';
import type { AiProvider } from './ai.provider';
import { env } from '../../config/env';
import { AppError } from '../../middleware/error.middleware';
import logger from '../../utils/logger';

export class GeminiProvider implements AiProvider {
  public readonly model: ChatGoogleGenerativeAI;

  constructor(modelId?: string) {
    const modelName = modelId ?? env.GEMINI_MODEL;

    logger.info(`Gemini provider initializing`, {
      model: modelName,
      hasApiKey: !!env.GEMINI_API_KEY,
      keyLength: env.GEMINI_API_KEY?.length ?? 0,
      keyPrefix: env.GEMINI_API_KEY?.substring(0, 10) ?? 'none',
    });

    if (!env.GEMINI_API_KEY) {
<<<<<<< Updated upstream
      throw new Error('GEMINI_API_KEY is required when using Gemini provider');
=======
      const error = new AppError(
        'AI_CONFIG_ERROR',
        'GEMINI_API_KEY is not configured. Please add it to your environment secrets.',
        500
      );
      logger.error('Gemini provider initialization failed: missing API key', {
        model: modelName,
      });
      throw error;
    }

    try {
      this.model = new ChatGoogleGenerativeAI({
        model: modelName,
        apiKey: env.GEMINI_API_KEY,
        temperature: 0.2,
        maxOutputTokens: 4096,
      });
      logger.info(`Gemini provider initialized successfully`, {
        model: modelName,
      });
    } catch (initError) {
      logger.error('Gemini provider initialization failed: ChatGoogleGenerativeAI constructor error', {
        model: modelName,
        error: (initError as Error).message,
        errorName: (initError as Error).name,
        stack: (initError as Error).stack,
      });
      throw new AppError(
        'AI_CONFIG_ERROR',
        `Failed to initialize Gemini provider for model ${modelName}: ${(initError as Error).message}`,
        500
      );
>>>>>>> Stashed changes
    }
  }

  async invoke(messages: BaseMessage[]): Promise<string> {
    try {
      const response = await this.model.invoke(messages);
      return String(response.content);
    } catch (error) {
      logger.error('Gemini invoke error', {
        error: (error as Error).message,
        errorName: (error as Error).name,
      });
      throw error;
    }
  }

  async *stream(messages: BaseMessage[]): AsyncIterable<string> {
    try {
      const stream = await this.model.stream(messages);
      for await (const chunk of stream) {
        const text = String(chunk.content);
        if (text) yield text;
      }
    } catch (error) {
      logger.error('Gemini stream error', {
        error: (error as Error).message,
        errorName: (error as Error).name,
      });
      throw error;
    }
  }
}
