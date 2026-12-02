// The extension's rules results upload (src/bg/rules-upload.ts) driven through the worker's messages:
// the final text only, at once on an AI check or a settle message, never offline or signed out.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { RULES_UPLOAD_IDLE_MS, type RulesUploadBatch } from "../../../../shared/basic-check/rules-upload";
import { ApiClient, ENDPOINTS } from "../../../src/bg/api";
import { MinuteLimiter } from "../../../src/bg/cache";
import { createExtensionUploader } from "../../../src/bg/rules-upload";
import { tokens } from "../../../src/bg/tokens";
import { parseWorkerRequest } from "../../../src/bg/wire";
import { createWorker } from "../../../src/bg/worker";

const FIELD = "k3j9a0b1c2d3e4f5g6-f1";

/** A token store the test signs in and out of synchronously. */
function fakeStore(signedIn: boolean) {
  const listeners = new Set<(s: boolean) => void>();
  const state = { signedIn };
  return {
    state,
    access: async () => (state.signedIn ? "A" : null),
    refresh: async () => (state.signedIn ? "R" : null),
    onChange(cb: (s: boolean) => void) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    set(next: boolean) {
      state.signedIn = next;
      for (const l of listeners) l(next);
    },
  };
}

/** The basic check's answer: "wnat" → "want" wherever it is. */
async function basic(text: string) {
  const at = text.indexOf("wnat");
  return { original: text, corrections: at < 0 ? [] : [{ error_type: "spelling", original: "wnat", replacement: "want", start_index: at, end_index: at + 4 }] };
}

function setup(opts: { signedIn?: boolean; online?: boolean } = {}) {
  const api = new ApiClient("https://api.test.invalid", tokens);
  const call = vi.spyOn(api, "call").mockResolvedValue({ ok: true, data: { accepted: 1, stored: true } });
  const store = fakeStore(opts.signedIn ?? true);
  const net = { online: opts.online ?? true };
  const rulesUpload = createExtensionUploader({ api, store, appVersion: "0.1.0", isOnline: () => net.online });
  const worker = createWorker({ api, store: tokens, openTab: async () => {}, startSignIn: async () => "", basic, rulesUpload, newRequestId: () => "req-1" });
  const uploads = () => call.mock.calls.filter((c) => c[0] === ENDPOINTS.rulesResults).map((c) => c[2] as RulesUploadBatch);
  return { worker, call, store, net, uploads };
}

describe("rules upload through the worker", () => {
  beforeEach(() => {
    fakeBrowser.reset();
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it("sends only the final text once typing settles, not one row per pause", async () => {
    const { worker, uploads } = setup();
    for (const text of ["i", "i wnat", "i wnat to go", "i wnat to go to delhi."]) {
      await worker.handle({ action: "basic", text, fieldId: FIELD });
      await vi.advanceTimersByTimeAsync(2_000);
    }
    expect(uploads()).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(RULES_UPLOAD_IDLE_MS);
    expect(uploads()).toEqual([
      {
        platform: "extension",
        appVersion: "0.1.0",
        items: [
          {
            text: "i wnat to go to delhi.",
            language: "en",
            engine: "harper",
            fieldId: FIELD,
            trigger: "idle",
            fixes: [{ start: 2, end: 6, original: "wnat", replacement: "want", ruleId: null, errorType: "spelling", kind: "fix" }],
          },
        ],
      },
    ]);
    // Nothing more later.
    await vi.advanceTimersByTimeAsync(RULES_UPLOAD_IDLE_MS * 3);
    expect(uploads()).toHaveLength(1);
  });

  it("settles at once when an AI check of the field starts, without delaying the check", async () => {
    const { worker, call, uploads } = setup();
    await worker.handle({ action: "basic", text: "i wnat tea.", fieldId: FIELD });
    await worker.handle({ action: "check", text: "i wnat tea.", fieldId: FIELD });
    await vi.advanceTimersByTimeAsync(0);
    expect(uploads()).toHaveLength(1);
    expect(uploads()[0]?.items[0]).toMatchObject({ text: "i wnat tea.", trigger: "ai_check", fieldId: FIELD });
    // The check itself went out as before (the field id is not part of its body).
    expect(call).toHaveBeenCalledWith(ENDPOINTS.check, "POST", { text: "i wnat tea.", language: "auto", allowRulesFallback: true }, "req-1");
    await vi.advanceTimersByTimeAsync(RULES_UPLOAD_IDLE_MS * 2);
    expect(uploads()).toHaveLength(1);
  });

  it("a selection check does not settle the field", async () => {
    const { worker, uploads } = setup();
    await worker.handle({ action: "basic", text: "i wnat tea.", fieldId: FIELD });
    await worker.handle({ action: "check", text: "i wnat tea.", selection: { start: 0, end: 6 } });
    await vi.advanceTimersByTimeAsync(0);
    expect(uploads()).toHaveLength(0);
  });

  it.each(["blur", "accept", "close"] as const)("settles at once on %s", async (trigger) => {
    const { worker, uploads } = setup();
    await worker.handle({ action: "basic", text: "Hello wrld.", fieldId: FIELD });
    expect(await worker.handle({ action: "rulesSettle", fieldId: FIELD, trigger })).toEqual({ ok: true, data: null });
    expect(uploads().map((b) => b.items[0]?.trigger)).toEqual([trigger]);
  });

  it("offline: sends nothing, then or later", async () => {
    const { worker, net, uploads } = setup({ online: false });
    await worker.handle({ action: "basic", text: "Hello wrld.", fieldId: FIELD });
    await worker.handle({ action: "rulesSettle", fieldId: FIELD, trigger: "blur" });
    net.online = true; // back online: the dropped text is not queued
    await vi.advanceTimersByTimeAsync(RULES_UPLOAD_IDLE_MS * 3);
    await worker.handle({ action: "rulesSettle", fieldId: FIELD, trigger: "close" });
    expect(uploads()).toHaveLength(0);
  });

  it("signed out: sends nothing", async () => {
    const { worker, uploads } = setup({ signedIn: false });
    await worker.handle({ action: "basic", text: "Hello wrld.", fieldId: FIELD });
    await vi.advanceTimersByTimeAsync(RULES_UPLOAD_IDLE_MS * 2);
    await worker.handle({ action: "rulesSettle", fieldId: FIELD, trigger: "blur" });
    expect(uploads()).toHaveLength(0);
  });

  it("a sign-out drops the pending text (nothing typed under one account is sent under another)", async () => {
    const { worker, store, uploads } = setup();
    await worker.handle({ action: "basic", text: "Hello wrld.", fieldId: FIELD });
    store.set(false);
    store.set(true);
    await vi.advanceTimersByTimeAsync(RULES_UPLOAD_IDLE_MS * 2);
    await worker.handle({ action: "rulesSettle", fieldId: FIELD, trigger: "blur" });
    expect(uploads()).toHaveLength(0);
  });

  it("does not send unchanged paragraphs again", async () => {
    const { worker, uploads } = setup();
    await worker.handle({ action: "basic", text: "First para.\nSecond para.", fieldId: FIELD });
    await worker.handle({ action: "rulesSettle", fieldId: FIELD, trigger: "blur" });
    await worker.handle({ action: "basic", text: "First para.\nSecond para, edited.", fieldId: FIELD });
    await worker.handle({ action: "rulesSettle", fieldId: FIELD, trigger: "blur" });
    await worker.handle({ action: "basic", text: "First para.\nSecond para, edited.", fieldId: FIELD });
    await worker.handle({ action: "rulesSettle", fieldId: FIELD, trigger: "blur" });
    expect(uploads().map((b) => b.items.map((i) => i.text))).toEqual([["First para.", "Second para."], ["Second para, edited."]]);
  });

  it("a basic check without a field id uploads nothing", async () => {
    const { worker, uploads } = setup();
    await worker.handle({ action: "basic", text: "Hello wrld." });
    await vi.advanceTimersByTimeAsync(RULES_UPLOAD_IDLE_MS * 2);
    expect(uploads()).toHaveLength(0);
  });

  it("drops uploads past the per-minute limit (never queued)", async () => {
    const api = new ApiClient("https://api.test.invalid", tokens);
    const call = vi.spyOn(api, "call").mockResolvedValue({ ok: true, data: {} });
    const up = createExtensionUploader({ api, store: fakeStore(true), isOnline: () => true, limiter: new MinuteLimiter(1) });
    up.update("a", "One.", null);
    up.update("b", "Two.", null);
    await up.settle("a", "blur");
    await up.settle("b", "blur");
    expect(call).toHaveBeenCalledTimes(1);
  });
});

describe("rules upload messages", () => {
  it("accepts an opaque field id on basic and check, and refuses anything else as one", () => {
    expect(parseWorkerRequest({ action: "basic", text: "Hello", fieldId: FIELD })).toEqual({ action: "basic", text: "Hello", fieldId: FIELD });
    expect(parseWorkerRequest({ action: "check", text: "Hello", fieldId: FIELD })).toEqual({ action: "check", text: "Hello", fieldId: FIELD });
    // A URL, a name with spaces or an over-long id is not a field id: dropped, the check still runs.
    for (const bad of ["https://example.com/a", "my field", "x".repeat(65), 5, ""]) {
      expect(parseWorkerRequest({ action: "basic", text: "Hello", fieldId: bad })).toEqual({ action: "basic", text: "Hello" });
    }
  });

  it("accepts rulesSettle with the content script's triggers only", () => {
    expect(parseWorkerRequest({ action: "rulesSettle", fieldId: FIELD, trigger: "blur" })).toEqual({ action: "rulesSettle", fieldId: FIELD, trigger: "blur" });
    for (const bad of [
      { action: "rulesSettle", fieldId: FIELD, trigger: "idle" },
      { action: "rulesSettle", fieldId: FIELD, trigger: "ai_check" },
      { action: "rulesSettle", fieldId: FIELD },
      { action: "rulesSettle", fieldId: "https://x", trigger: "blur" },
      { action: "rulesSettle", trigger: "close" },
    ]) {
      expect(parseWorkerRequest(bad)).toBeNull();
    }
  });
});
