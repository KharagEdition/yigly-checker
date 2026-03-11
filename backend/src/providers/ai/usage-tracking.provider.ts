import type { BaseMessage } from '@langchain/core/messages';
import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import type { AiProvider } from './ai.provider';
import { aiUsageRepository } from '../../repositories/ai-usage.repository';
import { calculateCostUsd } from './ai.pricing';
import { estimateSystemPromptTokens, type EstimateTask } from '../../utils/token-estimator';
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
  /** Callback invoked with actual token usage after AI call completes */
  onTokenUsage?: (usage: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    userTokens: number;      // User content only (input - system + output)
    systemTokens: number;    // System prompt portion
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

  // Track current task for system prompt estimation
  private currentTask: EstimateTask = 'general';

  constructor(
    private readonly inner: AiProvider,
    private readonly providerName: string,
    private readonly modelName: string,
    private readonly options?: UsageTrackingOptions,
  ) {
    this.model = inner.model;

    // Store task if provided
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
    inputTokens: number,
    outputTokens: number,
    requestId: string,
  ): Promise<void> {
    const totalTokens = inputTokens + outputTokens;

    // Calculate system tokens from task
    const systemTokens = estimateSystemPromptTokens(this.currentTask);

    // User tokens = (input minus system) + output
    // This ensures users only pay for their content, not our prompts
    const userTokens = (inputTokens - systemTokens) + outputTokens;

    const costUsd = calculateCostUsd(this.modelName, inputTokens, outputTokens);

    // Record server-wide AI usage (full cost for billing)
    aiUsageRepository
      .recordUsage(
        this.providerName,
        this.modelName,
        inputTokens,
        outputTokens,
        costUsd,
        systemTokens  // NEW: Track system tokens separately for analytics
      )
      .catch(err => logger.error('Failed to record AI usage', {
        request_id: requestId,
        provider: this.providerName,
        model: this.modelName,
        error: (err as Error).message,
        stack: env.NODE_ENV === 'development' ? (err as Error).stack : undefined,
      }));

    // Invoke user-level token usage callback if provided
    if (this.options?.onTokenUsage) {
      try {
        await this.options.onTokenUsage({
          inputTokens,
          outputTokens,
          totalTokens,
          userTokens,    // Only deduct user tokens from quota
          systemTokens,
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
      input_tokens: inputTokens,
      output_tokens: outputTokens,
      user_tokens: userTokens,     // NEW
      system_tokens: systemTokens,  // NEW
      total_tokens: totalTokens,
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
