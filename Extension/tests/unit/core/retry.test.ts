// The one silent repeat of an AI action (timeout plan Step 1): which failures repeat, only once,
// with the same key, and what the user is told when the repeat fails too.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IDEMPOTENCY_KEY, type WorkerError, type WorkerResult } from "../../../src/bg/wire";
import { AI_RETRY_MS, failureKind, hiccupText, newIdempotencyKey, withOneRetry } from "../../../src/core/retry";
import { setLang } from "../../../src/i18n";

const server = (status: number, code?: string): WorkerError => ({ kind: "server", status, code, message: "server words" });

describe("failureKind", () => {
  it("no answer is the network kind", () => {
    expect(failureKind({ kind: "network" })).toBe("network");
  });

  it("502/503/504 and the AI codes are the AI-slow kind", () => {
    for (const s of [502, 503, 504]) expect(failureKind(server(s)), String(s)).toBe("ai_slow");
    expect(failureKind(server(503, "REQUEST_FAILED"))).toBe("ai_slow");
    for (const code of ["AI_TIMEOUT", "AI_UNAVAILABLE", "AI_PROVIDER_ERROR", "AI_INVALID_RESPONSE"]) {
      expect(failureKind(server(500, code)), code).toBe("ai_slow");
      expect(failureKind({ kind: "server", code }), code).toBe("ai_slow");
    }
  });

  it("the user's plan, quota, sign-in, text, a 500 or an unreadable answer are none", () => {
    expect(failureKind(server(500))).toBeNull();
    expect(failureKind(server(500, "INTERNAL_ERROR"))).toBeNull();
    expect(failureKind({ kind: "server" })).toBeNull(); // the worker could not read the answer
    for (const kind of ["signed_out", "plan_limit", "fair_use", "rate_limited", "premium_required", "bad_request"] as const) {
      expect(failureKind({ kind, code: "AI_TIMEOUT" }), kind).toBeNull();
    }
  });
});

describe("hiccupText", () => {
  afterEach(() => setLang("en"));

  it("says which kind it was, in English and Tibetan; other errors keep their own words", () => {
    setLang("en");
    expect(hiccupText({ kind: "network" })).toBe("Couldn't reach Yigly. Check your connection and try again.");
    expect(hiccupText(server(504, "AI_TIMEOUT"))).toBe("The AI was slow to answer. Please try again.");
    expect(hiccupText({ kind: "plan_limit", code: "WORD_LIMIT_REACHED", message: "Out of words" })).toBeNull();
    setLang("bo");
    expect(hiccupText({ kind: "network" })).toBe("ཡིག་ལེགས་ལ་འབྲེལ་བ་བྱེད་མ་ཐུབ། དྲ་རྒྱའི་འབྲེལ་མཐུད་ལ་ལྟ་རྟོག་བྱས་ནས་ཡང་བསྐྱར་ཚོད་ལྟ་གནང་།");
    expect(hiccupText(server(503))).toBe("AI ཡིས་ལན་འདེབས་བྱེད་པར་ཡུན་རིང་འགོར་སོང་། ཡང་བསྐྱར་ཚོད་ལྟ་གནང་།");
  });
});

describe("newIdempotencyKey", () => {
  it("is a random UUID v4, new every time", () => {
    const keys = new Set(Array.from({ length: 50 }, newIdempotencyKey));
    expect(keys.size).toBe(50);
    for (const k of keys) expect(k).toMatch(IDEMPOTENCY_KEY);
  });
});

describe("withOneRetry", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  /** Runs withOneRetry over `answers`; returns the result and the keys each try was sent with. */
  async function run(answers: WorkerResult<number>[], goOn?: () => boolean) {
    const keys: string[] = [];
    const p = withOneRetry(async (key) => {
      keys.push(key);
      return answers[keys.length - 1]!;
    }, { goOn });
    await vi.advanceTimersByTimeAsync(AI_RETRY_MS * 3);
    return { res: await p, keys };
  }

  it("a hiccup is tried once more after AI_RETRY_MS with the same key", async () => {
    const keys: string[] = [];
    const p = withOneRetry(async (key) => {
      keys.push(key);
      return keys.length === 1 ? ({ ok: false, error: { kind: "network" } } as const) : ({ ok: true, data: 7 } as const);
    });
    await vi.advanceTimersByTimeAsync(AI_RETRY_MS - 10);
    expect(keys).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(20);
    expect(await p).toEqual({ ok: true, data: 7 });
    expect(keys).toHaveLength(2);
    expect(keys[1]).toBe(keys[0]);
  });

  it("only once: a second hiccup is returned", async () => {
    const { res, keys } = await run([{ ok: false, error: server(504, "AI_TIMEOUT") }, { ok: false, error: server(502) }, { ok: true, data: 1 }]);
    expect(res).toEqual({ ok: false, error: server(502) });
    expect(keys).toHaveLength(2);
  });

  it("never after the user's plan, quota, sign-in or text", async () => {
    for (const error of [
      { kind: "plan_limit", code: "WORD_LIMIT_REACHED" },
      { kind: "rate_limited" },
      { kind: "signed_out" },
      { kind: "bad_request", code: "VALIDATION_ERROR" },
      { kind: "server", status: 500, code: "INTERNAL_ERROR" },
    ] as WorkerError[]) {
      const { keys } = await run([{ ok: false, error }, { ok: true, data: 1 }]);
      expect(keys, error.kind).toHaveLength(1);
    }
  });

  it("not when the answer is no longer wanted (the user typed or left)", async () => {
    const { res, keys } = await run([{ ok: false, error: { kind: "network" } }, { ok: true, data: 1 }], () => false);
    expect(keys).toHaveLength(1);
    expect(res.ok).toBe(false);
  });

  it("a new action gets a new key", async () => {
    const a = await run([{ ok: true, data: 1 }]);
    const b = await run([{ ok: true, data: 1 }]);
    expect(a.keys[0]).not.toBe(b.keys[0]);
  });
});
