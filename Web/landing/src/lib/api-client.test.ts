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
