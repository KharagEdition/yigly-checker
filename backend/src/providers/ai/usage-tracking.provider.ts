import type { BaseMessage } from '@langchain/core/messages';
import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import type { AiProvider } from './ai.provider';
import { aiUsageRepository } from '../../repositories/ai-usage.repository';
import { calculateCostUsd } from './ai.pricing';
import { estimateInputTokens, estimateSystemPromptTokens, type EstimateTask } from '../../utils/token-estimator';
import logger from '../../utils/logger';
import { env } from '../../config/env';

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
  /** AI task type for system prompt estimation */
  task?: EstimateTask;
  /** Callback invoked with actual token usage after AI call completes.
   *  inputTokens/outputTokens are USER-ONLY (system prompt excluded). */
  onTokenUsage?: (usage: {
    inputTokens: number;   // User input only (system prompt subtracted)
    outputTokens: number;  // AI output tokens
    totalTokens: number;   // inputTokens + outputTokens (user-only total)
    systemTokens: number;  // System prompt tokens (for analytics, NOT charged)
  }) => void | Promise<void>;
}

/**
 * Extract the system prompt token count from the actual messages.
 *
 * Uses the same `estimateInputTokens()` heuristic on the real system message
 * content, which is far more accurate than the hardcoded per-task estimates.
 * Falls back to the hardcoded estimate if no system message is found.
 */
function measureSystemTokens(messages: BaseMessage[], fallbackTask: EstimateTask): number {
  const systemMsg = messages.find(m => m._getType() === 'system');
  if (systemMsg) {
    const content = String(systemMsg.content);
    return estimateInputTokens(content);
  }
  // Fallback to hardcoded estimate if no system message found
  return estimateSystemPromptTokens(fallbackTask);
}

/**
 * Decorator that wraps any AiProvider with budget enforcement and usage tracking.
 *
 * Token accounting:
 *   - The API reports total input tokens (system + user combined).
 *   - We measure system prompt tokens from the actual message content.
 *   - User input tokens = API input − system tokens.
 *   - User is only charged: userInput + output (no system prompt).
 *   - Server-wide analytics track full cost (system + user).
 *
 * Flow for every invoke() / stream() call:
 *   1. assertBudgetNotExceeded  — throws 429 if limit is reached
 *   2. Measure system prompt tokens from the messages
 *   3. Call the underlying model
 *   4. Extract token counts from the response metadata
 *   5. Compute user-only tokens (input − system + output)
 *   6. Persist incremental usage to Firestore (fire-and-forget)
 *   7. Invoke onTokenUsage callback with user-only tokens
 */
export class UsageTrackingAiProvider implements AiProvider {
  public readonly model: BaseChatModel;

  // Track current task for fallback system prompt estimation
  private currentTask: EstimateTask = 'general';

  constructor(
    private readonly inner: AiProvider,
    private readonly providerName: string,
    private readonly modelName: string,
    private readonly options?: UsageTrackingOptions,
  ) {
    this.model = inner.model;

    if (options?.task) {
      this.currentTask = options.task;
    }

    logger.debug('UsageTrackingAiProvider created', {
      provider: providerName,
      model: modelName,
      task: this.currentTask,
      hasUserTracking: !!options?.uid,
    });
  }

  /** Record token usage and invoke callback if provided */
  private async recordTokenUsage(
    apiInputTokens: number,
    outputTokens: number,
    systemTokens: number,
    requestId: string,
  ): Promise<void> {
    // User input = total API input minus system prompt
    const userInputTokens = Math.max(0, apiInputTokens - systemTokens);
    const userTokens = userInputTokens + outputTokens;

    const costUsd = calculateCostUsd(this.modelName, apiInputTokens, outputTokens);

    // Record server-wide AI usage (full cost for billing/analytics)
    aiUsageRepository
      .recordUsage(
        this.providerName,
        this.modelName,
        apiInputTokens,
        outputTokens,
        costUsd,
        systemTokens,
      )
      .catch(err => logger.error('Failed to record AI usage', {
        request_id: requestId,
        provider: this.providerName,
        model: this.modelName,
        error: (err as Error).message,
        stack: env.NODE_ENV === 'development' ? (err as Error).stack : undefined,
      }));

    // Invoke user-level token usage callback with USER-ONLY tokens
    if (this.options?.onTokenUsage) {
      try {
        await this.options.onTokenUsage({
          inputTokens: userInputTokens,   // User input only (system subtracted)
          outputTokens,                    // AI output
          totalTokens: userTokens,         // User-only total
          systemTokens,                    // For analytics (not charged)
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
      task: this.currentTask,
      uid: this.options?.uid,
      api_input_tokens: apiInputTokens,
      output_tokens: outputTokens,
      system_tokens: systemTokens,
      user_input_tokens: userInputTokens,
      user_tokens: userTokens,
      cost_usd: costUsd.toFixed(6),
    });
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

    // Measure system tokens from actual message content (not hardcoded estimate)
    const systemTokens = measureSystemTokens(messages, this.currentTask);

    logger.debug('Budget check passed, invoking model', {
      request_id: requestId,
      provider: this.providerName,
      model: this.modelName,
      system_tokens: systemTokens,
    });

    const response = await this.inner.model.invoke(messages);
    const content = String(response.content);

    const apiInputTokens = response.usage_metadata?.input_tokens ?? 0;
    const outputTokens = response.usage_metadata?.output_tokens ?? 0;

    // Fire-and-forget: record usage but don't block the response
    this.recordTokenUsage(apiInputTokens, outputTokens, systemTokens, requestId).catch(err => {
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

    // Measure system tokens from actual message content
    const systemTokens = measureSystemTokens(messages, this.currentTask);

    logger.debug('Budget check passed, streaming model', {
      request_id: requestId,
      provider: this.providerName,
      model: this.modelName,
      system_tokens: systemTokens,
    });

    const stream = await this.inner.model.stream(messages);

    // Token counts are aggregated on the final chunk for Gemini (and most providers).
    let apiInputTokens = 0;
    let outputTokens = 0;

    for await (const chunk of stream) {
      const text = String(chunk.content);
      if (text) yield text;

      if (chunk.usage_metadata) {
        apiInputTokens = chunk.usage_metadata.input_tokens ?? apiInputTokens;
        outputTokens = chunk.usage_metadata.output_tokens ?? outputTokens;
      }
    }

    // Fire-and-forget: record usage but don't block the stream completion
    this.recordTokenUsage(apiInputTokens, outputTokens, systemTokens, requestId).catch(err => {
      logger.error('Failed to record token usage (stream)', { request_id: requestId, error: (err as Error).message });
    });
  }
}
