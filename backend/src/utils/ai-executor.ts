/**
 * AI execution utilities - DRY refactoring.
 *
 * Centralizes AI call execution, error handling, and response processing
 * to eliminate duplication across grammar, tone, translation, and content services.
 *
 * Supports task-based routing - different AI models can be used for different tasks.
 */

import type { BaseMessage } from '@langchain/core/messages';
import { getAiProvider, getAiProviderForTask, getAiProviderForModel } from '../providers/ai/ai.factory';
import { AppError } from '../middleware/error.middleware';
import { parseAiError, calcAiTimeout, withAiTimeout } from './ai.error';
import { env } from '../config/env';
import { getModelInfo, getModelForTask } from '../config/models';
import type { AiTask } from '../config/models';
import type { UsageTrackingOptions } from '../providers/ai/usage-tracking.provider';
import logger from './logger';

/** Fallback model used when primary model fails */
const FALLBACK_MODEL = 'gemini-2.5-flash-lite';

/** Information about the AI model used for a request */
export interface AiModelInfo {
  model: string;
  provider: string;
}

/**
 * Get model info for a given task or default provider.
 * Returns provider and model for logging/meta information.
 */
export function getAiModelInfo(task?: AiTask): AiModelInfo {
  if (task) {
    const modelId = getModelForTask(task);
    const modelInfo = getModelInfo(modelId);
    return {
      model: modelId,
      provider: modelInfo?.provider ?? env.AI_PROVIDER,
    };
  }

  return {
    provider: env.AI_PROVIDER,
    model: env.AI_PROVIDER === 'gemini' ? env.GEMINI_MODEL :
           env.AI_PROVIDER === 'openai' ? env.OPENAI_MODEL :
           env.ANTHROPIC_MODEL,
  };
}

export interface AiExecutionOptions {
  service: string;
  messages: BaseMessage[];
  textLength?: number;
  toneVariations?: number;
  timeoutMs?: number;
  /** Optional task for task-based model routing (e.g., 'grammar', 'tone', 'translation') */
  task?: AiTask;
  /** Request ID for distributed tracing */
  requestId?: string;
  /** Optional usage tracking options for user-level quota */
  usageOptions?: UsageTrackingOptions;
}

/**
 * Sanitize message content for logging (truncate long content).
 */
function sanitizeMessageContent(content: string, maxLength = 200): string {
  if (content.length <= maxLength) return content;
  return content.slice(0, maxLength) + '...';
}

/**
 * Execute an AI call with standardized error handling and logging.
 * Supports task-based routing when a task is provided.
 *
 * Features:
 * - Request ID propagation for distributed tracing
 * - Detailed request/response logging
 * - Fallback to gemini-2.5-flash-lite on primary model failure
 * - Enhanced error messages in development
 */
export async function executeAiCall(
  options: AiExecutionOptions
): Promise<string> {
  const {
    service,
    messages,
    textLength = 0,
    toneVariations = 1,
    timeoutMs: providedTimeout,
    task,
    requestId = 'unknown',
    usageOptions,
  } = options;

  const startTime = Date.now();
  const isDevelopment = env.NODE_ENV === 'development';

  // Use task-based routing if task is specified, otherwise use default provider
  // Pass usage options for user-level quota tracking
  // Include textLength for accurate user token charging (excludes system prompts)
  let provider;
  if (task) {
    // Only pass options when they're defined to avoid breaking existing tests
    const enrichedOptions = usageOptions && textLength > 0
      ? { ...usageOptions, textLength }
      : undefined;

    provider = enrichedOptions
      ? getAiProviderForTask(task, enrichedOptions)
      : getAiProviderForTask(task);
  } else {
    provider = getAiProvider();
  }

  // Determine model info for logging
  let providerName: string;
  let modelId: string;

  if (task) {
    modelId = getModelForTask(task);
    const modelInfo = getModelInfo(modelId);
    providerName = modelInfo?.provider ?? env.AI_PROVIDER;
  } else {
    providerName = env.AI_PROVIDER;
    modelId = env.AI_PROVIDER === 'gemini' ? env.GEMINI_MODEL :
              env.AI_PROVIDER === 'openai' ? env.OPENAI_MODEL :
              env.ANTHROPIC_MODEL;
  }

  // Use calculated timeout (no multiplier - fast models don't need it)
  const timeoutMs = providedTimeout || calcAiTimeout(textLength, toneVariations);

  // Log message preview for debugging
  const messagePreview = messages.map(m => ({
    type: m.constructor.name,
    content_preview: sanitizeMessageContent(String(m.content)),
  }));

  logger.info(`AI ${service} request started`, {
    request_id: requestId,
    service,
    provider: providerName,
    model: modelId,
    task: task ?? 'default',
    text_length: textLength,
    tone_variations: toneVariations,
    timeout_ms: timeoutMs,
    message_count: messages.length,
    messages: isDevelopment ? messagePreview : undefined,
  });

  let rawResponse: string;
  try {
    rawResponse = await withAiTimeout(provider.invoke(messages), timeoutMs);

    // Log response preview
    const responsePreview = sanitizeMessageContent(rawResponse, 500);
    logger.info(`AI ${service} response received`, {
      request_id: requestId,
      service,
      task: task ?? 'default',
      provider: providerName,
      model: modelId,
      response_length: rawResponse.length,
      response_preview: isDevelopment ? responsePreview : undefined,
    });

  } catch (err) {
    const parsed = parseAiError(err as Error);
    const elapsedMs = Date.now() - startTime;

    logger.error(`AI provider error in ${service}`, {
      request_id: requestId,
      service,
      task: task ?? 'default',
      error: (err as Error).message,
      error_code: parsed.code,
      provider: providerName,
      model: modelId,
      text_length: textLength,
      timeout_ms: timeoutMs,
      elapsed_ms: elapsedMs,
      stack: isDevelopment ? (err as Error).stack : undefined,
    });

    // If not using fallback and error is a provider error, attempt fallback
    const shouldAttemptFallback =
      env.AI_FALLBACK_ENABLED &&
      task !== undefined &&
      providerName !== 'gemini' &&
      (parsed.code === 'AI_PROVIDER_ERROR' ||
       parsed.code === 'AI_QUOTA_EXCEEDED' ||
       parsed.code === 'AI_UNAVAILABLE');

    if (shouldAttemptFallback) {
      logger.warn(`Attempting fallback to ${FALLBACK_MODEL} for ${service}`, {
        request_id: requestId,
        original_provider: providerName,
        original_model: modelId,
        original_error: parsed.code,
      });

      try {
        const fallbackProvider = getAiProviderForModel(FALLBACK_MODEL);
        rawResponse = await withAiTimeout(fallbackProvider.invoke(messages), timeoutMs);

        const responsePreview = sanitizeMessageContent(rawResponse, 500);
        logger.info(`AI ${service} fallback response received`, {
          request_id: requestId,
          service,
          task,
          provider: 'gemini',
          model: FALLBACK_MODEL,
          response_length: rawResponse.length,
          response_preview: isDevelopment ? responsePreview : undefined,
        });

      } catch (fallbackErr) {
        logger.error(`AI fallback also failed for ${service}`, {
          request_id: requestId,
          service,
          task,
          fallback_error: (fallbackErr as Error).message,
          stack: isDevelopment ? (fallbackErr as Error).stack : undefined,
        });

        throw new AppError(parsed.code, parsed.message, parsed.statusCode);
      }
    } else {
      throw new AppError(parsed.code, parsed.message, parsed.statusCode);
    }
  }

  const elapsedMs = Date.now() - startTime;
  logger.info(`AI ${service} completed`, {
    request_id: requestId,
    service,
    task: task ?? 'default',
    provider: providerName,
    model: modelId,
    elapsed_ms: elapsedMs,
  });

  return rawResponse;
}

/**
 * Clean AI JSON response by removing markdown code blocks.
 */
export function cleanAiJsonResponse(raw: string): string {
  return raw
    .replace(/^```(?:json)?\n?/, '')
    .replace(/\n?```$/, '')
    .trim();
}

/**
 * Parse AI JSON response with error handling.
 */
export async function parseAiJson<T>(
  parser: { parse: (text: string) => Promise<T> | T },
  cleaned: string,
  serviceName: string,
  requestId = 'unknown'
): Promise<T> {
  const isDevelopment = env.NODE_ENV === 'development';

  logger.debug(`Parsing JSON response for ${serviceName}`, {
    request_id: requestId,
    service: serviceName,
    response_length: cleaned.length,
    input_preview: isDevelopment ? cleaned.slice(0, 300) : undefined,
  });

  try {
    const result = await parser.parse(cleaned);
    logger.debug(`JSON parse successful for ${serviceName}`, {
      request_id: requestId,
      service: serviceName,
    });
    return result;
  } catch (err) {
    logger.error(`${serviceName} response JSON parse failed`, {
      request_id: requestId,
      service: serviceName,
      response_length: cleaned.length,
      input_preview: isDevelopment ? cleaned.slice(0, 500) : undefined,
      error: (err as Error).message,
      stack: isDevelopment ? (err as Error).stack : undefined,
    });
    throw new AppError(
      'AI_PROVIDER_ERROR',
      `AI returned an unparseable response for ${serviceName}.`,
      502
    );
  }
}
