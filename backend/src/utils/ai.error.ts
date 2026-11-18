/**
 * Parses raw AI provider errors into clean, client-safe error objects.
 * Maps provider-specific HTTP codes (429, 401, 503) to our own error codes
 * so clients never see raw Gemini/OpenAI error dumps.
 */

/**
 * Calculates a dynamic timeout based on input length.
 * Calibrated for real-world latency including network (Mumbai → US), OpenAI API, and processing.
 *
 *  ≤ 100 chars  →  8 s   (single sentence, ~3-4s AI + 2s network + 2s buffer)
 *  ≤ 500 chars  → 12 s   (short paragraph)
 *  ≤ 1500 chars → 18 s   (long paragraph)
 *  > 1500 chars → 25 s   (hard cap)
 *
 * toneVariations: each extra variant adds 2 s (tone service only).
 * Total is capped at 25 s so we answer before Heroku's 30 s router timeout (H12).
 */
export function calcAiTimeout(textLength: number, toneVariations = 1): number {
  let base: number;
  if (textLength <= 100)       base = 10_000;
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
 * With `controller`, the timeout also aborts it, so the provider's HTTP request stops instead of
 * running (and being billed) after we've given up on it (audit 2026-11-17, API-4).
 */
export function withAiTimeout<T>(promise: Promise<T>, ms: number, controller?: AbortController): Promise<T> {
  let timerId: ReturnType<typeof setTimeout>;
  const timer = new Promise<never>((_, reject) => {
    timerId = setTimeout(() => {
      reject(new Error('timed out'));
      controller?.abort();
    }, ms);
  });
  return Promise.race([promise, timer]).finally(() => clearTimeout(timerId));
}

/**
 * What a user is told when an AI request fails. One place, so no message can leak a cause.
 *
 * Rules: say what happened in plain words, never name a provider, model, key, quota plan or
 * internal step, end with the error type (so support can tell cases apart) and, for faults that
 * are ours, point to support. The real cause only ever goes to the dev-only logs.
 */
const CUSTOMER_SUMMARY: Record<string, string> = {
  AI_QUOTA_EXCEEDED: "We're getting a lot of requests right now. Please try again shortly.",
  AI_AUTH_ERROR: 'Something went wrong on our side. Please try again later, or contact support if it keeps happening.',
  AI_UNAVAILABLE: 'The writing assistant is temporarily unavailable. Please try again in a moment.',
  AI_TIMEOUT: 'That took too long. Please try again.',
  AI_PROVIDER_ERROR: "The writing assistant couldn't finish that request. Please try again, or contact support if it keeps happening.",
  AI_INVALID_RESPONSE: "The writing assistant couldn't finish that request. Please try again, or contact support if it keeps happening.",
  AI_BUDGET_EXCEEDED: 'The service has reached its limit for now. Please try again later.',
};

/** The message shown to a user for an AI error code: a plain summary plus the error type. */
export function customerMessage(code: string, retryAfterSeconds?: number): string {
  const summary =
    code === 'AI_QUOTA_EXCEEDED' && retryAfterSeconds
      ? `We're getting a lot of requests right now. Please try again in ${retryAfterSeconds} seconds.`
      : CUSTOMER_SUMMARY[code] ?? CUSTOMER_SUMMARY.AI_PROVIDER_ERROR;
  return `${summary} (Error type: ${code})`;
}

export interface ParsedAiError {
  code: string;
  message: string;
  statusCode: number;
  retryAfterSeconds?: number;
}

export function parseAiError(error: Error): ParsedAiError {
  const raw = error.message ?? '';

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
      message: customerMessage('AI_QUOTA_EXCEEDED', retryAfterSeconds),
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
      message: customerMessage('AI_AUTH_ERROR'),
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
      message: customerMessage('AI_UNAVAILABLE'),
      statusCode: 503,
    };
  }

  // ── Request timeout (our own timeout wrapper) ─────────────────────────────
  if (raw.toLowerCase().includes('timed out') || raw.toLowerCase().includes('timeout')) {
    return {
      code: 'AI_TIMEOUT',
      message: customerMessage('AI_TIMEOUT'),
      statusCode: 504,
    };
  }

  // ── Fallback ──────────────────────────────────────────────────────────────
  return {
    code: 'AI_PROVIDER_ERROR',
    message: customerMessage('AI_PROVIDER_ERROR'),
    statusCode: 502,
  };
}
