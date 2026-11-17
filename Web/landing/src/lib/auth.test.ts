import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const firebaseSignOut = vi.fn();
vi.mock("firebase/auth", () => ({
  signOut: (...a: unknown[]) => firebaseSignOut(...a),
  signInWithPopup: vi.fn(),
  getIdToken: vi.fn(),
  getRedirectResult: vi.fn(),
}));
vi.mock("./firebase", () => ({ auth: {}, getGoogleProvider: vi.fn() }));
vi.mock("./config", () => ({ API_BASE_URL: "http://api.test" }));

import {
  clearTokens,
  getAccessToken,
  getRefreshToken,
  signOut,
  storeTokens,
  storeUser,
} from "./auth";

const fetchMock = vi.fn();
const json = (status: number, body: unknown = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const calls = () => fetchMock.mock.calls.map(([url, init]) => ({ url: String(url), auth: (init?.headers as Record<string, string>)?.Authorization }));

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  fetchMock.mockReset();
  firebaseSignOut.mockReset().mockResolvedValue(undefined);
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("signOut revokes the session on the backend", () => {
  it("calls POST /v1/auth/logout with the access token, then clears everything", async () => {
    storeTokens("access-1", "refresh-1");
    storeUser({ uid: "u", email: "e@x.org", name: "N", picture: "" });
    fetchMock.mockResolvedValueOnce(json(200, { success: true }));

    await signOut();

    expect(calls()).toEqual([{ url: "http://api.test/v1/auth/logout", auth: "Bearer access-1" }]);
    expect(fetchMock.mock.calls[0][1].method).toBe("POST");
    expect(firebaseSignOut).toHaveBeenCalled();
    expect(getAccessToken()).toBeNull();
    expect(getRefreshToken()).toBeNull();
    expect(localStorage.getItem("yigly_user")).toBeNull();
  });

  it("on 401 refreshes once and retries with the new access token", async () => {
    storeTokens("expired", "refresh-1");
    fetchMock
      .mockResolvedValueOnce(json(401))
      .mockResolvedValueOnce(json(200, { success: true, data: { accessToken: "fresh" } }))
      .mockResolvedValueOnce(json(200, { success: true }));

    await signOut();

    expect(calls()).toEqual([
      { url: "http://api.test/v1/auth/logout", auth: "Bearer expired" },
      { url: "http://api.test/v1/auth/refresh", auth: undefined },
      { url: "http://api.test/v1/auth/logout", auth: "Bearer fresh" },
    ]);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ refreshToken: "refresh-1" });
    expect(getAccessToken()).toBeNull();
  });

  it("does not loop: a second 401 after refreshing still signs out locally", async () => {
    storeTokens("expired", "refresh-1");
    fetchMock
      .mockResolvedValueOnce(json(401))
      .mockResolvedValueOnce(json(200, { data: { accessToken: "fresh" } }))
      .mockResolvedValueOnce(json(401));

    await signOut();

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(getAccessToken()).toBeNull();
    expect(firebaseSignOut).toHaveBeenCalled();
  });

  it("clears tokens even when the network fails or the refresh is refused", async () => {
    storeTokens("a", "r");
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await signOut();
    expect(getAccessToken()).toBeNull();

    storeTokens("expired", "r");
    fetchMock.mockReset().mockResolvedValueOnce(json(401)).mockResolvedValueOnce(json(401));
    await signOut();
    expect(getAccessToken()).toBeNull();
    expect(getRefreshToken()).toBeNull();
  });

  it("clears tokens even when Firebase sign-out throws", async () => {
    storeTokens("a", "r");
    fetchMock.mockResolvedValueOnce(json(200));
    firebaseSignOut.mockRejectedValueOnce(new Error("offline"));
    await signOut();
    expect(getAccessToken()).toBeNull();
  });

  it("with no stored session, makes no backend call", async () => {
    await signOut();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(firebaseSignOut).toHaveBeenCalled();
  });
});

describe("WEB-3: token storage", () => {
  it("keeps tokens out of localStorage (tab-scoped sessionStorage only)", () => {
    expect(storeTokens("access-1", "refresh-1")).toBe(true);
    expect(localStorage.getItem("yigly_access_token")).toBeNull();
    expect(localStorage.getItem("yigly_refresh_token")).toBeNull();
    expect(getAccessToken()).toBe("access-1");
    expect(getRefreshToken()).toBe("refresh-1");
  });

  it("removes tokens left in localStorage by older builds", () => {
    localStorage.setItem("yigly_access_token", "old-a");
    localStorage.setItem("yigly_refresh_token", "old-r");
    storeTokens("a", "r");
    expect(localStorage.getItem("yigly_access_token")).toBeNull();
    expect(localStorage.getItem("yigly_refresh_token")).toBeNull();

    localStorage.setItem("yigly_refresh_token", "old-r");
    clearTokens();
    expect(localStorage.getItem("yigly_refresh_token")).toBeNull();
  });

  it("never logs any part of a token", () => {
    const spies = (["log", "warn", "error", "info", "debug"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    // JWT-shaped, built at runtime so no token-like literal sits in the source.
    const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, "");
    const token = [b64({ alg: "HS256" }), b64({ uid: "u1" }), "fake-signature"].join(".");
    storeTokens(token, "refresh-secret");
    const logged = spies.flatMap((s) => s.mock.calls.flat().map(String)).join(" ");
    expect(logged).not.toContain(token.substring(0, 20));
    expect(logged).not.toContain("refresh-secret");
    spies.forEach((s) => s.mockRestore());
  });
});

describe("WEB-15: small auth fixes", () => {
  it("Google sign-in keeps Firebase's error code, so the right message is shown", async () => {
    const { signInWithPopup } = await import("firebase/auth");
    const { signInWithGoogle } = await import("./auth");
    const { authErrorKey } = await import("./email-auth");
    vi.mocked(signInWithPopup).mockRejectedValueOnce(Object.assign(new Error("blocked"), { code: "auth/popup-blocked" }));
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});

    const err = await signInWithGoogle().catch((e) => e);

    expect(err.code).toBe("auth/popup-blocked");
    expect(authErrorKey(err)).toBe("auth.err.popup");
    quiet.mockRestore();
  });

  it("a 5xx from the refresh endpoint keeps the tokens (only 401/403 signs out)", async () => {
    const { refreshAccessToken } = await import("./auth");
    storeTokens("a", "r");
    fetchMock.mockResolvedValueOnce(json(503));
    await expect(refreshAccessToken()).rejects.toThrow();
    expect(getRefreshToken()).toBe("r");

    fetchMock.mockResolvedValueOnce(json(401));
    await expect(refreshAccessToken()).rejects.toThrow();
    expect(getRefreshToken()).toBeNull();
  });

  it("clearing tokens does not throw when localStorage is blocked", () => {
    const spy = vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    expect(() => clearTokens()).not.toThrow();
    spy.mockRestore();
  });
});
