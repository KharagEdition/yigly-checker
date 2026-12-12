import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fb = vi.hoisted(() => ({ auth: { currentUser: null as unknown }, getIdToken: vi.fn() }));
vi.mock("firebase/auth", () => ({ signOut: vi.fn(), signInWithPopup: vi.fn(), getIdToken: fb.getIdToken, getRedirectResult: vi.fn() }));
vi.mock("./firebase", () => ({ auth: fb.auth, getGoogleProvider: vi.fn() }));
vi.mock("./config", () => ({ API_BASE_URL: "http://api.test" }));

import { apiClient, ApiError, SESSION_EXPIRED_EVENT } from "./api-client";
import { getAccessToken, getRefreshToken, storeTokens } from "./auth";

const fetchMock = vi.fn();
const json = (status: number, body: unknown = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
/** The backend's answer to an expired or invalid access token (auth.middleware.ts). */
const expired = () => json(401, { success: false, error: { code: "INVALID_TOKEN", message: "Token is expired or invalid." } });
const urls = () => fetchMock.mock.calls.map(([u]) => String(u).replace("http://api.test", ""));

let expiredEvents = 0;
const onExpired = () => expiredEvents++;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  fetchMock.mockReset();
  fb.auth.currentUser = null;
  fb.getIdToken.mockReset().mockResolvedValue("firebase-id-token");
  expiredEvents = 0;
  window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  vi.unstubAllGlobals();
});

describe("WEB-3: the API client refreshes from the tab-scoped token store", () => {
  it("on 401 refreshes with the stored refresh token and keeps the new access token out of localStorage", async () => {
    storeTokens("expired", "refresh-1");
    fetchMock
      .mockResolvedValueOnce(expired())
      .mockResolvedValueOnce(json(200, { success: true, data: { accessToken: "fresh" } }))
      .mockResolvedValueOnce(json(200, { success: true, data: { uid: "u" } }));

    await apiClient.getMe();

    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ refreshToken: "refresh-1" });
    expect(fetchMock.mock.calls[2][1].headers.Authorization).toBe("Bearer fresh");
    expect(getAccessToken()).toBe("fresh");
    expect(localStorage.getItem("yigly_access_token")).toBeNull();
  });
});

describe("WEB-8: refresh only an expired token, and sign out only when the server refuses", () => {
  it("account deletion's 401 REAUTH_REQUIRED goes to the caller without a refresh", async () => {
    storeTokens("access-1", "refresh-1");
    fetchMock.mockResolvedValueOnce(json(401, { success: false, error: { code: "REAUTH_REQUIRED", message: "Please sign in again." } }));

    const err = await apiClient.deleteAccount("old-firebase-token").catch((e) => e);

    expect(err).toBeInstanceOf(ApiError);
    expect(err.code).toBe("REAUTH_REQUIRED");
    expect(urls()).toEqual(["/v1/user"]);
    expect(getAccessToken()).toBe("access-1");
    expect(expiredEvents).toBe(0);
  });

  it("a refused refresh token is replaced through Firebase, and the call retried", async () => {
    storeTokens("expired", "revoked");
    fb.auth.currentUser = { uid: "u" };
    fetchMock
      .mockResolvedValueOnce(expired())
      .mockResolvedValueOnce(json(401, { error: { code: "INVALID_TOKEN" } }))
      .mockResolvedValueOnce(json(200, { success: true, data: { accessToken: "new-access", refreshToken: "new-refresh" } }))
      .mockResolvedValueOnce(json(200, { success: true, data: { uid: "u" } }));

    await apiClient.getMe();

    expect(urls()).toEqual(["/v1/user/me", "/v1/auth/refresh", "/v1/auth/login", "/v1/user/me"]);
    expect(JSON.parse(fetchMock.mock.calls[2][1].body)).toEqual({ firebaseToken: "firebase-id-token" });
    expect(fetchMock.mock.calls[3][1].headers.Authorization).toBe("Bearer new-access");
    expect(getRefreshToken()).toBe("new-refresh");
    expect(expiredEvents).toBe(0);
  });

  it("when both are refused the session ends with an event (no silent redirect)", async () => {
    storeTokens("expired", "revoked");
    fetchMock.mockResolvedValueOnce(expired()).mockResolvedValueOnce(json(401, { error: { code: "INVALID_TOKEN" } }));

    await expect(apiClient.getMe()).rejects.toBeInstanceOf(ApiError);

    expect(getAccessToken()).toBeNull();
    expect(expiredEvents).toBe(1);
    expect(window.location.search).not.toContain("auth=expired");
  });

  it("a 5xx from the refresh keeps the session", async () => {
    storeTokens("expired", "refresh-1");
    fetchMock.mockResolvedValueOnce(expired()).mockResolvedValueOnce(json(503));

    await expect(apiClient.getMe()).rejects.toBeInstanceOf(ApiError);

    expect(getAccessToken()).toBe("expired");
    expect(getRefreshToken()).toBe("refresh-1");
    expect(expiredEvents).toBe(0);
  });

  it("a lost connection during the refresh keeps the session", async () => {
    storeTokens("expired", "refresh-1");
    fetchMock.mockResolvedValueOnce(expired()).mockRejectedValueOnce(new TypeError("Failed to fetch"));

    await expect(apiClient.getMe()).rejects.toBeInstanceOf(ApiError);

    expect(getRefreshToken()).toBe("refresh-1");
    expect(expiredEvents).toBe(0);
  });
});

describe("a result kept on this device", () => {
  it("gets a new requestId instead of the earlier request's", async () => {
    storeTokens("access-1", "refresh-1");
    const body = { success: true, data: { corrections: [], language: "en", meta: { cached: true, cacheVersion: "v1" } } };
    fetchMock.mockResolvedValueOnce(json(200, body));

    const first = await apiClient.checkGrammar({ text: "kept text", language: "auto" });
    const second = await apiClient.checkGrammar({ text: "kept text", language: "auto" });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(second.fromDevice).toBe(true);
    expect(second.requestId).toBeTruthy();
    expect(second.requestId).not.toBe(first.requestId);
  });
});

describe("account deletion", () => {
  it("sends DELETE /v1/user with the fresh Firebase token and the access token", async () => {
    storeTokens("access-1", "refresh-1");
    fetchMock.mockResolvedValueOnce(json(200, { success: true, data: { deleted: true } }));

    await apiClient.deleteAccount("fresh-firebase-token");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://api.test/v1/user");
    expect(init.method).toBe("DELETE");
    expect(JSON.parse(init.body)).toEqual({ firebaseToken: "fresh-firebase-token" });
    expect(init.headers.Authorization).toBe("Bearer access-1");
  });
});

describe("timeout plan Step 1: one Idempotency-Key per action, one silent repeat", () => {
  const ok = (data: unknown) => json(200, { success: true, data });
  const keyOf = (i: number) => fetchMock.mock.calls[i][1].headers["Idempotency-Key"];
  const idOf = (i: number) => fetchMock.mock.calls[i][1].headers["X-Request-ID"];

  afterEach(() => vi.useRealTimers());

  it("repeats a dropped connection once with the same key and body, and returns the answer's request id", async () => {
    storeTokens("access-1", "refresh-1");
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValueOnce(ok({ variations: ["Hi."], meta: {} }));

    const result = await apiClient.adjustTone({ text: "hi", tone: "formal" });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(keyOf(0)).toMatch(/^[0-9a-f-]{36}$/);
    expect(keyOf(1)).toBe(keyOf(0));
    expect(fetchMock.mock.calls[1][1].body).toBe(fetchMock.mock.calls[0][1].body);
    expect(idOf(1)).not.toBe(idOf(0));
    expect(result.requestId).toBe(idOf(1));
  });

  it("repeats a Heroku 503 and an AI_TIMEOUT once, then says the AI was slow", async () => {
    storeTokens("access-1", "refresh-1");
    fetchMock
      .mockResolvedValueOnce(new Response("<html>Application error</html>", { status: 503 }))
      .mockResolvedValueOnce(json(504, { success: false, error: { code: "AI_TIMEOUT", message: "slow" } }));

    const err = await apiClient.humanize({ text: "some text", voice: "natural" } as never).catch((e) => e);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.code).toBe("AI_TIMEOUT");
  });

  it("does not repeat a quota error", async () => {
    storeTokens("access-1", "refresh-1");
    fetchMock.mockResolvedValueOnce(json(429, { success: false, error: { code: "WORD_LIMIT_REACHED", message: "limit" } }));

    const err = await apiClient.translate({ text: "no repeat", targetLang: "bo" }).catch((e) => e);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(err.code).toBe("WORD_LIMIT_REACHED");
    expect(err.message).toBe("limit");
  });

  it("a new action (the user's Try again) sends a new key", async () => {
    storeTokens("access-1", "refresh-1");
    fetchMock.mockImplementation(async () => ok({ variations: ["Hi."], meta: {} }));

    await apiClient.adjustTone({ text: "hi", tone: "formal" });
    await apiClient.adjustTone({ text: "hi", tone: "formal" });

    expect(keyOf(1)).not.toBe(keyOf(0));
  });

  it("grammar checks send the key too, and non-AI calls do not", async () => {
    storeTokens("access-1", "refresh-1");
    fetchMock.mockResolvedValueOnce(ok({ corrections: [], language: "en" })).mockResolvedValueOnce(ok({ uid: "u" }));

    await apiClient.checkGrammar({ text: "a fresh grammar text", language: "auto" });
    await apiClient.getMe();

    expect(keyOf(0)).toBeTruthy();
    expect(keyOf(1)).toBeUndefined();
  });

  it("ends a short request after 20 s, repeats it, then reports no answer", async () => {
    vi.useFakeTimers();
    storeTokens("access-1", "refresh-1");
    fetchMock.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_, reject) => init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")))),
    );

    const done = apiClient.adjustTone({ text: "short", tone: "formal" }).catch((e) => e);
    await vi.advanceTimersByTimeAsync(20_000 + 1_000 + 20_000);
    const err = await done;

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.code).toBe("CLIENT_TIMEOUT");
    expect(err.status).toBe(0);
  });

  it("Write repeats when the stream never starts, with the same key", async () => {
    storeTokens("access-1", "refresh-1");
    const stream = 'event: chunk\ndata: {"text":"Hello"}\n\nevent: done\ndata: {"fullText":"Hello"}\n\n';
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValueOnce(new Response(stream, { status: 200 }));

    const result = await apiClient.generateContent({ prompt: "write hello" });

    expect(result.text).toBe("Hello");
    expect(keyOf(1)).toBe(keyOf(0));
  });
});
