import { ChatOpenAI } from '@langchain/openai';
import type { BaseMessage } from '@langchain/core/messages';
import type { AiProvider, AiCallOptions } from './ai.provider';
import { env } from '../../config/env';
import { getOpenRouterRouting } from '../../config/model-routing';
import logger from '../../utils/logger';

const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';

/** Generation settings the English benchmark measured: keep them so the scores still apply. */
const TEMPERATURE = 0.1;
const MAX_TOKENS = 4096;

/**
 * OpenRouter (OpenAI-compatible) provider for the cheap English models.
 *
 * - Pinned host: the request carries the host order from MODEL_REGISTRY (or, for the Tibetan chain's first
 *   model, AI_TIBETAN_PRIMARY_HOSTS when set: config/model-routing.ts getOpenRouterRouting) with
 *   allow_fallbacks=false, so every request of a model reaches the same host. That keeps the
 *   host's prompt cache warm (cached input costs about 20% of normal) and keeps quality and
 *   price the same as in the benchmark.
 * - Thinking off: reasoning is disabled, as in the benchmark and as the app always runs.
 * - No hidden retries: maxRetries is 0, so "attempts" in the model chain means exactly that.
 */
export class OpenRouterProvider implements AiProvider {
  public readonly model: ChatOpenAI;
  public readonly modelId: string;

  constructor(modelId: string) {
    if (!env.OPENROUTER_API_KEY) {
      throw new Error('OPENROUTER_API_KEY is required when using an OpenRouter model');
    }
    this.modelId = modelId;

    const routing = getOpenRouterRouting(modelId);

    logger.info('OpenRouter provider initializing', {
      model: modelId,
      host_order: routing?.providerOrder,
      has_api_key: true,
    });

    this.model = new ChatOpenAI({
      model: modelId,
      // `apiKey`, not `openAIApiKey`: @langchain/openai 0.6 ignores the old name and would send
      // OPENAI_API_KEY to OpenRouter instead (every call failed with 401 from 2026-11-05).
      apiKey: env.OPENROUTER_API_KEY,
      temperature: TEMPERATURE,
      maxTokens: MAX_TOKENS,
      maxRetries: 0,
      timeout: 30000,
      configuration: {
        baseURL: OPENROUTER_BASE_URL,
        defaultHeaders: { 'X-Title': 'Yigly Checker' },
      },
      modelKwargs: {
        ...(routing ? { provider: { order: routing.providerOrder, allow_fallbacks: false } } : {}),
        reasoning: { enabled: false },
        usage: { include: true },
      },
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
