import type { BaseMessage } from '@langchain/core/messages';
import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import type { AiProvider } from './ai.provider';
import { aiUsageRepository } from '../../repositories/ai-usage.repository';
import { calculateCostUsd } from './ai.pricing';
import logger from '../../utils/logger';
import { env } from '../../config/env';

/**
 * Approximate characters per token for Latin script.
 * Based on OpenAI/Gemini averages for English text.
 * Note: This varies by language, code, and content type.
 * TODO: Consider language/script-specific ratios for better accuracy.
 */
const CHARS_PER_TOKEN = 4;

/**
 * Options for usage tracking including user-level quota tracking.
 */
export interface UsageTrackingOptions {
  /** User ID for per-user quota tracking */
  uid?: string;
  /** Reservation ID from token quota middleware */
  reservationId?: string;
  /** Date key for token quota record (e.g., "2026-03-05") */
  dateKey?: string;
  /** Originally estimated tokens for correction */
  estimatedTokens?: number;
  /**
   * User's text length for calculating their actual input tokens.
   * Excludes system prompts - users only pay for their own input.
   * Must be a positive integer.
   */
  textLength?: number;
  /** Callback invoked with actual token usage after AI call completes */
  onTokenUsage?: (usage: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
  }) => void | Promise<void>;
}

/**
 * Decorator that wraps any AiProvider with budget enforcement and usage tracking.
 *
 * Flow for every invoke() / stream() call:
 *   1. assertBudgetNotExceeded  — throws 429 if limit is reached
 *   2. Call the underlying model
 *   3. Extract token counts from the response metadata
 *   4. Persist incremental usage to Firestore (fire-and-forget)
 *   5. Invoke onTokenUsage callback for user-level quota tracking (if provided)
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
    private readonly options?: UsageTrackingOptions,
  ) {
    this.model = inner.model;

    logger.debug('UsageTrackingAiProvider created', {
      provider: providerName,
      model: modelName,
      hasUserTracking: !!options?.uid,
    });
  }

  /** Record token usage and invoke callback if provided */
  private async recordTokenUsage(
    inputTokens: number,
    outputTokens: number,
    requestId: string,
  ): Promise<void> {
    // Calculate user's charged input tokens from text length
    // This ensures users are only charged for their own input, not system prompts
    const userChargedInputTokens = this.calculateUserChargedTokens(inputTokens);

    const totalChargedTokens = userChargedInputTokens + outputTokens;

    // Calculate cost based on what users are actually charged
    // This ensures server costs align with user billing
    const costUsd = calculateCostUsd(this.modelName, userChargedInputTokens, outputTokens);

    // Record server-wide AI usage with user-charged tokens for accurate cost tracking
    aiUsageRepository
      .recordUsage(this.providerName, this.modelName, userChargedInputTokens, outputTokens, costUsd)
      .catch(err => logger.error('Failed to record AI usage', {
        request_id: requestId,
        provider: this.providerName,
        model: this.modelName,
        error: (err as Error).message,
        stack: env.NODE_ENV === 'development' ? (err as Error).stack : undefined,
      }));

    // Invoke user-level token usage callback with user's charged tokens
    if (this.options?.onTokenUsage) {
      try {
        await this.options.onTokenUsage({
          inputTokens: userChargedInputTokens,
          outputTokens,
          totalTokens: totalChargedTokens
        });
      } catch (err) {
        logger.error('Failed to invoke token usage callback', {
          request_id: requestId,
          uid: this.options.uid,
          error: (err as Error).message,
        });
      }
    }

    logger.info('AI usage recorded', {
      request_id: requestId,
      provider: this.providerName,
      model: this.modelName,
      uid: this.options?.uid,
      actual_input_tokens: inputTokens,
      user_charged_input_tokens: userChargedInputTokens,
      output_tokens: outputTokens,
      total_tokens_charged: totalChargedTokens,
      cost_usd: costUsd.toFixed(6),
    });
  }

  /**
   * Calculate the number of input tokens to charge the user.
   * If textLength is provided and valid, calculate from character count.
   * Otherwise, fall back to the actual token count from the AI provider.
   *
   * @param actualTokens - Actual tokens returned by AI provider
   * @returns Number of tokens to charge the user
   */
  private calculateUserChargedTokens(actualTokens: number): number {
    const { textLength } = this.options ?? {};

    // Validate textLength: must be a positive integer
    if (textLength !== undefined && textLength > 0) {
      const validatedLength = Math.max(0, Math.floor(textLength));
      const estimatedTokens = Math.ceil(validatedLength / CHARS_PER_TOKEN);

      // Only use estimation if it's reasonable (less than actual tokens)
      // This prevents overcharging due to poor estimation
      return Math.min(estimatedTokens, actualTokens);
    }

    // Fallback: charge for actual tokens when textLength is unavailable
    return actualTokens;
  }

  async invoke(messages: BaseMessage[]): Promise<string> {
    const requestId = 'unknown';

    logger.debug('Budget check before invoke', {
      request_id: requestId,
      provider: this.providerName,
      model: this.modelName,
      uid: this.options?.uid,
    });

    await aiUsageRepository.assertBudgetNotExceeded(this.providerName);

    logger.debug('Budget check passed, invoking model', {
      request_id: requestId,
      provider: this.providerName,
      model: this.modelName,
    });

    const response = await this.inner.model.invoke(messages);
    const content = String(response.content);

    const inputTokens = response.usage_metadata?.input_tokens ?? 0;
    const outputTokens = response.usage_metadata?.output_tokens ?? 0;

    // Fire-and-forget: record usage but don't block the response
    this.recordTokenUsage(inputTokens, outputTokens, requestId).catch(err => {
      logger.error('Failed to record token usage', { request_id: requestId, error: (err as Error).message });
    });

    return content;
  }

  async *stream(messages: BaseMessage[]): AsyncIterable<string> {
    const requestId = 'unknown';

    logger.debug('Budget check before stream', {
      request_id: requestId,
      provider: this.providerName,
      model: this.modelName,
      uid: this.options?.uid,
    });

    await aiUsageRepository.assertBudgetNotExceeded(this.providerName);

    logger.debug('Budget check passed, streaming model', {
      request_id: requestId,
      provider: this.providerName,
      model: this.modelName,
    });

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

    // Fire-and-forget: record usage but don't block the stream completion
    this.recordTokenUsage(inputTokens, outputTokens, requestId).catch(err => {
      logger.error('Failed to record token usage (stream)', { request_id: requestId, error: (err as Error).message });
    });
  }
}
