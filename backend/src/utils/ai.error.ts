/**
 * Parses raw AI provider errors into clean, client-safe error objects.
 * Maps provider-specific HTTP codes (429, 401, 503) to our own error codes
 * so clients never see raw Gemini/OpenAI error dumps.
 */

import logger from './logger';

/**
 * Calculates a dynamic timeout based on input length.
 * Calibrated for gemini-2.5-flash-lite (~1–2 s raw; add headroom for network + LangChain overhead).
 *
 *  ≤ 100 chars  →  8 s   (single sentence)
 *  ≤ 500 chars  → 12 s   (short paragraph)
 *  ≤ 1500 chars → 18 s   (long paragraph)
 *  > 1500 chars → 25 s   (hard cap)
 *
 * toneVariations: each extra variant adds 2 s (tone service only).
 */
export function calcAiTimeout(textLength: number, toneVariations = 1): number {
  let base: number;
  if (textLength <= 100)       base = 8_000;
  else if (textLength <= 500)  base = 12_000;
  else if (textLength <= 1500) base = 18_000;
  else                         base = 25_000;

  const variationExtra = (toneVariations - 1) * 2_000;
  return Math.min(base + variationExtra, 25_000);
}

/**
 * Races a promise against an explicit millisecond timeout.
 * Call calcAiTimeout() first so you can log the value before invoking.
 * Rejects with Error('timed out') → parseAiError maps it to AI_TIMEOUT/504.
 */
export function withAiTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timerId: ReturnType<typeof setTimeout>;
  const timer = new Promise<never>((_, reject) => {
    timerId = setTimeout(() => reject(new Error('timed out')), ms);
  });
  return Promise.race([promise, timer]).finally(() => clearTimeout(timerId));
}

export interface ParsedAiError {
  code: string;
  message: string;
  statusCode: number;
  retryAfterSeconds?: number;
}

export function parseAiError(error: Error): ParsedAiError {
  const raw = error.message ?? '';

  // Log the FULL error for debugging - use JSON.stringify to see all properties
  const errorForLogging = {
    name: error.name,
    message: raw,
    stack: error.stack,
    // Include any other properties that might be on the error object
    ...(error as any).constructor?.name && { constructor: (error as any).constructor.name },
  };

  // Try to get more details from LangChain errors
  if ((error as any).lc_error) {
    errorForLogging.langChainError = {
      name: (error as any).lc_error.name,
      message: (error as any).lc_error.message,
    };
  }

  logger.error('Raw AI provider error - FULL DETAILS', {
    errorString: JSON.stringify(errorForLogging, null, 2),
    errorKeys: Object.keys(error),
  });

  // ── Quota / Rate limit (Gemini 429, OpenAI 429) ──────────────────────────
  if (
    raw.includes('429') ||
    raw.toLowerCase().includes('quota') ||
    raw.toLowerCase().includes('rate limit') ||
    raw.toLowerCase().includes('resource_exhausted') ||
    raw.toLowerCase().includes('toomanyrequests')
  ) {
    const retryMatch = raw.match(/"retryDelay"\s*:\s*"(\d+)s"/) ?? raw.match(/retry in (\d+)/i);
    const retryAfterSeconds = retryMatch ? parseInt(retryMatch[1], 10) : undefined;

    return {
      code: 'AI_QUOTA_EXCEEDED',
      message: retryAfterSeconds
        ? `AI quota exceeded. Please retry in ${retryAfterSeconds} seconds.`
        : 'AI quota exceeded. Please check your plan or try again shortly.',
      statusCode: 429,
      retryAfterSeconds,
    };
  }

  // ── Auth / Invalid API key ────────────────────────────────────────────────
  if (
    raw.includes('401') ||
    raw.includes('403') ||
    raw.toLowerCase().includes('api_key_invalid') ||
    raw.toLowerCase().includes('invalid api key') ||
    raw.toLowerCase().includes('permission_denied')
  ) {
    return {
      code: 'AI_AUTH_ERROR',
      message: 'AI provider authentication failed. Server configuration error.',
      statusCode: 500,
    };
  }

  // ── Service unavailable ───────────────────────────────────────────────────
  if (
    raw.includes('503') ||
    raw.toLowerCase().includes('unavailable') ||
    raw.toLowerCase().includes('overloaded')
  ) {
    return {
      code: 'AI_UNAVAILABLE',
      message: 'AI service is temporarily unavailable. Please try again in a moment.',
      statusCode: 503,
    };
  }

  // ── Request timeout (our own timeout wrapper) ─────────────────────────────
  if (raw.toLowerCase().includes('timed out') || raw.toLowerCase().includes('timeout')) {
    return {
      code: 'AI_TIMEOUT',
      message: 'AI request timed out. Please try again.',
      statusCode: 504,
    };
  }

  // ── Fallback ──────────────────────────────────────────────────────────────
  return {
    code: 'AI_PROVIDER_ERROR',
    message: 'AI model failed to respond. Please try again.',
    statusCode: 502,
  };
}
