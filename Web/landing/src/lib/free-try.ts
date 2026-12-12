// Free try: sign-in-free calls used by the public tool pages (backend /v1/try).

import { API_BASE_URL } from "./config";
import { uuid } from "./analytics";
import type { AiCall } from "./api-types";
import { attemptLimitMs, inputLength, withOneRepeat } from "./ai-retry";

export const FREE_TRY_MAX_CHARS = 300;

export interface TryCorrection {
  type: string;
  original: string;
  replacement: string;
  start: number;
  end: number;
  explanation: string;
}

export interface TryGrammarResult {
  original: string;
  corrected: string;
  language: string;
  corrections: TryCorrection[];
}

export interface TryTranslateResult {
  original: string;
  translated: string;
}

export interface TryToneResult {
  original: string;
  variations: string[];
}

/** Thrown with the API's error code ("FREE_TRY_LIMIT", "VALIDATION_ERROR", …) and HTTP status (0 = no answer). */
export class FreeTryError extends Error {
  constructor(public code: string, message: string, public status = 0) {
    super(message);
  }
}

/**
 * Each call is one action: one Idempotency-Key, a time limit per attempt and one silent repeat
 * (lib/ai-retry.ts). Each attempt sends its own X-Request-ID; the answer's is returned, so feedback
 * can point at the result.
 */
async function post<T>(path: string, body: unknown): Promise<T & AiCall> {
  const idempotencyKey = uuid();
  const json = JSON.stringify(body);
  return withOneRepeat(
    async (signal) => {
      const requestId = uuid();
      const res = await fetch(`${API_BASE_URL}/v1/try/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Request-ID": requestId, "Idempotency-Key": idempotencyKey },
        body: json,
        signal,
      });
      const answer = await res.json().catch(() => null);
      if (!res.ok || !answer?.success) {
        throw new FreeTryError(answer?.error?.code ?? "ERROR", answer?.error?.message ?? "Something went wrong. Please try again.", res.status);
      }
      return { ...(answer.data as T), requestId };
    },
    {
      limitMs: attemptLimitMs(inputLength(body)),
      fail: (code) => new FreeTryError(code, "Couldn't reach Yigly. Check your connection and try again."),
    },
  );
}

export const freeTry = {
  grammar: (text: string) => post<TryGrammarResult>("grammar", { text, language: "auto" }),
  translate: (text: string, sourceLang: string, targetLang: string) =>
    post<TryTranslateResult>("translate", { text, sourceLang, targetLang }),
  tone: (text: string, tone: "formal" | "standard" | "simple") => post<TryToneResult>("tone", { text, tone }),
};
