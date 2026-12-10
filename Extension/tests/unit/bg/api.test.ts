import { beforeEach, describe, expect, it } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { ApiClient, ENDPOINTS, REQUEST_TIMEOUT_MS, SHORT_TEXT_CHARS, attemptTimeoutMs, errorFromResponse, type FetchLike } from "../../../src/bg/api";
import { tokens } from "../../../src/bg/tokens";
import { AUTH_SIGNAL } from "../../../src/bg/wire";
import { newIdempotencyKey } from "../../../src/core/retry";

const BASE = "https://api.test.invalid";

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

type Route = (init: RequestInit) => Response | Promise<Response>;

function fakeFetch(routes: Record<string, Route[]>) {
  const calls: { path: string; init: RequestInit }[] = [];
  const fn: FetchLike = async (input, init) => {
    const path = input.replace(BASE, "");
    calls.push({ path, init });
    const queue = routes[path];
    if (!queue || queue.length === 0) throw new Error(`unexpected call ${path}`);
    const next = (queue.length > 1 ? queue.shift() : queue[0])!;
    return next(init);
  };
  return { fn, calls };
}

const auth = (init: RequestInit) => (init.headers as Record<string, string>).Authorization;

beforeEach(() => {
  fakeBrowser.reset();
});

describe("ApiClient", () => {
  it("is signed out without tokens and makes no request", async () => {
    const { fn, calls } = fakeFetch({});
    const api = new ApiClient(BASE, tokens, fn);
    const res = await api.call(ENDPOINTS.check, "POST", { text: "hi" });
    expect(res).toEqual({ ok: false, error: { kind: "signed_out" } });
    expect(calls).toEqual([]);
  });

  it("sends the Bearer token, no cookies, and returns data", async () => {
    await tokens.signIn("A1", "R1", { uid: "u", email: "e@x", name: "N" });
    const { fn, calls } = fakeFetch({ [ENDPOINTS.check]: [() => json(200, { success: true, data: { corrections: [] } })] });
    const api = new ApiClient(BASE, tokens, fn);
    expect(await api.call(ENDPOINTS.check, "POST", { text: "hi" })).toEqual({ ok: true, data: { corrections: [] } });
    expect(auth(calls[0]!.init)).toBe("Bearer A1");
    expect(calls[0]!.init.credentials).toBe("omit");
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ text: "hi" });
  });

  it("on 401 refreshes once and retries once", async () => {
    await tokens.signIn("OLD", "R1", { uid: "u", email: "e", name: "n" });
    const { fn, calls } = fakeFetch({
      [ENDPOINTS.check]: [() => json(401, { success: false, error: { code: "TOKEN_EXPIRED" } }), () => json(200, { data: { ok: 1 } })],
      [ENDPOINTS.refresh]: [() => json(200, { success: true, data: { accessToken: "NEW" } })],
    });
    const api = new ApiClient(BASE, tokens, fn);
    expect(await api.call(ENDPOINTS.check, "POST", { text: "x" })).toEqual({ ok: true, data: { ok: 1 } });
    expect(calls.map((c) => c.path)).toEqual([ENDPOINTS.check, ENDPOINTS.refresh, ENDPOINTS.check]);
    expect(auth(calls[2]!.init)).toBe("Bearer NEW");
    expect(JSON.parse(String(calls[1]!.init.body))).toEqual({ refreshToken: "R1" });
    expect(await tokens.access()).toBe("NEW");
  });

  it("shares one refresh between parallel calls", async () => {
    await tokens.signIn("OLD", "R1", { uid: "u", email: "e", name: "n" });
    let refreshes = 0;
    const { fn } = fakeFetch({
      [ENDPOINTS.check]: [(init) => (auth(init) === "Bearer NEW" ? json(200, { data: 1 }) : json(401, {}))],
      [ENDPOINTS.refresh]: [
        async () => {
          refreshes++;
          await new Promise((r) => setTimeout(r, 5));
          return json(200, { data: { accessToken: "NEW" } });
        },
      ],
    });
    const api = new ApiClient(BASE, tokens, fn);
    const results = await Promise.all([api.call(ENDPOINTS.check, "POST", {}), api.call(ENDPOINTS.check, "POST", {})]);
    expect(results.every((r) => r.ok)).toBe(true);
    expect(refreshes).toBe(1);
  });

  it("signs out when the refresh is refused", async () => {
    await tokens.signIn("OLD", "R1", { uid: "u", email: "e", name: "n" });
    const { fn } = fakeFetch({
      [ENDPOINTS.check]: [() => json(401, {})],
      [ENDPOINTS.refresh]: [() => json(401, { success: false, error: { code: "INVALID_REFRESH_TOKEN" } })],
    });
    const api = new ApiClient(BASE, tokens, fn);
    const res = await api.call(ENDPOINTS.check, "POST", {});
    expect(res).toEqual({ ok: false, error: { kind: "signed_out" } });
    expect(await tokens.refresh()).toBeNull();
    expect(await tokens.access()).toBeNull();
    expect(await tokens.user()).toBeNull();
  });

  it("keeps the tokens when the refresh fails on the network", async () => {
    await tokens.signIn("OLD", "R1", { uid: "u", email: "e", name: "n" });
    const { fn } = fakeFetch({
      [ENDPOINTS.check]: [() => json(401, {})],
      [ENDPOINTS.refresh]: [() => Promise.reject(new TypeError("Failed to fetch"))],
    });
    const api = new ApiClient(BASE, tokens, fn);
    expect((await api.call(ENDPOINTS.check, "POST", {})).ok).toBe(false);
    expect(await tokens.refresh()).toBe("R1");
  });

  it("maps a network failure", async () => {
    await tokens.signIn("A", "R", { uid: "u", email: "e", name: "n" });
    const { fn } = fakeFetch({ [ENDPOINTS.check]: [() => Promise.reject(new TypeError("offline"))] });
    const api = new ApiClient(BASE, tokens, fn);
    expect(await api.call(ENDPOINTS.check, "POST", {})).toEqual({ ok: false, error: { kind: "network" } });
  });

  it("login stores the tokens and the user", async () => {
    const { fn, calls } = fakeFetch({
      [ENDPOINTS.login]: [
        () => json(200, { success: true, data: { accessToken: "A", refreshToken: "R", user: { uid: "u1", email: "a@b", name: "Ann", picture: "" } } }),
      ],
    });
    const api = new ApiClient(BASE, tokens, fn);
    expect(await api.login("firebase")).toEqual({ ok: true, data: { uid: "u1", email: "a@b", name: "Ann" } });
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ firebaseToken: "firebase" });
    expect(auth(calls[0]!.init)).toBeUndefined();
    expect(await tokens.access()).toBe("A");
    expect(await tokens.refresh()).toBe("R");
  });

  it("login refuses a malformed answer and stores nothing", async () => {
    const { fn } = fakeFetch({ [ENDPOINTS.login]: [() => json(200, { success: true, data: { accessToken: "A" } })] });
    const api = new ApiClient(BASE, tokens, fn);
    expect((await api.login("f")).ok).toBe(false);
    expect(await tokens.refresh()).toBeNull();
  });

  it("keeps the refresh token and account out of storage.local (content scripts can read it)", async () => {
    await tokens.signIn("A", "R", { uid: "u", email: "e@x", name: "n" });
    // Only the signed-in/out signal for content scripts is there: no token, no account.
    const local = await fakeBrowser.storage.local.get(null);
    expect(Object.keys(local)).toEqual([AUTH_SIGNAL]);
    expect(Object.keys(local[AUTH_SIGNAL] as object).sort()).toEqual(["at", "signedIn"]);
    expect(JSON.stringify(local)).not.toMatch(/"A"|"R"|e@x/);
    expect(await tokens.refresh()).toBe("R");
    expect(await tokens.user()).toEqual({ uid: "u", email: "e@x", name: "n" });
  });

  it("logout gets a fresh access token first so the server ends the session", async () => {
    await tokens.signIn("A", "R", { uid: "u", email: "e", name: "n" });
    await fakeBrowser.storage.session.clear(); // browser restarted: access token gone
    const { fn, calls } = fakeFetch({
      [ENDPOINTS.refresh]: [() => json(200, { data: { accessToken: "FRESH" } })],
      [ENDPOINTS.logout]: [() => json(200, { success: true })],
    });
    const api = new ApiClient(BASE, tokens, fn);
    await api.logout();
    expect(calls.map((c) => c.path)).toEqual([ENDPOINTS.refresh, ENDPOINTS.logout]);
    expect(auth(calls[1]!.init)).toBe("Bearer FRESH");
    expect(await tokens.refresh()).toBeNull();
  });

  it("logout calls the server and clears everything even if the server fails", async () => {
    await tokens.signIn("A", "R", { uid: "u", email: "e", name: "n" });
    const { fn, calls } = fakeFetch({ [ENDPOINTS.logout]: [() => Promise.reject(new TypeError("offline"))] });
    const api = new ApiClient(BASE, tokens, fn);
    await api.logout();
    expect(calls.map((c) => c.path)).toEqual([ENDPOINTS.logout]);
    expect(await tokens.refresh()).toBeNull();
  });
});

describe("errorFromResponse", () => {
  it("reads the plan limit and its maxChars", () => {
    expect(
      errorFromResponse(413, { error: { code: "TEXT_TOO_LONG_FOR_PLAN", message: "Too long for Free.", details: { maxChars: 500 } } }),
    ).toEqual({ kind: "plan_limit", code: "TEXT_TOO_LONG_FOR_PLAN", message: "Too long for Free.", maxChars: 500 });
    expect(errorFromResponse(429, { error: { code: "WORD_LIMIT_REACHED", message: "Daily limit." } }).kind).toBe("plan_limit");
  });

  it("tells Premium's fair-use pause apart from a plan limit, with a checked resetAt", () => {
    const at = "2026-12-09T18:40:00.000Z";
    expect(errorFromResponse(429, { error: { code: "WORD_LIMIT_REACHED", message: "Fair use.", details: { scope: "fair-use", resetAt: at } } })).toEqual({
      kind: "fair_use",
      code: "WORD_LIMIT_REACHED",
      message: "Fair use.",
      resetAt: at,
    });
    expect(errorFromResponse(429, { error: { code: "WORD_LIMIT_REACHED", details: { scope: "fair-use", resetAt: "soon" } } }).resetAt).toBeUndefined();
    expect(errorFromResponse(429, { error: { code: "WORD_LIMIT_REACHED", details: { scope: "fair-use", resetAt: 5 } } }).resetAt).toBeUndefined();
    // The other scopes (Free's extras, words, the new plans' allowance) stay plan limits.
    for (const scope of ["extras", "words", "allowance"]) {
      expect(errorFromResponse(429, { error: { code: "WORD_LIMIT_REACHED", details: { scope } } }).kind).toBe("plan_limit");
    }
  });

  it("tells a rate limit apart from the plan limit", () => {
    expect(errorFromResponse(429, { error: { code: "USER_RATE_LIMIT_EXCEEDED" } }).kind).toBe("rate_limited");
  });

  it("ignores a bad maxChars and caps the message length", () => {
    const e = errorFromResponse(413, { error: { code: "TEXT_TOO_LONG_FOR_PLAN", message: "x".repeat(2000), details: { maxChars: "500" } } });
    expect(e.maxChars).toBeUndefined();
    expect(e.message).toHaveLength(500);
  });

  it("maps server errors and unreadable bodies", () => {
    expect(errorFromResponse(503, null).kind).toBe("server");
    expect(errorFromResponse(400, "nope").kind).toBe("bad_request");
  });
});

describe("timeouts", () => {
  it("aborts a request that takes too long", async () => {
    await tokens.signIn("A", "R", { uid: "u", email: "e", name: "n" });
    const fn: FetchLike = (_input, init) =>
      new Promise((_resolve, reject) => init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))));
    const api = new ApiClient(BASE, tokens, fn, 30);
    expect(await api.call(ENDPOINTS.check, "POST", {})).toEqual({ ok: false, error: { kind: "network" } });
  });

  it("the default limit stays under the worker's 30 s fetch limit", () => {
    expect(REQUEST_TIMEOUT_MS).toBeLessThan(30_000);
    expect(REQUEST_TIMEOUT_MS).toBeGreaterThan(25_000);
  });

  it("sends the request id as X-Request-ID, also on the retry after a refresh", async () => {
    await tokens.signIn("old", "refresh-1", { uid: "u", email: "", name: "" });
    const { fn, calls } = fakeFetch({
      [ENDPOINTS.check]: [() => json(401, {}), () => json(200, { success: true, data: { corrections: [] } })],
      [ENDPOINTS.refresh]: [() => json(200, { success: true, data: { accessToken: "new" } })],
    });
    const api = new ApiClient(BASE, tokens, fn);
    expect((await api.call(ENDPOINTS.check, "POST", { text: "hi" }, "req-123")).ok).toBe(true);
    const sent = calls.filter((c) => c.path === ENDPOINTS.check).map((c) => (c.init.headers as Record<string, string>)["X-Request-ID"]);
    expect(sent).toEqual(["req-123", "req-123"]);
    const refresh = calls.find((c) => c.path === ENDPOINTS.refresh)!;
    expect((refresh.init.headers as Record<string, string>)["X-Request-ID"]).toBeUndefined();
  });
});

describe("AI actions (timeout plan Step 1)", () => {
  const KEY = newIdempotencyKey();

  it("send the Idempotency-Key; other calls send none", async () => {
    await tokens.signIn("A", "R", { uid: "u", email: "e", name: "n" });
    const { fn, calls } = fakeFetch({
      [ENDPOINTS.check]: [() => json(200, { success: true, data: { corrections: [] } })],
      [ENDPOINTS.quota]: [() => json(200, { success: true, data: { quota: {} } })],
    });
    const api = new ApiClient(BASE, tokens, fn);
    await api.call(ENDPOINTS.check, "POST", { text: "hi" }, "req-1", undefined, { key: KEY, timeoutMs: 20_000 });
    await api.call(ENDPOINTS.quota, "GET");
    const header = (i: number) => (calls[i]!.init.headers as Record<string, string>)["Idempotency-Key"];
    expect(header(0)).toBe(KEY);
    expect(header(1)).toBeUndefined();
  });

  it("a short text gets 20 s a try, a longer one the usual limit", () => {
    expect(attemptTimeoutMs("Hello wrld")).toBe(20_000);
    expect(attemptTimeoutMs("a".repeat(SHORT_TEXT_CHARS))).toBe(20_000);
    expect(attemptTimeoutMs("a".repeat(SHORT_TEXT_CHARS + 1))).toBe(REQUEST_TIMEOUT_MS);
  });

  it("the try's own time limit aborts it (no connection kind)", async () => {
    await tokens.signIn("A", "R", { uid: "u", email: "e", name: "n" });
    const fn: FetchLike = (_input, init) =>
      new Promise((_resolve, reject) => init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))));
    const api = new ApiClient(BASE, tokens, fn);
    const started = Date.now();
    expect(await api.call(ENDPOINTS.check, "POST", {}, "r", undefined, { key: KEY, timeoutMs: 30 })).toEqual({ ok: false, error: { kind: "network" } });
    expect(Date.now() - started).toBeLessThan(5_000);
  });

  it("a server error keeps its status (a gateway's 502/503/504 counts as the AI being slow)", () => {
    expect(errorFromResponse(503, null)).toEqual({ kind: "server", code: undefined, message: undefined, status: 503 });
  });
});
