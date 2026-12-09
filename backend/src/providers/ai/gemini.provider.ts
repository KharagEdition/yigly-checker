import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import type { BaseMessage } from '@langchain/core/messages';
import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import type { AiProvider, AiCallOptions } from './ai.provider';
import { env } from '../../config/env';
import logger from '../../utils/logger';

export class GeminiProvider implements AiProvider {
  public readonly model: BaseChatModel;

  constructor(modelId?: string) {
    const modelName = modelId ?? env.GEMINI_MODEL;

    logger.info('Gemini provider initializing', {
      model: modelName,
      has_api_key: !!env.GEMINI_API_KEY,
    });

    if (!env.GEMINI_API_KEY) {
      throw new Error('GEMINI_API_KEY is required when using Gemini provider');
    }

    this.model = new ChatGoogleGenerativeAI({
      model: modelName,
      apiKey: env.GEMINI_API_KEY,
      temperature: 0.1,
      maxOutputTokens: 4096,  // Translation to Tibetan/Chinese can be dense — keep at 4096
    });
  }

  async invoke(messages: BaseMessage[], options?: AiCallOptions): Promise<string> {
    const response = await this.model.invoke(messages, { signal: options?.signal });
    return String(response.content);
  }

  async *stream(messages: BaseMessage[], options?: AiCallOptions): AsyncIterable<string> {
    const stream = await this.model.stream(messages, { signal: options?.signal });
    for await (const chunk of stream) {
      const text = String(chunk.content);
      if (text) yield text;
    }
  }
}
