import type { AnalyticsResponse } from "../../../shared/analytics-contract";

/** Gives the current Firebase ID token; `force` asks Firebase for a fresh one. `null` = signed out. */
export interface TokenSource {
  getToken(force: boolean): Promise<string | null>;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId: string | null;
  constructor(status: number, code: string, message: string, requestId: string | null = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

export type Query = Record<string, string | number | undefined | null>;

/** Fills `:name` path params (URL-encoded) and appends the non-empty query params, sorted. */
export function buildUrl(base: string, template: string, params: Record<string, string> = {}, query: Query = {}): string {
  const path = template.replace(/:([a-zA-Z]+)/g, (_, name: string) => {
    const v = params[name];
    if (v === undefined || v === "") throw new Error(`Missing path param :${name}`);
    // encodeURIComponent leaves "." and ".." alone and URL parsing would collapse them into another path.
    if (v === "." || v === "..") throw new Error(`Bad path param :${name}`);
    return encodeURIComponent(v);
  });
  const qs = new URLSearchParams();
  for (const key of Object.keys(query).sort()) {
    const v = query[key];
    if (v !== undefined && v !== null && v !== "") qs.set(key, String(v));
  }
  const s = qs.toString();
  return `${base}${path}${s ? `?${s}` : ""}`;
}

interface ClientOptions {
  baseUrl: string;
  tokens: TokenSource;
  /** Called when the backend still says 401 after a fresh token: the session is over. */
  onUnauthorized?: () => void;
  fetchImpl?: typeof fetch;
}

export interface ApiClient {
  get<T>(template: string, params?: Record<string, string>, query?: Query): Promise<AnalyticsResponse<T>>;
  post<T>(template: string, params: Record<string, string>, body: unknown): Promise<AnalyticsResponse<T>>;
}

async function parse<T>(res: Response): Promise<AnalyticsResponse<T>> {
  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new ApiError(res.status, "BAD_RESPONSE", `The server sent something that is not JSON (HTTP ${res.status}).`);
  }
  const body = json as { success?: boolean; data?: unknown; error?: { code?: string; message?: string; request_id?: string } };
  if (res.ok && body && body.success === true && body.data && typeof body.data === "object" && "meta" in body.data && "data" in body.data) {
    return body.data as AnalyticsResponse<T>;
  }
  const err = body?.error;
  throw new ApiError(
    res.status,
    err?.code ?? (res.ok ? "BAD_RESPONSE" : `HTTP_${res.status}`),
    err?.message ?? `Request failed (HTTP ${res.status}).`,
    err?.request_id ?? null,
  );
}

export function createApiClient({ baseUrl, tokens, onUnauthorized, fetchImpl = (...a) => fetch(...a) }: ClientOptions): ApiClient {
  async function send<T>(url: string, init: RequestInit): Promise<AnalyticsResponse<T>> {
    const attempt = async (force: boolean) => {
      const token = await tokens.getToken(force);
      if (!token) throw new ApiError(401, "SIGNED_OUT", "You are signed out.");
      return fetchImpl(url, {
        ...init,
        // The ID token goes in the header only; no cookies, no caching of staff data.
        credentials: "omit",
        cache: "no-store",
        referrerPolicy: "no-referrer",
        headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${token}`, Accept: "application/json" },
      });
    };
    let res = await attempt(false);
    if (res.status === 401) {
      // The cached token may have just expired: get a fresh one and try once more.
      res = await attempt(true);
      if (res.status === 401) {
        onUnauthorized?.();
      }
    }
    return parse<T>(res);
  }
  return {
    get: (template, params, query) => send(buildUrl(baseUrl, template, params, query), { method: "GET" }),
    post: (template, params, body) =>
      send(buildUrl(baseUrl, template, params), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
  };
}
