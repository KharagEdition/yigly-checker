import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { ApiClient, ENDPOINTS } from "../../../src/bg/api";
import { MinuteLimiter, ResultCache } from "../../../src/bg/cache";
import { tokens } from "../../../src/bg/tokens";
import { MAX_CHECK_CHARS, parseWorkerRequest } from "../../../src/bg/wire";
import { createWorker } from "../../../src/bg/worker";

beforeEach(() => fakeBrowser.reset());

function setup() {
  const api = new ApiClient("https://api.test.invalid", tokens);
  const call = vi.spyOn(api, "call");
  const logout = vi.spyOn(api, "logout").mockResolvedValue();
  const openTab = vi.fn(async () => {});
  const worker = createWorker({ api, store: tokens, openTab, startSignIn: async () => "https://site/extension-signin?state=s" });
  return { worker, call, logout, openTab };
}

describe("parseWorkerRequest", () => {
  it("accepts the named actions only", () => {
    expect(parseWorkerRequest({ action: "check", text: "Hello there" })).toEqual({ action: "check", text: "Hello there" });
    expect(parseWorkerRequest({ action: "getAccount" })).toEqual({ action: "getAccount" });
    for (const bad of [null, 1, {}, { action: "fetch", url: "https://x" }, { action: "check" }, { action: "check", text: "   " }, { action: "check", text: "x".repeat(MAX_CHECK_CHARS + 1) }]) {
      expect(parseWorkerRequest(bad)).toBeNull();
    }
  });

  it("drops extra fields such as a URL", () => {
    expect(parseWorkerRequest({ action: "check", text: "abcdef", url: "https://evil" })).toEqual({ action: "check", text: "abcdef" });
  });
});

describe("worker", () => {
  it("checks through the API and caches the answer", async () => {
    const { worker, call } = setup();
    call.mockResolvedValue({ ok: true, data: { corrections: [] } });
    expect(await worker.handle({ action: "check", text: "Hello wrld" })).toEqual({ ok: true, data: { corrections: [] } });
    expect(await worker.handle({ action: "check", text: "Hello wrld" })).toEqual({ ok: true, data: { corrections: [] } });
    expect(call).toHaveBeenCalledTimes(1);
    expect(call).toHaveBeenCalledWith(ENDPOINTS.check, "POST", { text: "Hello wrld", language: "auto" });
  });

  it("does not cache errors", async () => {
    const { worker, call } = setup();
    call.mockResolvedValue({ ok: false, error: { kind: "network" } });
    await worker.handle({ action: "check", text: "abcdef" });
    await worker.handle({ action: "check", text: "abcdef" });
    expect(call).toHaveBeenCalledTimes(2);
  });

  it("signed out: account says so without calling the API", async () => {
    const { worker, call } = setup();
    expect(await worker.handle({ action: "getAccount" })).toEqual({ ok: true, data: { signedIn: false } });
    expect(call).not.toHaveBeenCalled();
  });

  it("signed in: account shows user, plan and words", async () => {
    await tokens.signIn("A", "R", { uid: "u", email: "a@b", name: "Ann" });
    const { worker, call } = setup();
    call.mockResolvedValue({ ok: true, data: { quota: { plan: "free", words: { period: "day", used: 10, limit: 5000 } } } });
    expect(await worker.handle({ action: "getAccount" })).toEqual({
      ok: true,
      data: { signedIn: true, user: { uid: "u", email: "a@b", name: "Ann" }, plan: "free", words: { period: "day", used: 10, limit: 5000 } },
    });
  });

  it("sign in opens the website page; sign out clears the cache", async () => {
    const { worker, call, logout, openTab } = setup();
    await worker.handle({ action: "signIn" });
    expect(openTab).toHaveBeenCalledWith("https://site/extension-signin?state=s");
    call.mockResolvedValue({ ok: true, data: 1 });
    await worker.handle({ action: "check", text: "abcdef" });
    expect(worker.cache.size).toBe(1);
    await worker.handle({ action: "signOut" });
    expect(logout).toHaveBeenCalled();
    expect(worker.cache.size).toBe(0);
  });
});

describe("ResultCache", () => {
  it("expires and evicts the least recently used", async () => {
    let t = 0;
    const c = new ResultCache<number>(2, 1000, () => t);
    c.set("a", 1);
    c.set("b", 2);
    c.get("a");
    c.set("c", 3);
    expect(c.get("b")).toBeUndefined();
    expect(c.get("a")).toBe(1);
    t = 2000;
    expect(c.get("a")).toBeUndefined();
  });

  it("keys are hashes, never the text", async () => {
    const k = await ResultCache.key("/v1/x", { text: "secret words" });
    expect(k).toMatch(/^[0-9a-f]{64}$/);
    expect(k).not.toContain("secret");
  });
});

describe("MinuteLimiter", () => {
  it("allows 10 a minute", () => {
    let t = 0;
    const l = new MinuteLimiter(10, () => t);
    for (let i = 0; i < 10; i++) expect(l.tryTake()).toBe(true);
    expect(l.tryTake()).toBe(false);
    t = 60_001;
    expect(l.tryTake()).toBe(true);
  });
});

describe("font", () => {
  it("hands the bundled font to content scripts as base64, and fails cleanly without it", async () => {
    const api = new ApiClient("https://api.test.invalid", tokens);
    const base = { api, store: tokens, openTab: async () => {}, startSignIn: async () => "" };
    expect(parseWorkerRequest({ action: "font", path: "/etc/passwd" })).toEqual({ action: "font" });
    expect(await createWorker({ ...base, loadFont: async () => "AAEC" }).handle({ action: "font" })).toEqual({ ok: true, data: "AAEC" });
    expect(await createWorker({ ...base, loadFont: async () => Promise.reject(new Error("x")) }).handle({ action: "font" })).toEqual({ ok: false, error: { kind: "server" } });
    expect(await createWorker(base).handle({ action: "font" })).toEqual({ ok: false, error: { kind: "bad_request" } });
  });

  it("toBase64 round-trips large byte arrays", async () => {
    const { toBase64 } = await import("../../../src/bg/worker");
    const { decodeBase64 } = await import("../../../src/overlay/font");
    const bytes = new Uint8Array(200_000).map((_, i) => (i * 7) & 0xff);
    expect(decodeBase64(toBase64(bytes))).toEqual(bytes);
  });
});
