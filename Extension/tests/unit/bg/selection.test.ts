// Selection assist in the worker (docs/engineering/SELECTION-ASSIST.md §3, §4.3): the ranged check's
// wire format and cache key, Humanize, PREMIUM_REQUIRED, and the content script's "Premium?" answer.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { ApiClient, ENDPOINTS, errorFromResponse } from "../../../src/bg/api";
import { ResultCache } from "../../../src/bg/cache";
import { tokens } from "../../../src/bg/tokens";
import { MAX_TOOL_CHARS, allowedSender, parseWorkerRequest, validRange } from "../../../src/bg/wire";
import { ACCESS_TTL_MS, createWorker, premiumOf } from "../../../src/bg/worker";

beforeEach(() => fakeBrowser.reset());

function setup(clock = { now: 1_000_000 }) {
  const api = new ApiClient("https://api.test.invalid", tokens);
  const call = vi.spyOn(api, "call");
  let n = 0;
  const worker = createWorker({
    api,
    store: tokens,
    openTab: async () => {},
    startSignIn: async () => "https://site/extension-signin",
    newRequestId: () => `req-${++n}`,
    now: () => clock.now,
  });
  return { worker, call, clock };
}

describe("wire: a ranged check", () => {
  it("passes a valid range through and leaves it out when there is none", () => {
    expect(parseWorkerRequest({ action: "check", text: "i has a apple", selection: { start: 2, end: 5 } })).toEqual({ action: "check", text: "i has a apple", selection: { start: 2, end: 5 } });
    expect(parseWorkerRequest({ action: "check", text: "i has a apple" })).toEqual({ action: "check", text: "i has a apple" });
  });

  it("refuses a range the server would refuse, so nothing is sent (never null, never whitespace only)", () => {
    const text = "i has  a apple";
    for (const bad of [null, "2-5", {}, { start: 2 }, { start: 5, end: 2 }, { start: 2, end: 2 }, { start: -1, end: 3 }, { start: 0, end: 99 }, { start: 1.5, end: 3 }, { start: "2", end: 5 }, { start: 5, end: 7 }]) {
      expect(parseWorkerRequest({ action: "check", text, selection: bad }), JSON.stringify(bad)).toBeNull();
    }
  });

  it("validRange drops extra keys", () => {
    expect(validRange("abc def", { start: 0, end: 3, extra: "x" })).toEqual({ start: 0, end: 3 });
  });
});

describe("wire: Humanize and assistAccess", () => {
  it("accepts the four voices offered and refuses custom, unknown voices and long or empty text", () => {
    for (const voice of ["natural", "scholar", "storyteller", "concise"]) {
      expect(parseWorkerRequest({ action: "humanize", text: "Some text", voice })).toEqual({ action: "humanize", text: "Some text", voice });
    }
    for (const bad of [
      { action: "humanize", text: "Some text", voice: "custom" },
      { action: "humanize", text: "Some text", voice: "pirate" },
      { action: "humanize", text: "Some text" },
      { action: "humanize", text: "  ", voice: "natural" },
      { action: "humanize", text: "x".repeat(MAX_TOOL_CHARS + 1), voice: "natural" },
    ]) {
      expect(parseWorkerRequest(bad), JSON.stringify(bad).slice(0, 80)).toBeNull();
    }
  });

  it("assistAccess carries only whether to fetch", () => {
    expect(parseWorkerRequest({ action: "assistAccess", fetch: true, url: "x" })).toEqual({ action: "assistAccess", fetch: true });
    expect(parseWorkerRequest({ action: "assistAccess" })).toEqual({ action: "assistAccess", fetch: false });
  });

  it("content scripts may humanize and ask for access (the answer is a yes/no, not the account)", () => {
    const base = "chrome-extension://abc/";
    const page = { url: "https://mail.example.com/" };
    expect(allowedSender({ action: "humanize", text: "x", voice: "natural" }, page, base)).toBe(true);
    expect(allowedSender({ action: "assistAccess", fetch: true }, page, base)).toBe(true);
    expect(allowedSender({ action: "getAccount" }, page, base)).toBe(false);
  });
});

describe("api: PREMIUM_REQUIRED", () => {
  it("a 403 PREMIUM_REQUIRED is its own kind, with the server's message", () => {
    expect(errorFromResponse(403, { success: false, error: { code: "PREMIUM_REQUIRED", message: "Selection assist is available on the Premium plan." } })).toEqual({
      kind: "premium_required",
      code: "PREMIUM_REQUIRED",
      message: "Selection assist is available on the Premium plan.",
    });
    // Any other 403 stays a plain refusal.
    expect(errorFromResponse(403, { success: false, error: { code: "FORBIDDEN" } }).kind).toBe("bad_request");
  });
});

describe("worker: the ranged check's cache key includes the range", () => {
  it("sends selection in the body, and the same text with another range or none is a new request", async () => {
    const { worker, call } = setup();
    call.mockResolvedValue({ ok: true, data: { corrections: [], selection: { start: 2, end: 5, original: "has", corrected: "has" } } });
    const text = "i has a apple";
    await worker.handle({ action: "check", text, selection: { start: 2, end: 5 } });
    expect(call).toHaveBeenLastCalledWith(ENDPOINTS.check, "POST", { text, language: "auto", selection: { start: 2, end: 5 } }, "req-1", undefined, { key: expect.any(String), timeoutMs: 20_000 });
    // Same text and range: answered from the cache.
    await worker.handle({ action: "check", text, selection: { start: 2, end: 5 } });
    expect(call).toHaveBeenCalledTimes(1);
    // Another range: a new request.
    await worker.handle({ action: "check", text, selection: { start: 6, end: 13 } });
    expect(call).toHaveBeenCalledTimes(2);
    // No range: a normal check, never the ranged answer. Only it opts in to the rules fallback
    // (allowRulesFallback); a ranged body never carries it (the exact bodies above).
    await worker.handle({ action: "check", text });
    expect(call).toHaveBeenCalledTimes(3);
    expect(call).toHaveBeenLastCalledWith(ENDPOINTS.check, "POST", { text, language: "auto", allowRulesFallback: true }, "req-3", undefined, { key: expect.any(String), timeoutMs: 20_000 });
  });

  it("the keys differ and never hold the text", async () => {
    const plain = await ResultCache.key(ENDPOINTS.check, { text: "abc def", language: "auto" });
    const ranged = await ResultCache.key(ENDPOINTS.check, { text: "abc def", language: "auto", selection: { start: 0, end: 3 } });
    const other = await ResultCache.key(ENDPOINTS.check, { text: "abc def", language: "auto", selection: { start: 4, end: 7 } });
    expect(new Set([plain, ranged, other]).size).toBe(3);
    for (const k of [plain, ranged, other]) expect(k).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("worker: Humanize", () => {
  it("posts the text and voice with a request id and returns one version", async () => {
    const { worker, call } = setup();
    call.mockResolvedValue({ ok: true, data: { original: "Hi", humanized: "Hello there", voice: "natural" } });
    expect(await worker.handle({ action: "humanize", text: "Hi", voice: "natural" })).toEqual({ ok: true, data: { versions: ["Hello there"], requestId: "req-1" } });
    expect(call).toHaveBeenCalledWith(ENDPOINTS.humanize, "POST", { text: "Hi", voice: "natural", language: "auto" }, "req-1", undefined, { key: expect.any(String), timeoutMs: 20_000 });
    expect(ENDPOINTS.humanize).toBe("/v1/humanize");
  });

  it("an empty answer is an error", async () => {
    const { worker, call } = setup();
    call.mockResolvedValue({ ok: true, data: { humanized: "  " } });
    expect(await worker.handle({ action: "humanize", text: "Hi", voice: "concise" })).toEqual({ ok: false, error: { kind: "server" } });
  });
});

describe("worker: whether selection assist is open (assistAccess)", () => {
  it("premiumOf reads the paid tier the server gates on, then the plan name", () => {
    expect(premiumOf({ plan: "premium", tier: "paid" })).toBe(true);
    expect(premiumOf({ plan: "free", tier: "paid" })).toBe(true); // a tester or a group that grants Premium
    expect(premiumOf({ plan: "starter", tier: "free" })).toBe(false);
    expect(premiumOf({ plan: "premium" })).toBe(true);
    expect(premiumOf({ plan: "free" })).toBe(false);
    expect(premiumOf({})).toBeNull();
    expect(premiumOf(undefined)).toBeNull();
  });

  it("without fetch it answers from memory only and sends nothing", async () => {
    const { worker, call } = setup();
    await tokens.signIn("A", "R", { uid: "u", email: "a@b", name: "Ann" });
    expect(await worker.handle({ action: "assistAccess", fetch: false })).toEqual({ ok: true, data: { premium: null } });
    expect(call).not.toHaveBeenCalled();
  });

  it("with fetch it reads the quota once (no text), then remembers for a while", async () => {
    const { worker, call, clock } = setup();
    await tokens.signIn("A", "R", { uid: "u", email: "a@b", name: "Ann" });
    call.mockResolvedValue({ ok: true, data: { quota: { plan: "free", tier: "free" } } });
    expect(await worker.handle({ action: "assistAccess", fetch: true })).toEqual({ ok: true, data: { premium: false } });
    expect(call).toHaveBeenCalledWith(ENDPOINTS.quota, "GET");
    expect(await worker.handle({ action: "assistAccess", fetch: false })).toEqual({ ok: true, data: { premium: false } });
    expect(await worker.handle({ action: "assistAccess", fetch: true })).toEqual({ ok: true, data: { premium: false } });
    expect(call).toHaveBeenCalledTimes(1);
    clock.now += ACCESS_TTL_MS + 1;
    expect(await worker.handle({ action: "assistAccess", fetch: false })).toEqual({ ok: true, data: { premium: null } });
  });

  it("SEC-1: a plan that stays unknown is asked for at most the per-minute budget", async () => {
    const { worker, call } = setup();
    await tokens.signIn("A", "R", { uid: "u", email: "a@b", name: "Ann" });
    call.mockResolvedValue({ ok: false, error: { kind: "network" } });
    for (let i = 0; i < 15; i++) expect(await worker.handle({ action: "assistAccess", fetch: true })).toEqual({ ok: true, data: { premium: null } });
    expect(call).toHaveBeenCalledTimes(10);
  });

  it("signed out: says so without a request", async () => {
    const { worker, call } = setup();
    expect(await worker.handle({ action: "assistAccess", fetch: true })).toEqual({ ok: false, error: { kind: "signed_out" } });
    expect(call).not.toHaveBeenCalled();
  });

  it("the toolbar popup's account load also tells it", async () => {
    const { worker, call } = setup();
    await tokens.signIn("A", "R", { uid: "u", email: "a@b", name: "Ann" });
    call.mockResolvedValue({ ok: true, data: { quota: { plan: "premium", tier: "paid", words: { used: 1, limit: null } } } });
    await worker.handle({ action: "getAccount" });
    expect(await worker.handle({ action: "assistAccess", fetch: false })).toEqual({ ok: true, data: { premium: true } });
  });

  it("a 403 PREMIUM_REQUIRED (the plan changed) flips it to no; an account change forgets it", async () => {
    const { worker, call } = setup();
    await tokens.signIn("A", "R", { uid: "u", email: "a@b", name: "Ann" });
    call.mockResolvedValueOnce({ ok: true, data: { quota: { plan: "premium", tier: "paid" } } });
    expect(await worker.handle({ action: "assistAccess", fetch: true })).toEqual({ ok: true, data: { premium: true } });
    call.mockResolvedValueOnce({ ok: false, error: { kind: "premium_required", code: "PREMIUM_REQUIRED", message: "Selection assist is available on the Premium plan." } });
    const res = await worker.handle({ action: "check", text: "i has a apple", selection: { start: 2, end: 5 } });
    expect(res).toEqual({ ok: false, error: { kind: "premium_required", code: "PREMIUM_REQUIRED", message: "Selection assist is available on the Premium plan." } });
    expect(await worker.handle({ action: "assistAccess", fetch: false })).toEqual({ ok: true, data: { premium: false } });
    call.mockResolvedValueOnce({ ok: false, error: { kind: "premium_required", code: "PREMIUM_REQUIRED" } });
    expect((await worker.handle({ action: "humanize", text: "Hi", voice: "natural" })).ok).toBe(false);
    await tokens.signIn("B", "R2", { uid: "u2", email: "b@c", name: "Bo" });
    expect(await worker.handle({ action: "assistAccess", fetch: false })).toEqual({ ok: true, data: { premium: null } });
  });
});
