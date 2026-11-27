import { describe, expect, it, vi } from "vitest";
import { ApiError, buildUrl, createApiClient, type TokenSource } from "./client";
import { apiProvider } from "./provider";

const ok = (data: unknown) =>
  new Response(JSON.stringify({ success: true, data: { meta: { computedAt: "x", window: { from: "a", to: "b" }, source: "s" }, data } }), { status: 200 });
const err = (status: number, code: string, request_id = "req-1") =>
  new Response(JSON.stringify({ success: false, error: { code, message: `m-${code}`, statusCode: status, request_id } }), { status });

function tokens(values: (string | null)[]): TokenSource & { calls: boolean[] } {
  const calls: boolean[] = [];
  return {
    calls,
    async getToken(force) {
      calls.push(force);
      return values.shift() ?? null;
    },
  };
}

describe("buildUrl", () => {
  it("encodes path params and drops empty query values, sorted", () => {
    expect(buildUrl("https://api.x", "/v1/u/:uid/t/:requestId", { uid: "a/b", requestId: "r 1" }, { z: "1", a: "", b: undefined, c: 0 })).toBe(
      "https://api.x/v1/u/a%2Fb/t/r%201?c=0&z=1",
    );
  });
  it("refuses dot segments that URL parsing would collapse into another path", () => {
    expect(() => buildUrl("https://api.x", "/v1/a/users/:uid", { uid: ".." })).toThrow(/Bad path param/);
    expect(() => buildUrl("https://api.x", "/v1/a/users/:uid", { uid: "." })).toThrow(/Bad path param/);
    expect(buildUrl("https://api.x", "/u/:uid", { uid: "...x" })).toBe("https://api.x/u/...x");
  });
  it("throws on a missing path param instead of calling a wrong URL", () => {
    expect(() => buildUrl("https://api.x", "/u/:uid")).toThrow(/:uid/);
  });
});

describe("filterQuery", () => {
  it("sends only the contract's filter keys, days as text", async () => {
    const { filterQuery } = await import("./provider");
    expect(filterQuery({ platform: "ios", days: 90 })).toEqual({ platform: "ios", country: undefined, source: undefined, week: undefined, days: "90" });
  });
});

describe("createApiClient", () => {
  it("sends the ID token as a Bearer header, no cookies, and unwraps the envelope", async () => {
    const fetchImpl = vi.fn(async () => ok({ hello: 1 }));
    const c = createApiClient({ baseUrl: "https://api.x", tokens: tokens(["t1"]), fetchImpl });
    const r = await c.get<{ hello: number }>("/me");
    expect(r.data).toEqual({ hello: 1 });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.x/me");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer t1");
    expect(init.credentials).toBe("omit");
    expect(init.cache).toBe("no-store");
  });

  it("on 401 refreshes the token once and retries", async () => {
    const t = tokens(["old", "fresh"]);
    const fetchImpl = vi.fn().mockResolvedValueOnce(err(401, "INVALID_TOKEN")).mockResolvedValueOnce(ok({ v: 2 }));
    const onUnauthorized = vi.fn();
    const c = createApiClient({ baseUrl: "https://api.x", tokens: t, fetchImpl, onUnauthorized });
    expect((await c.get<{ v: number }>("/x")).data.v).toBe(2);
    expect(t.calls).toEqual([false, true]);
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it("signs out when the fresh token is refused too", async () => {
    const fetchImpl = vi.fn(async () => err(401, "INVALID_TOKEN"));
    const onUnauthorized = vi.fn();
    const c = createApiClient({ baseUrl: "https://api.x", tokens: tokens(["a", "b"]), fetchImpl, onUnauthorized });
    await expect(c.get("/x")).rejects.toMatchObject({ status: 401, code: "INVALID_TOKEN" });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(onUnauthorized).toHaveBeenCalledOnce();
  });

  it("does not retry a 403 and keeps the server's code and request id", async () => {
    const fetchImpl = vi.fn(async () => err(403, "NOT_STAFF", "req-9"));
    const c = createApiClient({ baseUrl: "https://api.x", tokens: tokens(["a"]), fetchImpl });
    const e = await c.get("/x").catch((x) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect(e).toMatchObject({ status: 403, code: "NOT_STAFF", requestId: "req-9" });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("never calls the server without a token", async () => {
    const fetchImpl = vi.fn();
    const c = createApiClient({ baseUrl: "https://api.x", tokens: tokens([]), fetchImpl });
    await expect(c.get("/x")).rejects.toMatchObject({ code: "SIGNED_OUT" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("rejects a 200 that is not the contract's envelope", async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ success: true, data: [1] }), { status: 200 }));
    const c = createApiClient({ baseUrl: "https://api.x", tokens: tokens(["a"]), fetchImpl });
    await expect(c.get("/x")).rejects.toMatchObject({ code: "BAD_RESPONSE" });
  });

  it("reports non-JSON (an HTML error page) clearly", async () => {
    const fetchImpl = vi.fn(async () => new Response("<html>502</html>", { status: 502 }));
    const c = createApiClient({ baseUrl: "https://api.x", tokens: tokens(["a"]), fetchImpl });
    await expect(c.get("/x")).rejects.toMatchObject({ status: 502, code: "BAD_RESPONSE" });
  });

  it("posts JSON with the token", async () => {
    const fetchImpl = vi.fn(async () => ok({ done: true }));
    const c = createApiClient({ baseUrl: "https://api.x", tokens: tokens(["a"]), fetchImpl });
    await c.post("/u/:uid", { uid: "1" }, { reason: "support ticket" });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.x/u/1");
    expect(init.method).toBe("POST");
    expect(init.body).toBe('{"reason":"support ticket"}');
  });
});

describe("apiProvider", () => {
  it("sends user searches in a POST body, never in the URL (router logs keep URLs)", async () => {
    const fetchImpl = vi.fn(async () => ok({ users: [] }));
    const p = apiProvider(createApiClient({ baseUrl: "https://api.x", tokens: tokens(["a"]), fetchImpl }));
    await p.users("jane@example.com");
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.x/v1/admin/analytics/users/search");
    expect(init.method).toBe("POST");
    expect(init.body).toBe('{"q":"jane@example.com"}');
  });
  it("pages the timeline with the opaque cursor", async () => {
    const fetchImpl = vi.fn(async () => ok({ items: [], nextCursor: null }));
    const p = apiProvider(createApiClient({ baseUrl: "https://api.x", tokens: tokens(["a", "b"]), fetchImpl }));
    await p.userTimeline("u1", null);
    await p.userTimeline("u1", "abc==");
    const urls = fetchImpl.mock.calls.map((c) => (c as unknown as [string])[0]);
    expect(urls).toEqual([
      "https://api.x/v1/admin/analytics/users/u1/timeline",
      "https://api.x/v1/admin/analytics/users/u1/timeline?cursor=abc%3D%3D",
    ]);
  });
});
