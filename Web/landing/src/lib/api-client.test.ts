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
