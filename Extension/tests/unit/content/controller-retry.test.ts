// A full check that hits a passing server or network hiccup is asked once more before an error
// shows (Desktop session.rs RETRY_AFTER, api.rs is_transient).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IDEMPOTENCY_KEY, type CheckReply, type WorkerRequest, type WorkerResult } from "../../../src/bg/wire";
import { CHECK_RETRY_MS, Controller, isHiccup } from "../../../src/content/controller";
import { DEBOUNCE_MS } from "../../../src/core/session";
import { DEFAULT_SETTINGS } from "../../../src/settings";
import type { Ask } from "../../../src/ui/ask";

const TEXT = "Tenzin has a apple today.";
const ANSWER = {
  original: TEXT,
  corrections: [{ error_type: "grammar", original: "a apple", replacement: "an apple", start_index: 11, end_index: 18, explanation: "", confidence: 0.9 }],
};
const ok = (answer: unknown): WorkerResult<CheckReply> => ({ ok: true, data: { answer, requestId: "r1" } });

describe("isHiccup", () => {
  it("no connection, a gateway error (502/503/504) and the AI provider's codes are hiccups", () => {
    expect(isHiccup({ ok: false, error: { kind: "network" } })).toBe(true);
    for (const status of [502, 503, 504]) expect(isHiccup({ ok: false, error: { kind: "server", status } })).toBe(true);
    expect(isHiccup({ ok: false, error: { kind: "server", status: 503, code: "REQUEST_FAILED" } })).toBe(true);
    for (const code of ["AI_PROVIDER_ERROR", "AI_INVALID_RESPONSE", "AI_UNAVAILABLE", "AI_TIMEOUT"]) {
      expect(isHiccup({ ok: false, error: { kind: "server", code } })).toBe(true);
    }
  });

  it("the user's plan, account, text or rate limit are not, nor a 500 or an answer the worker could not read", () => {
    expect(isHiccup({ ok: false, error: { kind: "server", code: "INTERNAL_ERROR" } })).toBe(false);
    expect(isHiccup({ ok: false, error: { kind: "server", status: 500 } })).toBe(false);
    expect(isHiccup({ ok: false, error: { kind: "server" } })).toBe(false);
    for (const kind of ["signed_out", "plan_limit", "rate_limited", "premium_required", "bad_request"] as const) {
      expect(isHiccup({ ok: false, error: { kind } })).toBe(false);
    }
  });

  it("a rules answer because the AI failed is; the fair-use rules answer and a normal answer are not", () => {
    expect(isHiccup(ok({ ...ANSWER, fallback: "rules" }))).toBe(true);
    expect(isHiccup(ok({ ...ANSWER, fallback: "rules", fairUse: { limited: true, resetAt: "2026-12-09T18:40:00Z" } }))).toBe(false);
    expect(isHiccup(ok(ANSWER))).toBe(false);
    expect(isHiccup(ok(null))).toBe(false);
  });
});

describe("the controller retries a hiccup once", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
        unobserve() {}
      },
    );
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  function setup(answers: WorkerResult<CheckReply>[]) {
    const ta = document.createElement("textarea");
    ta.getBoundingClientRect = () => ({ x: 0, y: 0, top: 0, left: 0, right: 400, bottom: 100, width: 400, height: 100, toJSON: () => ({}) });
    ta.value = TEXT;
    document.body.appendChild(ta);
    const checks: WorkerRequest[] = [];
    const ask = (async (req: WorkerRequest) => {
      if (req.action !== "check") return { ok: false, error: { kind: "bad_request" } };
      checks.push(req);
      return answers[Math.min(checks.length - 1, answers.length - 1)];
    }) as Ask;
    const c = new Controller({ ask, openPlans: () => {}, settings: () => ({ ...DEFAULT_SETTINGS, autoCheck: true, basicCheck: false }) });
    ta.focus();
    c.start();
    return { ta, checks, c };
  }

  const marks = () => document.querySelector("yigly-overlay") !== null;
  const errorShown = (c: Controller) => c.state.error;

  it("a failed first answer is asked again after CHECK_RETRY_MS, and the second answer is shown", async () => {
    const h = setup([{ ok: false, error: { kind: "server", code: "AI_UNAVAILABLE" } }, ok(ANSWER)]);
    // Up to the first request (the auto-check's own delay).
    for (let i = 0; i < 200 && h.checks.length === 0; i++) await vi.advanceTimersByTimeAsync(50);
    expect(h.checks).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(CHECK_RETRY_MS - 100);
    expect(h.checks).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(200);
    expect(h.checks).toHaveLength(2);
    // The same body and the same Idempotency-Key: the server charges it once.
    expect(h.checks[1]).toEqual(h.checks[0]);
    expect((h.checks[0] as { key?: string }).key).toMatch(IDEMPOTENCY_KEY);
    expect(marks()).toBe(true);
  });

  it("only once: a second hiccup is shown, not asked again, and says which kind it was", async () => {
    const h = setup([{ ok: false, error: { kind: "network" } }]);
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS + CHECK_RETRY_MS * 4);
    expect(h.checks).toHaveLength(2);
    expect(errorShown(h.c)).toBe("Couldn't reach Yigly. Check your connection and try again.");
  });

  it("the AI being slow twice says so, not the server's own words", async () => {
    const h = setup([{ ok: false, error: { kind: "server", status: 504, code: "AI_TIMEOUT", message: "Server words." } }]);
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS + CHECK_RETRY_MS * 4);
    expect(h.checks).toHaveLength(2);
    expect(errorShown(h.c)).toBe("The AI was slow to answer. Please try again.");
  });

  it("a plan limit is never retried", async () => {
    const h = setup([{ ok: false, error: { kind: "plan_limit", code: "WORD_LIMIT_REACHED" } }]);
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS + CHECK_RETRY_MS * 4);
    expect(h.checks).toHaveLength(1);
  });
});
