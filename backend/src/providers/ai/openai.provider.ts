import { ChatOpenAI } from '@langchain/openai';
import type { BaseMessage } from '@langchain/core/messages';
import type { AiProvider, AiCallOptions } from './ai.provider';
import { env } from '../../config/env';
import logger from '../../utils/logger';

/** Default max tokens for non-o1 models */
const DEFAULT_MAX_TOKENS = 4096;

/** Default max completion tokens for o1-style models */
const DEFAULT_MAX_COMPLETION_TOKENS = 4096;

/** Models that use maxCompletionTokens instead of maxTokens */
const O1_STYLE_MODEL_PREFIXES = ['gpt-5', 'o1'];

/** Default temperature for non-o1 models (o1 models must use 1/undefined) */
const DEFAULT_TEMPERATURE = 0.2;

/**
 * Check if a model uses maxCompletionTokens (GPT-5 and o1 series).
 */
function usesCompletionTokens(modelId: string): boolean {
  return O1_STYLE_MODEL_PREFIXES.some(prefix => modelId.startsWith(prefix));
}

export class OpenAiProvider implements AiProvider {
  public readonly model: ChatOpenAI;
  public readonly modelId: string;

  constructor(modelId?: string) {
    if (!env.OPENAI_API_KEY) {
      throw new Error('OPENAI_API_KEY is required when using OpenAI provider');
    }
    this.modelId = modelId ?? env.OPENAI_MODEL;

    logger.info('OpenAI provider initializing', {
      model: this.modelId,
      has_api_key: !!env.OPENAI_API_KEY,
      uses_completion_tokens: usesCompletionTokens(this.modelId),
    });

    // GPT-5 and o1 models don't support custom temperature (must be 1/undefined)
    const usesO1StyleModel = usesCompletionTokens(this.modelId);

    const baseConfig: ConstructorParameters<typeof ChatOpenAI>[0] = {
      model: this.modelId,
      openAIApiKey: env.OPENAI_API_KEY,
      temperature: usesO1StyleModel ? undefined : DEFAULT_TEMPERATURE,
    };

    // GPT-5 and o1 models use maxCompletionTokens instead of maxTokens
    if (usesO1StyleModel) {
      // Use modelKwargs to pass max_completion_tokens for GPT-5/o1 models
      this.model = new ChatOpenAI({
        ...baseConfig,
        timeout: 10000,
        modelKwargs: {
          max_completion_tokens: DEFAULT_MAX_COMPLETION_TOKENS,
        },
      });
      logger.debug('OpenAI provider configured with max_completion_tokens', {
        model: this.modelId,
        max_completion_tokens: DEFAULT_MAX_COMPLETION_TOKENS,
      });
    } else {
      this.model = new ChatOpenAI({
        ...baseConfig,
        timeout: 10000,
        maxTokens: DEFAULT_MAX_TOKENS,
      });
      logger.debug('OpenAI provider configured with maxTokens', {
        model: this.modelId,
        maxTokens: DEFAULT_MAX_TOKENS,
      });
    }
  }

  async invoke(messages: BaseMessage[], options?: AiCallOptions): Promise<string> {
    logger.debug('OpenAI invoke request', {
      model: this.modelId,
      message_count: messages.length,
      // Log first message preview for debugging
      first_message_preview: messages[0]?.content.toString().slice(0, 100),
    });

    const response = await this.model.invoke(messages, { signal: options?.signal });

    const content = String(response.content);
    const preview = content.slice(0, 200);

    logger.debug('OpenAI invoke response', {
      model: this.modelId,
      response_length: content.length,
      response_preview: preview,
      usage: response.usage_metadata,
    });

    return content;
  }

  async *stream(messages: BaseMessage[], options?: AiCallOptions): AsyncIterable<string> {
    logger.debug('OpenAI stream request', {
      model: this.modelId,
      message_count: messages.length,
    });

    const stream = await this.model.stream(messages, { signal: options?.signal });
    let totalChars = 0;

    for await (const chunk of stream) {
      const text = String(chunk.content);
      if (text) {
        totalChars += text.length;
        yield text;
      }
    }

    logger.debug('OpenAI stream completed', {
      model: this.modelId,
      total_chars: totalChars,
    });
  }
}
