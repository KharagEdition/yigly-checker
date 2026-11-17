import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("firebase/auth", () => ({ signOut: vi.fn(), signInWithPopup: vi.fn(), getIdToken: vi.fn(), getRedirectResult: vi.fn() }));
vi.mock("./firebase", () => ({ auth: {}, getGoogleProvider: vi.fn() }));
vi.mock("./config", () => ({ API_BASE_URL: "http://api.test" }));

import { apiClient } from "./api-client";
import { getAccessToken, storeTokens } from "./auth";

const fetchMock = vi.fn();
const json = (status: number, body: unknown = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("WEB-3: the API client refreshes from the tab-scoped token store", () => {
  it("on 401 refreshes with the stored refresh token and keeps the new access token out of localStorage", async () => {
    storeTokens("expired", "refresh-1");
    fetchMock
      .mockResolvedValueOnce(json(401))
      .mockResolvedValueOnce(json(200, { success: true, data: { accessToken: "fresh" } }))
      .mockResolvedValueOnce(json(200, { success: true, data: { uid: "u" } }));

    await apiClient.getMe();

    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ refreshToken: "refresh-1" });
    expect(fetchMock.mock.calls[2][1].headers.Authorization).toBe("Bearer fresh");
    expect(getAccessToken()).toBe("fresh");
    expect(localStorage.getItem("yigly_access_token")).toBeNull();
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
