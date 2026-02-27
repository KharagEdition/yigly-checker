import { ChatOpenAI } from '@langchain/openai';
import type { BaseMessage } from '@langchain/core/messages';
import type { AiProvider } from './ai.provider';
import { env } from '../../config/env';
import logger from '../../utils/logger';

export class OpenAiProvider implements AiProvider {
  public readonly model: ChatOpenAI;

  constructor(modelId?: string) {
    const modelName = modelId ?? env.OPENAI_MODEL;

    if (!env.OPENAI_API_KEY) {
      throw new Error(
        'OPENAI_API_KEY is required when using OpenAI models. ' +
        'Add it to your GitHub Secrets as OPENAI_API_KEY and redeploy.'
      );
    }

    // Validate API key format (sk-...)
    if (!env.OPENAI_API_KEY.startsWith('sk-')) {
      throw new Error(
        'OPENAI_API_KEY has invalid format. OpenAI keys start with "sk-". ' +
        'Please check your GitHub Secret OPENAI_API_KEY.'
      );
    }

    logger.info(`Initializing OpenAI provider with model: ${modelName}`, {
      hasApiKey: !!env.OPENAI_API_KEY,
      keyPrefix: env.OPENAI_API_KEY.substring(0, 7) + '...',
    });

    this.model = new ChatOpenAI({
      model: modelName,
      openAIApiKey: env.OPENAI_API_KEY,
      temperature: 0.2,
      maxTokens: 4096,
    });
  }

  async invoke(messages: BaseMessage[]): Promise<string> {
    try {
      const response = await this.model.invoke(messages);
      return String(response.content);
    } catch (error) {
      // Log the actual OpenAI error for debugging
      logger.error('OpenAI API error', {
        error: (error as Error).message,
        model: (this.model as any).model?.name,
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
      logger.error('OpenAI streaming error', {
        error: (error as Error).message,
        model: (this.model as any).model?.name,
      });
      throw error;
    }
  }
}
