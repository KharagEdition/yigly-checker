import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { ApiClient, ENDPOINTS, REQUEST_TIMEOUT_MS } from "../../../src/bg/api";
import { MinuteLimiter, ResultCache } from "../../../src/bg/cache";
import { tokens } from "../../../src/bg/tokens";
import { AUTH_SIGNAL, allowanceFrom, MAX_CHECK_CHARS, MAX_TOOL_CHARS, TONES, allowedSender, cleanFeedback, IDEMPOTENCY_KEY, MAX_LANGUAGE_LENGTH, parseAuthSignal, parseWorkerRequest } from "../../../src/bg/wire";
import { createWorker } from "../../../src/bg/worker";
import { newIdempotencyKey } from "../../../src/core/retry";

beforeEach(() => fakeBrowser.reset());

function setup() {
  const api = new ApiClient("https://api.test.invalid", tokens);
  const call = vi.spyOn(api, "call");
  const logout = vi.spyOn(api, "logout").mockResolvedValue();
  const openTab = vi.fn(async () => {});
  let n = 0;
  const worker = createWorker({ api, store: tokens, openTab, startSignIn: async () => "https://site/extension-signin?state=s", appVersion: "0.1.0", newRequestId: () => `req-${++n}` });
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

  it("accepts a basic check with the same text limits as a check", () => {
    expect(parseWorkerRequest({ action: "basic", text: "I has a apple", url: "x" })).toEqual({ action: "basic", text: "I has a apple" });
    for (const bad of [{ action: "basic" }, { action: "basic", text: 5 }, { action: "basic", text: "  " }, { action: "basic", text: "x".repeat(MAX_CHECK_CHARS + 1) }]) {
      expect(parseWorkerRequest(bad)).toBeNull();
    }
  });

  it("drops extra fields such as a URL", () => {
    expect(parseWorkerRequest({ action: "check", text: "abcdef", url: "https://evil" })).toEqual({ action: "check", text: "abcdef" });
  });
});

describe("worker", () => {
  it("runs the basic check locally: no API call, no rate limit, works signed out", async () => {
    const api = new ApiClient("https://api.test.invalid", tokens);
    const call = vi.spyOn(api, "call");
    const basic = vi.fn(async (text: string) => ({ original: text, corrections: [] }));
    const limiter = new MinuteLimiter(1);
    const worker = createWorker({ api, store: tokens, openTab: async () => {}, startSignIn: async () => "", basic, limiter });
    for (let i = 0; i < 3; i++) expect(await worker.handle({ action: "basic", text: "I has a apple" })).toEqual({ ok: true, data: { original: "I has a apple", corrections: [] } });
    expect(basic).toHaveBeenCalledTimes(3);
    expect(call).not.toHaveBeenCalled();
    expect(limiter.tryTake()).toBe(true); // the AI budget is untouched
  });

  it("answers a failed or missing basic check with an error", async () => {
    const { worker } = setup();
    expect(await worker.handle({ action: "basic", text: "abcdef" })).toEqual({ ok: false, error: { kind: "bad_request" } });
    const api = new ApiClient("https://api.test.invalid", tokens);
    const broken = createWorker({ api, store: tokens, openTab: async () => {}, startSignIn: async () => "", basic: async () => Promise.reject(new Error("wasm")) });
    expect(await broken.handle({ action: "basic", text: "abcdef" })).toEqual({ ok: false, error: { kind: "server" } });
  });

  it("checks through the API and caches the answer", async () => {
    const { worker, call } = setup();
    call.mockResolvedValue({ ok: true, data: { corrections: [] } });
    const reply = { ok: true, data: { answer: { corrections: [] }, requestId: "req-1" } };
    expect(await worker.handle({ action: "check", text: "Hello wrld" })).toEqual(reply);
    // A cached answer keeps the request id of the check that made it (feedback points at it).
    expect(await worker.handle({ action: "check", text: "Hello wrld" })).toEqual(reply);
    expect(call).toHaveBeenCalledTimes(1);
    expect(call).toHaveBeenCalledWith(ENDPOINTS.check, "POST", { text: "Hello wrld", language: "auto", allowRulesFallback: true }, "req-1", undefined, { key: expect.any(String), timeoutMs: 20_000 });
  });

  it("does not cache errors", async () => {
    const { worker, call } = setup();
    call.mockResolvedValue({ ok: false, error: { kind: "network" } });
    await worker.handle({ action: "check", text: "abcdef" });
    await worker.handle({ action: "check", text: "abcdef" });
    expect(call).toHaveBeenCalledTimes(2);
  });

  it("does not cache a rules-only answer (the AI was down): the next check asks the AI again", async () => {
    const { worker, call } = setup();
    call.mockResolvedValue({ ok: true, data: { corrections: [], fallback: "rules", engine: "rules" } });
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

  it("signed in: passes on the new plans' meter, only the fields the popup draws", async () => {
    await tokens.signIn("A", "R", { uid: "u", email: "a@b", name: "Ann" });
    const { worker, call } = setup();
    const allowance = {
      plan: "starter",
      shared: true,
      usedPercent: 42,
      left: { englishWords: 3800, tibetanSyllables: 600, a4Pages: { english: 7, tibetan: 2 } },
      counters: [{ id: "all-month", language: "all", period: "month", unit: "unit", used: 1, limit: 2, left: 1, resetAt: "x", approxLeft: 1 }],
    };
    call.mockResolvedValue({ ok: true, data: { quota: { plan: "starter", words: { period: "month", used: 10, limit: 5000 }, allowance } } });
    const res = await worker.handle({ action: "getAccount" });
    expect(res).toEqual({
      ok: true,
      data: {
        signedIn: true,
        user: { uid: "u", email: "a@b", name: "Ann" },
        plan: "starter",
        words: { period: "month", used: 10, limit: 5000 },
        allowance: { shared: true, usedPercent: 42, englishWords: 3800, tibetanSyllables: 600 },
      },
    });
  });

  it("signed in: a meter of the wrong shape is left out", async () => {
    await tokens.signIn("A", "R", { uid: "u", email: "a@b", name: "Ann" });
    const { worker, call } = setup();
    call.mockResolvedValue({ ok: true, data: { quota: { plan: "free", words: { period: "day", used: 10, limit: 5000 }, allowance: { usedPercent: "42" } } } });
    const res = (await worker.handle({ action: "getAccount" })) as { ok: true; data: Record<string, unknown> };
    expect("allowance" in res.data).toBe(false);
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

describe("account changes (EXT-4)", () => {
  it("a sign-out the server forced (tokens cleared by the API client) empties the result cache", async () => {
    await tokens.signIn("A", "R", { uid: "u", email: "a@b", name: "Ann" });
    const { worker, call } = setup();
    call.mockResolvedValue({ ok: true, data: 1 });
    await worker.handle({ action: "check", text: "abcdef" });
    expect(worker.cache.size).toBe(1);
    // What ApiClient does on a refused refresh or a 401.
    await tokens.clear();
    expect(worker.cache.size).toBe(0);
  });

  it("a new sign-in empties the result cache too", async () => {
    const { worker, call } = setup();
    call.mockResolvedValue({ ok: true, data: 1 });
    await worker.handle({ action: "check", text: "abcdef" });
    await tokens.signIn("A", "R", { uid: "u2", email: "b@c", name: "Bo" });
    expect(worker.cache.size).toBe(0);
  });

  it("tells content scripts through storage.local, with no token or user in the signal", async () => {
    await tokens.signIn("A", "R", { uid: "u", email: "a@b", name: "Ann" });
    const inSignal = (await fakeBrowser.storage.local.get(AUTH_SIGNAL))[AUTH_SIGNAL];
    expect(parseAuthSignal(inSignal)).toMatchObject({ signedIn: true });
    expect(Object.keys(inSignal as object).sort()).toEqual(["at", "signedIn"]);
    await tokens.clear();
    expect(parseAuthSignal((await fakeBrowser.storage.local.get(AUTH_SIGNAL))[AUTH_SIGNAL])).toMatchObject({ signedIn: false });
    expect(parseAuthSignal({ signedIn: "yes", at: 1 })).toBeNull();
    expect(parseAuthSignal(null)).toBeNull();
  });
});

describe("allowedSender (EXT-13)", () => {
  const EXT = "chrome-extension://abc/";
  it("lets only extension pages read the account or sign out", () => {
    for (const action of ["getAccount", "signOut"] as const) {
      expect(allowedSender({ action }, { url: `${EXT}popup.html` }, EXT)).toBe(true);
      expect(allowedSender({ action }, { url: `${EXT}welcome.html` }, EXT)).toBe(true);
      // A content script: its sender URL is the web page's.
      expect(allowedSender({ action }, { url: "https://mail.example.com/inbox" }, EXT)).toBe(false);
      expect(allowedSender({ action }, { url: "chrome-extension://other/popup.html" }, EXT)).toBe(false);
      expect(allowedSender({ action }, {}, EXT)).toBe(false);
      expect(allowedSender({ action }, { url: "chrome-extension://abcd/popup.html" }, EXT)).toBe(false);
    }
  });

  it("content scripts may still check, sign in and load the font", () => {
    const page = { url: "https://mail.example.com/inbox" };
    expect(allowedSender({ action: "check", text: "abcdef" }, page, EXT)).toBe(true);
    expect(allowedSender({ action: "signIn" }, page, EXT)).toBe(true);
    expect(allowedSender({ action: "font" }, page, EXT)).toBe(true);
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

describe("parseWorkerRequest: Rewrite, Translate, feedback", () => {
  it("accepts the friendly tone", () => {
    expect(parseWorkerRequest({ action: "rewrite", text: "Hello", tone: "friendly" })).toEqual({ action: "rewrite", text: "Hello", tone: "friendly", fresh: false });
    expect(TONES).toContain("friendly");
  });

  it("accepts known tones and targets within the 3,000-character limit", () => {
    expect(parseWorkerRequest({ action: "rewrite", text: "Hello", tone: "formal", fresh: true })).toEqual({ action: "rewrite", text: "Hello", tone: "formal", fresh: true });
    expect(parseWorkerRequest({ action: "rewrite", text: "Hello", tone: "formal" })).toEqual({ action: "rewrite", text: "Hello", tone: "formal", fresh: false });
    expect(parseWorkerRequest({ action: "translate", text: "Hello", target: "bo" })).toEqual({ action: "translate", text: "Hello", target: "bo" });
    for (const bad of [
      { action: "rewrite", text: "Hello", tone: "pirate" },
      { action: "rewrite", text: " ", tone: "formal" },
      { action: "rewrite", text: "x".repeat(MAX_TOOL_CHARS + 1), tone: "formal" },
      { action: "translate", text: "Hello", target: "xx" },
      { action: "translate", text: "Hello" },
      { action: "feedback", payload: { feature: "grammar" } },
      { action: "feedback", payload: { feature: "keyboard", rating: "up" } },
      { action: "feedback" },
    ]) {
      expect(parseWorkerRequest(bad), JSON.stringify(bad).slice(0, 80)).toBeNull();
    }
  });
});

describe("cleanFeedback", () => {
  it("keeps only the backend's fields, cuts long text, and drops platform, screen and unknown keys", () => {
    const out = cleanFeedback({
      feature: "grammar",
      rating: "down",
      issues: ["wrong_correction", "nonsense", "wrong_correction"],
      comment: "  bad fix  ",
      inputText: "x".repeat(12_000),
      requestId: "req-1",
      suggestion: { original: "teh", replacement: "the", type: "spelling", extra: 1 },
      suggestions: [{ original: "a", replacement: "b", type: "grammar", status: "accepted" }, { status: "bogus" }, 5],
      platform: "android",
      screen: "x",
      appVersion: "9",
      uid: "someone-else",
    });
    expect(out).toEqual({
      feature: "grammar",
      rating: "down",
      issues: ["wrong_correction"],
      comment: "bad fix",
      inputText: "x".repeat(10_000),
      requestId: "req-1",
      suggestion: { original: "teh", replacement: "the", type: "spelling" },
      suggestions: [{ original: "a", replacement: "b", type: "grammar", status: "accepted" }],
    });
  });
  it("sends a 21-character language name whole", () => {
    // "chinese (traditional)" is 21 characters; a cap of 20 sent "chinese (traditiona".
    const name = "chinese (traditional)";
    const out = cleanFeedback({ feature: "translation", rating: "down", sourceLanguage: name, targetLanguage: name })!;
    expect(out.sourceLanguage).toBe(name);
    expect(out.targetLanguage).toBe(name);
    expect(MAX_LANGUAGE_LENGTH).toBe(40); // the backend's MAX_LANGUAGE_LENGTH
    expect(cleanFeedback({ feature: "translation", rating: "down", targetLanguage: "x".repeat(50) })!.targetLanguage).toBe("x".repeat(40));
  });
  it("never leaves half a surrogate pair at a cut", () => {
    const text = "a".repeat(1999) + "\u{1F600}";
    expect((cleanFeedback({ feature: "grammar", comment: text })!.comment as string).length).toBe(1999);
  });
});

describe("worker: Rewrite, Translate, feedback", () => {
  it("rewrite asks for three versions with a request id and returns them", async () => {
    const { worker, call } = setup();
    call.mockResolvedValue({ ok: true, data: { variations: ["One.", "", 3, "Two."] } });
    expect(await worker.handle({ action: "rewrite", text: "Hello", tone: "formal", fresh: true })).toEqual({ ok: true, data: { versions: ["One.", "Two."], requestId: "req-1" } });
    expect(call).toHaveBeenCalledWith(ENDPOINTS.rewrite, "POST", { text: "Hello", tone: "formal", language: "auto", variations: 3, fresh: true }, "req-1", undefined, { key: expect.any(String), timeoutMs: 20_000 });
  });

  it("translate sends auto as the source and returns one version", async () => {
    const { worker, call } = setup();
    call.mockResolvedValue({ ok: true, data: { translated: "བཀྲ་ཤིས་བདེ་ལེགས།" } });
    expect(await worker.handle({ action: "translate", text: "Hello", target: "bo" })).toEqual({ ok: true, data: { versions: ["བཀྲ་ཤིས་བདེ་ལེགས།"], requestId: "req-1" } });
    expect(call).toHaveBeenCalledWith(ENDPOINTS.translate, "POST", { text: "Hello", sourceLang: "auto", targetLang: "bo" }, "req-1", undefined, { key: expect.any(String), timeoutMs: 20_000 });
  });

  it("sends the content script's Idempotency-Key, and a longer text gets the usual time limit", async () => {
    const { worker, call } = setup();
    call.mockResolvedValue({ ok: true, data: { variations: ["One."] } });
    const key = newIdempotencyKey();
    const long = "Hello. ".repeat(100);
    const req = parseWorkerRequest({ action: "rewrite", text: long, tone: "formal", key })!;
    await worker.handle(req);
    expect(call).toHaveBeenLastCalledWith(ENDPOINTS.rewrite, "POST", expect.anything(), "req-1", undefined, { key, timeoutMs: REQUEST_TIMEOUT_MS });
    // Anything but a UUID v4 is left out (the worker makes its own key), never refused.
    for (const bad of ["not-a-key", 42, key.toUpperCase(), `${key.slice(0, 14)}1${key.slice(15)}`]) {
      const r = parseWorkerRequest({ action: "translate", text: "Hello", target: "bo", key: bad });
      expect(r).toEqual({ action: "translate", text: "Hello", target: "bo" });
    }
    await worker.handle({ action: "translate", text: "Hello", target: "bo" });
    const made = (call.mock.calls.at(-1)![5] as { key: string }).key;
    expect(made).toMatch(IDEMPOTENCY_KEY);
  });

  it("an empty answer is an error, not an empty list", async () => {
    const { worker, call } = setup();
    call.mockResolvedValue({ ok: true, data: { variations: [] } });
    expect(await worker.handle({ action: "rewrite", text: "Hello", tone: "formal", fresh: false })).toEqual({ ok: false, error: { kind: "server" } });
    call.mockResolvedValue({ ok: true, data: { translated: " " } });
    expect(await worker.handle({ action: "translate", text: "Hello", target: "bo" })).toEqual({ ok: false, error: { kind: "server" } });
  });

  it("rewrites and translations share the checks' per-minute budget", async () => {
    const api = new ApiClient("https://api.test.invalid", tokens);
    const call = vi.spyOn(api, "call").mockResolvedValue({ ok: true, data: { variations: ["x"] } });
    const worker = createWorker({ api, store: tokens, openTab: async () => {}, startSignIn: async () => "", limiter: new MinuteLimiter(1) });
    await worker.handle({ action: "rewrite", text: "Hello", tone: "formal", fresh: false });
    expect(await worker.handle({ action: "translate", text: "Hello", target: "bo" })).toEqual({ ok: false, error: { kind: "rate_limited" } });
    expect(call).toHaveBeenCalledTimes(1);
  });

  it("feedback goes in as web / browser_extension with the extension's version", async () => {
    const { worker, call } = setup();
    call.mockResolvedValue({ ok: true, data: { id: "f1" } });
    const req = parseWorkerRequest({ action: "feedback", payload: { feature: "grammar", rating: "up", platform: "ios" } })!;
    expect(await worker.handle(req)).toEqual({ ok: true, data: null });
    expect(call).toHaveBeenCalledWith(ENDPOINTS.feedback, "POST", { feature: "grammar", rating: "up", platform: "web", screen: "browser_extension", appVersion: "extension-0.1.0" });
  });

  it("feedback has its own small per-minute limit", async () => {
    const api = new ApiClient("https://api.test.invalid", tokens);
    vi.spyOn(api, "call").mockResolvedValue({ ok: true, data: {} });
    const worker = createWorker({ api, store: tokens, openTab: async () => {}, startSignIn: async () => "", feedbackLimiter: new MinuteLimiter(1) });
    await worker.handle({ action: "feedback", payload: { feature: "grammar", rating: "up" } });
    expect(await worker.handle({ action: "feedback", payload: { feature: "grammar", rating: "up" } })).toEqual({ ok: false, error: { kind: "rate_limited" } });
  });
});

describe("allowanceFrom (new plans' meter)", () => {
  const good = { plan: "premium", shared: false, usedPercent: 10, left: { englishWords: 1000, tibetanSyllables: 200, a4Pages: { english: 2, tibetan: 1 } }, counters: [] };

  it("keeps the four fields the popup draws", () => {
    expect(allowanceFrom(good)).toEqual({ shared: false, usedPercent: 10, englishWords: 1000, tibetanSyllables: 200 });
    expect(allowanceFrom({ ...good, shared: true })?.shared).toBe(true);
  });

  it("is null when absent (older server or flag off)", () => {
    expect(allowanceFrom(undefined)).toBeNull();
    expect(allowanceFrom(null)).toBeNull();
    expect(allowanceFrom("x")).toBeNull();
  });

  it("is null for a shape it cannot draw", () => {
    expect(allowanceFrom({ ...good, usedPercent: "10" })).toBeNull();
    expect(allowanceFrom({ ...good, usedPercent: Number.NaN })).toBeNull();
    expect(allowanceFrom({ ...good, left: null })).toBeNull();
    expect(allowanceFrom({ ...good, left: { englishWords: 1, tibetanSyllables: -1 } })).toBeNull();
    expect(allowanceFrom({ ...good, left: { englishWords: "1", tibetanSyllables: 2 } })).toBeNull();
  });

  it("caps the percent at 100 and treats a missing shared as separate allowances", () => {
    expect(allowanceFrom({ ...good, shared: undefined, usedPercent: 140 })).toEqual({ shared: false, usedPercent: 100, englishWords: 1000, tibetanSyllables: 200 });
  });
});
