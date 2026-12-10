import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./config", () => ({ API_BASE_URL: "http://api.test" }));
vi.mock("./firebase", () => ({ auth: { currentUser: null }, getGoogleProvider: vi.fn() }));

import { freeTry, FreeTryError } from "./free-try";
import { failureMessageKey } from "./ai-retry";

const fetchMock = vi.fn();
const keyOf = (i: number) => fetchMock.mock.calls[i][1].headers["Idempotency-Key"];

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("free try: one key per action, one silent repeat", () => {
  it("repeats no answer once with the same key, then says Yigly could not be reached", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));

    const err = await freeTry.grammar("hello").catch((e) => e);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(keyOf(1)).toBe(keyOf(0));
    expect(err).toBeInstanceOf(FreeTryError);
    expect(failureMessageKey(err)).toBe("editor.err.network");
  });

  it("does not repeat the daily free-try limit", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ success: false, error: { code: "FREE_TRY_LIMIT", message: "limit" } }), { status: 429 }),
    );

    const err = await freeTry.tone("hello", "formal").catch((e) => e);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(err.code).toBe("FREE_TRY_LIMIT");
    expect(failureMessageKey(err)).toBeNull();
  });
});
