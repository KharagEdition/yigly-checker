// The basic check in the content script's controller, on a jsdom <textarea> with a fake worker.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkerRequest, WorkerResult } from "../../../src/bg/wire";
import { BASIC_DEBOUNCE_MS, CHECK_RETRY_MS, Controller } from "../../../src/content/controller";
import { DEBOUNCE_MS } from "../../../src/core/session";
import { DEFAULT_SETTINGS } from "../../../src/settings";
import type { Ask } from "../../../src/ui/ask";

/** A worker answer the test hands out when it wants. */
function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

const TEXT = "Tenzin has a apple today.";
const BASIC_ANSWER = {
  original: TEXT,
  corrections: [{ error_type: "grammar", original: "a apple", replacement: "an apple", start_index: 11, end_index: 18, explanation: "", confidence: 0.8 }],
};

describe("the controller's basic check", () => {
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

  it("runs again after a full check that started while it was answering fails (its answer was thrown away)", async () => {
    const ta = document.createElement("textarea");
    ta.getBoundingClientRect = () => ({ x: 0, y: 0, top: 0, left: 0, right: 400, bottom: 100, width: 400, height: 100, toJSON: () => ({}) });
    ta.value = TEXT;
    document.body.appendChild(ta);

    const asks: WorkerRequest[] = [];
    const firstBasic = deferred<WorkerResult<unknown>>();
    const fullCheck = deferred<WorkerResult<unknown>>();
    const ask = (async (req: WorkerRequest) => {
      asks.push(req);
      if (req.action === "basic") return asks.filter((r) => r.action === "basic").length === 1 ? firstBasic.promise : { ok: true, data: BASIC_ANSWER };
      if (req.action === "check") return fullCheck.promise;
      return { ok: false, error: { kind: "other" } };
    }) as Ask;
    const c = new Controller({ ask, openPlans: () => {}, settings: () => ({ ...DEFAULT_SETTINGS, autoCheck: true, basicCheck: true }) });
    ta.focus();
    c.start();
    const basics = () => asks.filter((r) => r.action === "basic").length;
    const checks = () => asks.filter((r) => r.action === "check").length;

    // The basic check asks the worker; before it answers, the auto full check starts.
    await vi.advanceTimersByTimeAsync(BASIC_DEBOUNCE_MS + 10);
    expect(basics()).toBe(1);
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
    expect(checks()).toBe(1);
    // The basic answer arrives while the full check runs: the session does not take it.
    firstBasic.resolve({ ok: true, data: BASIC_ANSWER });
    await vi.advanceTimersByTimeAsync(10);
    // The full check fails (also when asked once more after CHECK_RETRY_MS): the basic check must
    // underline what it can again.
    fullCheck.resolve({ ok: false, error: { kind: "network" } });
    await vi.advanceTimersByTimeAsync(CHECK_RETRY_MS + BASIC_DEBOUNCE_MS + 10);
    expect(checks()).toBe(2);
    expect(basics()).toBe(2);
  });
});
