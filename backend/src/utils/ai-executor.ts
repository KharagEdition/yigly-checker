/**
 * AI execution utilities - DRY refactoring.
 *
 * Centralizes AI call execution, error handling, and response processing
 * to eliminate duplication across grammar, tone, translation, and content services.
 */

import type { BaseMessage } from '@langchain/core/messages';
import { getAiProvider } from '../providers/ai/ai.factory';
import { AppError } from '../middleware/error.middleware';
import { parseAiError, calcAiTimeout, withAiTimeout } from './ai.error';
import { env } from '../config/env';
import logger from './logger';

export interface AiExecutionOptions {
  service: string;
  messages: BaseMessage[];
  textLength?: number;
  toneVariations?: number;
  timeoutMs?: number;
}

/**
 * Execute an AI call with standardized error handling and logging.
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
  } = options;

  const startTime = Date.now();
  const provider = getAiProvider();
  const timeoutMs = providedTimeout || calcAiTimeout(textLength, toneVariations);

  const model = env.AI_PROVIDER === 'gemini' ? env.GEMINI_MODEL :
                env.AI_PROVIDER === 'openai' ? env.OPENAI_MODEL :
                env.ANTHROPIC_MODEL;

  logger.info(`AI ${service} request started`, {
    request_id: 'service',
    service,
    provider: env.AI_PROVIDER,
    model,
    text_length: textLength,
    tone_variations: toneVariations,
    timeout_ms: timeoutMs,
  });

  let rawResponse: string;
  try {
    rawResponse = await withAiTimeout(provider.invoke(messages), timeoutMs);
  } catch (err) {
    const parsed = parseAiError(err as Error);
    const elapsedMs = Date.now() - startTime;

    logger.error(`AI provider error in ${service}`, {
      request_id: 'service',
      service,
      error: (err as Error).message,
      error_code: parsed.code,
      provider: env.AI_PROVIDER,
      model,
      text_length: textLength,
      timeout_ms: timeoutMs,
      elapsed_ms: elapsedMs,
    });

    throw new AppError(parsed.code, parsed.message, parsed.statusCode);
  }

  const elapsedMs = Date.now() - startTime;
  logger.info(`AI ${service} completed`, {
    request_id: 'service',
    service,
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
  serviceName: string
): Promise<T> {
  try {
    return await parser.parse(cleaned);
  } catch (err) {
    logger.error(`${serviceName} response JSON parse failed`, {
      request_id: 'service',
      service: serviceName,
      response_length: cleaned.length,
      error: (err as Error).message,
    });
    throw new AppError(
      'AI_PROVIDER_ERROR',
      `AI returned an unparseable response for ${serviceName}.`,
      502
    );
  }
}
