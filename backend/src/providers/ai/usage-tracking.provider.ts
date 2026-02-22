import type { BaseMessage } from '@langchain/core/messages';
import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import type { AiProvider } from './ai.provider';
import { aiUsageRepository } from '../../repositories/ai-usage.repository';
import { calculateCostUsd } from './ai.pricing';
import logger from '../../utils/logger';

/**
 * Decorator that wraps any AiProvider with budget enforcement and usage tracking.
 *
 * Flow for every invoke() / stream() call:
 *   1. assertBudgetNotExceeded  — throws 429 if limit is reached
 *   2. Call the underlying model
 *   3. Extract token counts from the response metadata
 *   4. Persist incremental usage to Firestore (fire-and-forget)
 *
 * Adding a new provider to the factory automatically gives it budget tracking
 * with no changes required here.
 */
export class UsageTrackingAiProvider implements AiProvider {
  public readonly model: BaseChatModel;

  constructor(
    private readonly inner: AiProvider,
    private readonly providerName: string,
    private readonly modelName: string,
  ) {
    this.model = inner.model;
  }

  async invoke(messages: BaseMessage[]): Promise<string> {
    await aiUsageRepository.assertBudgetNotExceeded(this.providerName);

    const response = await this.inner.model.invoke(messages);
    const content = String(response.content);

    const inputTokens = response.usage_metadata?.input_tokens ?? 0;
    const outputTokens = response.usage_metadata?.output_tokens ?? 0;
    const costUsd = calculateCostUsd(this.modelName, inputTokens, outputTokens);

    aiUsageRepository
      .recordUsage(this.providerName, this.modelName, inputTokens, outputTokens, costUsd)
      .catch(err => logger.error('Failed to record AI usage', { err }));

    return content;
  }

  async *stream(messages: BaseMessage[]): AsyncIterable<string> {
    await aiUsageRepository.assertBudgetNotExceeded(this.providerName);

    const stream = await this.inner.model.stream(messages);

    // Token counts are aggregated on the final chunk for Gemini (and most providers).
    // We keep overwriting so the last non-null value wins.
    let inputTokens = 0;
    let outputTokens = 0;

    for await (const chunk of stream) {
      const text = String(chunk.content);
      if (text) yield text;

      if (chunk.usage_metadata) {
        inputTokens = chunk.usage_metadata.input_tokens ?? inputTokens;
        outputTokens = chunk.usage_metadata.output_tokens ?? outputTokens;
      }
    }

    const costUsd = calculateCostUsd(this.modelName, inputTokens, outputTokens);

    aiUsageRepository
      .recordUsage(this.providerName, this.modelName, inputTokens, outputTokens, costUsd)
      .catch(err => logger.error('Failed to record AI usage', { err }));
  }
}
