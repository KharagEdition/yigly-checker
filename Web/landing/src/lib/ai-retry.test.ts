import { afterEach, describe, expect, it, vi } from "vitest";
import {
  attemptLimitMs,
  CANCELLED,
  CLIENT_TIMEOUT,
  failureKind,
  failureMessageKey,
  inputLength,
  LONG_ATTEMPT_MS,
  NETWORK_ERROR,
  SHORT_ATTEMPT_MS,
  withOneRepeat,
} from "./ai-retry";
import { editorMessages } from "./i18n/messages/editor";

class Failed extends Error {
  constructor(public code: string, public status = 0) {
    super(code);
  }
}
const fail = (code: string) => new Failed(code);

afterEach(() => vi.useRealTimers());

describe("time limit per attempt", () => {
  it("is 20 s up to 500 characters and 30 s above", () => {
    expect(attemptLimitMs(0)).toBe(SHORT_ATTEMPT_MS);
    expect(attemptLimitMs(500)).toBe(20_000);
    expect(attemptLimitMs(501)).toBe(LONG_ATTEMPT_MS);
    expect(LONG_ATTEMPT_MS).toBe(30_000);
  });

  it("measures `text`, or Write's `prompt`", () => {
    expect(inputLength({ text: "abc", tone: "formal" })).toBe(3);
    expect(inputLength({ prompt: "a".repeat(600) })).toBe(600);
    expect(inputLength(null)).toBe(0);
  });
});

describe("which failures are repeated", () => {
  it.each([
    [NETWORK_ERROR, 0, "network"],
    [CLIENT_TIMEOUT, 0, "network"],
    ["AI_TIMEOUT", 504, "ai-slow"],
    ["AI_UNAVAILABLE", 503, "ai-slow"],
    ["AI_PROVIDER_ERROR", 502, "ai-slow"],
    ["AI_INVALID_RESPONSE", 502, "ai-slow"],
    ["REQUEST_FAILED", 502, "ai-slow"],
    ["REQUEST_FAILED", 503, "ai-slow"],
    ["ERROR", 504, "ai-slow"],
  ])("%s (%i) is %s", (code, status, kind) => {
    expect(failureKind(new Failed(code, status))).toBe(kind);
  });

  it.each([
    ["WORD_LIMIT_REACHED", 429],
    ["TOKEN_QUOTA_EXCEEDED", 429],
    ["PREMIUM_REQUIRED", 403],
    ["INVALID_TOKEN", 401],
    ["VALIDATION_ERROR", 422],
    ["PAYLOAD_TOO_LARGE", 413],
    ["RULES_BUSY", 503],
    ["REQUEST_FAILED", 500],
    [CANCELLED, 0],
    ["ERROR", 0],
  ])("%s (%i) is not", (code, status) => {
    expect(failureKind(new Failed(code, status))).toBeNull();
  });

  it("an unknown thrown value is not", () => {
    expect(failureKind(new Error("x"))).toBeNull();
    expect(failureKind(undefined)).toBeNull();
  });
});

describe("the message after the repeat failed too", () => {
  it("says which kind it was, in English and Tibetan", () => {
    expect(failureMessageKey(new Failed(CLIENT_TIMEOUT))).toBe("editor.err.network");
    expect(failureMessageKey(new Failed("AI_TIMEOUT", 504))).toBe("editor.err.aiSlow");
    expect(failureMessageKey(new Failed("WORD_LIMIT_REACHED", 429))).toBeNull();
    expect(editorMessages.en["editor.err.network"]).toBe("Couldn't reach Yigly. Check your connection and try again.");
    expect(editorMessages.en["editor.err.aiSlow"]).toBe("The AI was slow to answer. Please try again.");
    expect(editorMessages.bo["editor.err.network"]).toMatch(/^ཡིག་ལེགས་/);
    expect(editorMessages.bo["editor.err.aiSlow"]).toMatch(/^AI /);
  });
});

describe("withOneRepeat", () => {
  const opts = { limitMs: 1000, fail, delayMs: 0 };

  it("repeats a no-answer failure exactly once", async () => {
    const attempt = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    const err = (await withOneRepeat(attempt, opts).catch((e: Failed) => e)) as Failed;
    expect(attempt).toHaveBeenCalledTimes(2);
    expect(err.code).toBe(NETWORK_ERROR);
  });

  it("returns the repeat's answer", async () => {
    const attempt = vi.fn().mockRejectedValueOnce(new Failed("AI_TIMEOUT", 504)).mockResolvedValueOnce("ok");
    await expect(withOneRepeat(attempt, opts)).resolves.toBe("ok");
    expect(attempt).toHaveBeenCalledTimes(2);
  });

  it("does not repeat a quota or validation error", async () => {
    for (const e of [new Failed("WORD_LIMIT_REACHED", 429), new Failed("VALIDATION_ERROR", 422)]) {
      const attempt = vi.fn().mockRejectedValue(e);
      await expect(withOneRepeat(attempt, opts)).rejects.toBe(e);
      expect(attempt).toHaveBeenCalledTimes(1);
    }
  });

  it("ends an attempt at its time limit and repeats it after 1 s", async () => {
    vi.useFakeTimers();
    const signals: AbortSignal[] = [];
    const attempt = vi.fn(
      (signal: AbortSignal) =>
        new Promise((_, reject) => {
          signals.push(signal);
          signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
        }),
    );
    const done = withOneRepeat(attempt, { limitMs: 20_000, fail }).catch((e: Failed) => e);
    await vi.advanceTimersByTimeAsync(19_999);
    expect(signals[0].aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(signals[0].aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(999);
    expect(attempt).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(attempt).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(((await done) as Failed).code).toBe(CLIENT_TIMEOUT);
    expect(attempt).toHaveBeenCalledTimes(2);
  });

  it("never repeats after the caller cancels", async () => {
    const cancel = new AbortController();
    const attempt = vi.fn(
      (signal: AbortSignal) =>
        new Promise((_, reject) => {
          signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
          cancel.abort();
        }),
    );
    const err = (await withOneRepeat(attempt, { ...opts, signal: cancel.signal }).catch((e: Failed) => e)) as Failed;
    expect(err.code).toBe(CANCELLED);
    expect(attempt).toHaveBeenCalledTimes(1);
  });
});
