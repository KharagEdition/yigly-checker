// Free try: sign-in-free calls used by the public tool pages (backend /v1/try).

import { API_BASE_URL } from "./config";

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

/** Thrown with the API's error code ("FREE_TRY_LIMIT", "VALIDATION_ERROR", …). */
export class FreeTryError extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}

async function post<T>(path: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}/v1/try/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new FreeTryError("NETWORK", "Couldn't reach Yigly Checker. Check your connection and try again.");
  }
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    throw new FreeTryError(json?.error?.code ?? "ERROR", json?.error?.message ?? "Something went wrong. Please try again.");
  }
  return json.data as T;
}

export const freeTry = {
  grammar: (text: string) => post<TryGrammarResult>("grammar", { text, language: "auto" }),
  translate: (text: string, sourceLang: string, targetLang: string) =>
    post<TryTranslateResult>("translate", { text, sourceLang, targetLang }),
  tone: (text: string, tone: "formal" | "standard" | "simple") => post<TryToneResult>("tone", { text, tone }),
};
