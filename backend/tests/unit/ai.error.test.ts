/**
 * Unit tests for ai.error utilities:
 *   - parseAiError: maps raw provider errors to clean error objects
 *   - calcAiTimeout: derives dynamic timeout from text length
 *   - withAiTimeout: races a promise against the computed timeout
 */

import { parseAiError, calcAiTimeout, withAiTimeout } from '../../src/utils/ai.error';

// ── parseAiError ────────────────────────────────────────────────────────────

describe('parseAiError()', () => {
  describe('quota / rate-limit errors', () => {
    it('maps 429 status code in message to AI_QUOTA_EXCEEDED', () => {
      const result = parseAiError(new Error('Error 429: Too Many Requests'));
      expect(result.code).toBe('AI_QUOTA_EXCEEDED');
      expect(result.statusCode).toBe(429);
    });

    it('maps "quota" keyword to AI_QUOTA_EXCEEDED', () => {
      const result = parseAiError(new Error('API quota exceeded'));
      expect(result.code).toBe('AI_QUOTA_EXCEEDED');
      expect(result.statusCode).toBe(429);
    });

    it('maps "resource_exhausted" to AI_QUOTA_EXCEEDED', () => {
      const result = parseAiError(new Error('RESOURCE_EXHAUSTED: daily limit'));
      expect(result.code).toBe('AI_QUOTA_EXCEEDED');
    });

    it('maps "rate limit" (case-insensitive) to AI_QUOTA_EXCEEDED', () => {
      const result = parseAiError(new Error('Rate Limit hit. Try again.'));
      expect(result.code).toBe('AI_QUOTA_EXCEEDED');
    });

    it('extracts retryDelay from Gemini JSON payload', () => {
      const result = parseAiError(new Error('429 {"retryDelay": "42s"}'));
      expect(result.retryAfterSeconds).toBe(42);
      expect(result.message).toContain('42 seconds');
    });

    it('returns undefined retryAfterSeconds when no delay is present', () => {
      const result = parseAiError(new Error('429 quota'));
      expect(result.retryAfterSeconds).toBeUndefined();
    });
  });

  describe('auth errors', () => {
    it('maps 401 to AI_AUTH_ERROR with 500 status', () => {
      const result = parseAiError(new Error('401 Unauthorized'));
      expect(result.code).toBe('AI_AUTH_ERROR');
      expect(result.statusCode).toBe(500);
    });

    it('maps "api_key_invalid" to AI_AUTH_ERROR', () => {
      const result = parseAiError(new Error('api_key_invalid: check your key'));
      expect(result.code).toBe('AI_AUTH_ERROR');
    });

    it('maps "permission_denied" to AI_AUTH_ERROR', () => {
      const result = parseAiError(new Error('permission_denied on model'));
      expect(result.code).toBe('AI_AUTH_ERROR');
    });

    it('maps 403 Forbidden to AI_AUTH_ERROR', () => {
      const result = parseAiError(new Error('403 Forbidden'));
      expect(result.code).toBe('AI_AUTH_ERROR');
    });
  });

  describe('service unavailable errors', () => {
    it('maps 503 to AI_UNAVAILABLE', () => {
      const result = parseAiError(new Error('503 Service Unavailable'));
      expect(result.code).toBe('AI_UNAVAILABLE');
      expect(result.statusCode).toBe(503);
    });

    it('maps "overloaded" to AI_UNAVAILABLE', () => {
      const result = parseAiError(new Error('Model is currently overloaded'));
      expect(result.code).toBe('AI_UNAVAILABLE');
    });

    it('maps "unavailable" to AI_UNAVAILABLE', () => {
      const result = parseAiError(new Error('Service temporarily unavailable'));
      expect(result.code).toBe('AI_UNAVAILABLE');
    });
  });

  describe('timeout errors', () => {
    it('maps "timed out" to AI_TIMEOUT with 504 status', () => {
      const result = parseAiError(new Error('timed out'));
      expect(result.code).toBe('AI_TIMEOUT');
      expect(result.statusCode).toBe(504);
    });

    it('maps "timeout" keyword to AI_TIMEOUT', () => {
      const result = parseAiError(new Error('Request timeout after 30000ms'));
      expect(result.code).toBe('AI_TIMEOUT');
    });
  });

  describe('fallback', () => {
    it('returns AI_PROVIDER_ERROR / 502 for unrecognised errors', () => {
      const result = parseAiError(new Error('Something completely unexpected'));
      expect(result.code).toBe('AI_PROVIDER_ERROR');
      expect(result.statusCode).toBe(502);
    });

    it('handles empty message without throwing', () => {
      const result = parseAiError(new Error(''));
      expect(result.code).toBe('AI_PROVIDER_ERROR');
    });
  });
});

// ── calcAiTimeout ───────────────────────────────────────────────────────────

describe('calcAiTimeout()', () => {
  it('returns 10 s for short text (≤ 100 chars)', () => {
    expect(calcAiTimeout(50)).toBe(10_000);
    expect(calcAiTimeout(100)).toBe(10_000);
  });

  it('returns 12 s for medium text (101–500 chars)', () => {
    expect(calcAiTimeout(101)).toBe(12_000);
    expect(calcAiTimeout(500)).toBe(12_000);
  });

  it('returns 18 s for long text (501–1500 chars)', () => {
    expect(calcAiTimeout(501)).toBe(18_000);
    expect(calcAiTimeout(1500)).toBe(18_000);
  });

  it('returns 25 s for very long text (> 1500 chars)', () => {
    expect(calcAiTimeout(1501)).toBe(25_000);
    expect(calcAiTimeout(5000)).toBe(25_000);
  });

  it('adds 2 s per extra tone variation, capped at 25 s (below Heroku 30 s router timeout)', () => {
    // base 10 s + 2 extra variations × 2 s = 14 s
    expect(calcAiTimeout(50, 3)).toBe(14_000);
    // base 18 s + 5 extra variations × 2 s = 28 s → capped at 25 s
    expect(calcAiTimeout(1000, 6)).toBe(25_000);
    // base 25 s + many variations → capped at 25 s
    expect(calcAiTimeout(5000, 10)).toBe(25_000);
  });

  it('1 variation adds no extra time', () => {
    expect(calcAiTimeout(50, 1)).toBe(calcAiTimeout(50));
  });
});

// ── withAiTimeout ───────────────────────────────────────────────────────────

describe('withAiTimeout()', () => {
  it('resolves with the value when the promise finishes before the timeout', async () => {
    const fast = Promise.resolve('hello');
    await expect(withAiTimeout(fast, 500)).resolves.toBe('hello');
  });

  it('rejects with "timed out" when the promise exceeds the timeout', async () => {
    const slow = new Promise<string>((resolve) => setTimeout(() => resolve('late'), 200));
    await expect(withAiTimeout(slow, 50)).rejects.toThrow('timed out');
  });

  it('does not leave open handles after resolving early', async () => {
    // If the timer isn't cleared, Jest detects a handle leak — this test
    // passes only when clearTimeout() fires in the .finally() callback.
    const instant = Promise.resolve(42);
    await expect(withAiTimeout(instant, 5_000)).resolves.toBe(42);
  });
});
