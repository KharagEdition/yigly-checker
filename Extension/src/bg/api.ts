// API client for the service worker (plan §5.3, §6.3, §6.4). Endpoints are fixed here; nothing
// outside the worker can choose a URL. On 401 it refreshes once (one shared refresh in flight) and
// retries once; a refused refresh signs the user out.

import type { TokenStore } from "./tokens";
import type { WorkerError, WorkerResult } from "./wire";

export const ENDPOINTS = {
  check: "/v1/grammar/check-v2",
  login: "/v1/auth/login",
  refresh: "/v1/auth/refresh",
  logout: "/v1/auth/logout",
  quota: "/v1/user/quota",
  me: "/v1/user/me",
  /** The account's profile: GET for the research choice and age group, PUT `{ consent: { research } }` only. */
  profile: "/v1/user/profile",
  rewrite: "/v1/tone/adjust",
  translate: "/v1/translation/translate",
  humanize: "/v1/humanize",
  feedback: "/v1/feedback",
  /** The personal dictionary: GET the list (`?since=N`), POST { add, remove, since } (docs/engineering/PERSONAL-DICTIONARY-PLAN.md §3.1). */
  dictionary: "/v1/user/dictionary",
  /** The final text the basic check read on this device, with its results (bg/rules-upload.ts). */
  rulesResults: "/v1/rules/results",
} as const;

type Endpoint = (typeof ENDPOINTS)[keyof typeof ENDPOINTS];
type Method = "GET" | "POST" | "PUT";

/** Query parameters: whole numbers only, so a caller cannot change the URL beyond them. */
export type Query = Readonly<Record<string, number>>;

/** `?a=1&b=2` from `query` (keys and values encoded; anything not a safe whole number left out). */
export function queryString(query?: Query): string {
  if (!query) return "";
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (Number.isSafeInteger(v)) params.set(k, String(v));
  const q = params.toString();
  return q ? `?${q}` : "";
}

/** The backend's longest AI deadline is 25 s; the worker's fetch limit is 30 s. */
export const REQUEST_TIMEOUT_MS = 28_000;

/** Up to this many characters an AI action counts as short and gets SHORT_TIMEOUT_MS per try. */
export const SHORT_TEXT_CHARS = 500;
/**
 * The whole-call limit of one try with a short text (timeout plan Step 1): a dead connection or a
 * sleeping server is found out, and tried once more (core/retry.ts), well before the user gives up.
 */
export const SHORT_TIMEOUT_MS = 20_000;

/** The time limit of one try of an AI action on 	ext. */
export function attemptTimeoutMs(text: string): number {
  return text.length <= SHORT_TEXT_CHARS ? SHORT_TIMEOUT_MS : REQUEST_TIMEOUT_MS;
}

/** An AI action's Idempotency-Key (the same for its one repeat) and its time limit per try. */
export interface AiCall {
  key: string;
  timeoutMs: number;
}

interface ErrorBody {
  success?: false;
  error?: { code?: string; message?: string; details?: { maxChars?: unknown; scope?: unknown; resetAt?: unknown } };
}

export type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

async function readJson(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

export function errorFromResponse(status: number, body: unknown): WorkerError {
  const err = (body as ErrorBody | null)?.error;
  const code = typeof err?.code === "string" ? err.code : undefined;
  const message = typeof err?.message === "string" ? err.message.slice(0, 500) : undefined;
  const rawMax = err?.details?.maxChars;
  const maxChars = typeof rawMax === "number" && Number.isFinite(rawMax) && rawMax > 0 ? Math.floor(rawMax) : undefined;
  if (status === 401) return { kind: "signed_out", code, message };
  if (status === 403 && code === "PREMIUM_REQUIRED") return { kind: "premium_required", code, message };
  // Premium past its fair-use limit (backend word-quota.middleware.ts fairUseError): a pause until
  // `resetAt`, not a plan limit, so no "See plans" (as the web editor's isFairUsePause).
  if (code === "WORD_LIMIT_REACHED" && err?.details?.scope === "fair-use") {
    const at = err.details.resetAt;
    const resetAt = typeof at === "string" && at.length <= 40 && !Number.isNaN(Date.parse(at)) ? at : undefined;
    return { kind: "fair_use", code, message, resetAt };
  }
  if (code === "TEXT_TOO_LONG_FOR_PLAN" || code === "WORD_LIMIT_REACHED") return { kind: "plan_limit", code, message, maxChars };
  if (status === 429) return { kind: "rate_limited", code, message };
  if (status === 413) return { kind: "plan_limit", code, message, maxChars };
  if (status >= 500) return { kind: "server", code, message, status };
  return { kind: "bad_request", code, message };
}

export class ApiClient {
  private refreshing: Promise<boolean> | null = null;

  constructor(
    private readonly base: string,
    private readonly store: TokenStore,
    private readonly fetchImpl: FetchLike = (input, init) => fetch(input, init),
    private readonly timeoutMs = REQUEST_TIMEOUT_MS,
  ) {}

  private async send(path: Endpoint, method: Method, body: unknown, token: string | null, requestId?: string, query?: Query, ai?: AiCall): Promise<Response> {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (token) headers.Authorization = `Bearer ${token}`;
    // The backend keeps an id like this as the request's id, so feedback can point at the result.
    if (requestId) headers["X-Request-ID"] = requestId;
    // The same key on the one repeat of an AI action: the server charges it once (core/retry.ts).
    if (ai) headers["Idempotency-Key"] = ai.key;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ai ? Math.min(ai.timeoutMs, this.timeoutMs) : this.timeoutMs);
    try {
      return await this.fetchImpl(`${this.base}${path}${queryString(query)}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        credentials: "omit",
        cache: "no-store",
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  /** One refresh at a time; returns true when a new access token was stored. */
  private refreshOnce(): Promise<boolean> {
    if (!this.refreshing) {
      this.refreshing = this.doRefresh().finally(() => {
        this.refreshing = null;
      });
    }
    return this.refreshing;
  }

  private async doRefresh(): Promise<boolean> {
    const refreshToken = await this.store.refresh();
    if (!refreshToken) return false;
    let res: Response;
    try {
      res = await this.send(ENDPOINTS.refresh, "POST", { refreshToken }, null);
    } catch {
      return false; // network: keep the tokens, the next call tries again
    }
    if (res.status === 400 || res.status === 401 || res.status === 403) {
      await this.store.clear();
      return false;
    }
    if (!res.ok) return false;
    const body = (await readJson(res)) as { data?: { accessToken?: unknown } } | null;
    const token = body?.data?.accessToken;
    if (typeof token !== "string" || !token) return false;
    await this.store.setAccess(token);
    return true;
  }

  /**
   * Authenticated call. `requestId` is sent as X-Request-ID (a new random one per AI request); `query` as the URL's query;
   * `ai` (AI actions only) as Idempotency-Key, with its time limit per try.
   */
  async call<T>(path: Endpoint, method: Method, body?: unknown, requestId?: string, query?: Query, ai?: AiCall): Promise<WorkerResult<T>> {
    if (!(await this.store.refresh()) && !(await this.store.access())) {
      return { ok: false, error: { kind: "signed_out" } };
    }
    let token = await this.store.access();
    if (!token && !(await this.refreshOnce())) return { ok: false, error: { kind: "signed_out" } };
    token = await this.store.access();
    try {
      let res = await this.send(path, method, body, token, requestId, query, ai);
      if (res.status === 401) {
        if (!(await this.refreshOnce())) {
          return { ok: false, error: { kind: (await this.store.refresh()) ? "network" : "signed_out" } };
        }
        res = await this.send(path, method, body, await this.store.access(), requestId, query, ai);
      }
      const json = await readJson(res);
      if (!res.ok) {
        const error = errorFromResponse(res.status, json);
        if (error.kind === "signed_out") await this.store.clear();
        return { ok: false, error };
      }
      const data = (json as { data?: unknown } | null)?.data;
      if (data === undefined || data === null) return { ok: false, error: { kind: "server" } };
      return { ok: true, data: data as T };
    } catch {
      return { ok: false, error: { kind: "network" } };
    }
  }

  /** Exchanges a Firebase ID token for Yigly tokens and stores them. */
  async login(firebaseToken: string): Promise<WorkerResult<{ uid: string; email: string; name: string }>> {
    let res: Response;
    try {
      res = await this.send(ENDPOINTS.login, "POST", { firebaseToken }, null);
    } catch {
      return { ok: false, error: { kind: "network" } };
    }
    const json = await readJson(res);
    if (!res.ok) return { ok: false, error: errorFromResponse(res.status, json) };
    const data = (json as { data?: Record<string, unknown> } | null)?.data;
    const user = data?.user as Record<string, unknown> | undefined;
    if (
      typeof data?.accessToken !== "string" ||
      typeof data.refreshToken !== "string" ||
      !user ||
      typeof user.uid !== "string"
    ) {
      return { ok: false, error: { kind: "server" } };
    }
    const stored = {
      uid: user.uid,
      email: typeof user.email === "string" ? user.email : "",
      name: typeof user.name === "string" ? user.name : "",
    };
    await this.store.signIn(data.accessToken, data.refreshToken, stored);
    return { ok: true, data: stored };
  }

  /**
   * Signs out here. The server's logout ends the refresh tokens of every device (plan §6.3), so the
   * popup says so before calling this.
   */
  async logout(): Promise<void> {
    // The access token may have expired or been dropped at browser restart; get a fresh one so the
    // server really ends the session (security review L1).
    if (!(await this.store.access()) && (await this.store.refresh())) await this.refreshOnce();
    const token = await this.store.access();
    if (token) {
      try {
        await this.send(ENDPOINTS.logout, "POST", undefined, token);
      } catch {
        // Signing out locally still happens below.
      }
    }
    await this.store.clear();
  }
}
