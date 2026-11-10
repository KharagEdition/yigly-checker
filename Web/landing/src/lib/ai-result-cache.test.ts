import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("firebase/auth", () => ({ signOut: vi.fn(), signInWithPopup: vi.fn(), getIdToken: vi.fn(), getRedirectResult: vi.fn() }));
vi.mock("./firebase", () => ({ auth: {}, getGoogleProvider: vi.fn() }));
vi.mock("./config", () => ({ API_BASE_URL: "http://api.test" }));

import { apiClient } from "./api-client";
import { clearCachedResults, readCachedResult, rememberResult, BROWSER_CACHE_DAYS } from "./ai-result-cache";

const fetchMock = vi.fn();
const grammar = (cached: boolean, version = "v1") =>
  new Response(
    JSON.stringify({ success: true, data: { original: "x", corrected: "y", corrections: [], meta: { model: "m", cached, cacheVersion: version } } }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
const ask = { text: "x", language: "auto" as const };

beforeEach(() => {
  localStorage.clear();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("browser copy of confirmed AI results", () => {
  it("keeps 3 days", () => expect(BROWSER_CACHE_DAYS).toBe(3));

  it("keeps nothing until the server says the answer is confirmed", async () => {
    fetchMock.mockResolvedValueOnce(grammar(false)).mockResolvedValueOnce(grammar(false));
    await apiClient.checkGrammar(ask);
    const second = await apiClient.checkGrammar(ask);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(second.fromDevice).toBeUndefined();
  });

  it("answers a repeat of a confirmed result from the browser, without a request", async () => {
    fetchMock.mockResolvedValueOnce(grammar(true));
    await apiClient.checkGrammar(ask);
    const again = await apiClient.checkGrammar(ask);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(again.fromDevice).toBe(true);
    expect(again.corrected).toBe("y");
  });

  it("stops using a result once the server has a new prompt / model / rules version", async () => {
    fetchMock.mockResolvedValueOnce(grammar(true, "v1"));
    await apiClient.checkGrammar(ask);
    // another text brings the new version
    fetchMock.mockResolvedValueOnce(grammar(false, "v2"));
    await apiClient.checkGrammar({ text: "other", language: "auto" });
    fetchMock.mockResolvedValueOnce(grammar(false, "v2"));
    const again = await apiClient.checkGrammar(ask);
    expect(again.fromDevice).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("expires after 3 days", async () => {
    const now = Date.now();
    await rememberResult("/e", { a: 1 }, { meta: { cached: true, cacheVersion: "v" } }, now);
    expect(await readCachedResult("/e", { a: 1 }, now + 2 * 86_400_000)).not.toBeNull();
    expect(await readCachedResult("/e", { a: 1 }, now + 3 * 86_400_000 + 1)).toBeNull();
  });

  it("is cleared on sign-out", async () => {
    await rememberResult("/e", { a: 1 }, { meta: { cached: true, cacheVersion: "v" } });
    clearCachedResults();
    expect(await readCachedResult("/e", { a: 1 })).toBeNull();
    expect(Object.keys(localStorage).filter((k) => k.startsWith("yg-ai"))).toEqual([]);
  });

  it("keeps the text out of the storage key", async () => {
    await rememberResult("/e", { text: "my private words" }, { meta: { cached: true, cacheVersion: "v" } });
    expect(Object.keys(localStorage).join(" ")).not.toContain("private");
  });
});
