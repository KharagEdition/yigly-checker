// API Client - Centralized API Communication
// Handles authentication, token refresh, and API requests

import { API_BASE_URL } from "./config";
import { readCachedResult, rememberResult } from "./ai-result-cache";
import { getIdToken } from "firebase/auth";
import { auth } from "./firebase";
import { getAccessToken, getRefreshToken, storeAccessToken, storeTokens, clearTokens } from "./auth";
import { uuid } from "./analytics";
import { attemptLimitMs, inputLength, NETWORK_ERROR, withOneRepeat } from "./ai-retry";

// --------------------------------------------
// Token Refresh
// --------------------------------------------
//
// Only an expired or invalid access token (401 INVALID_TOKEN) is refreshed. Other 401s, such as
// account deletion's REAUTH_REQUIRED, go straight to the caller. The session ends on this device only
// when the server refuses both the refresh token and a fresh Firebase sign-in (401/403); a 5xx or a
// lost connection keeps the session, so a server hiccup never signs anyone out.

/** Fired on window when the session has ended; AuthContext signs out and says "sign in again". */
export const SESSION_EXPIRED_EVENT = "yigly:session-expired";

/** What a refresh attempt found: a new token, a refusal (401/403), or no answer (5xx, offline). */
type Renewal = { token: string } | "refused" | "unavailable";

const refused = (status: number) => status === 401 || status === 403;

let refreshPromise: Promise<string | null> | null = null;

function endSession(): void {
  if (typeof window === "undefined") return;
  clearTokens();
  window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
}

async function renewWithRefreshToken(): Promise<Renewal> {
  const refreshToken = getRefreshToken();
  if (!refreshToken) return "refused";
  try {
    const response = await fetch(`${API_BASE_URL}/v1/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken }),
    });
    if (!response.ok) return refused(response.status) ? "refused" : "unavailable";
    const json = await response.json();
    const accessToken = (json.data || json).accessToken;
    if (!accessToken) return "unavailable";
    storeAccessToken(accessToken);
    return { token: accessToken };
  } catch {
    return "unavailable";
  }
}

/** A new backend session from the Firebase session (the refresh token expired or was revoked). */
async function renewWithFirebase(): Promise<Renewal> {
  const user = auth.currentUser;
  if (!user) return "refused";
  try {
    const firebaseToken = await getIdToken(user, true);
    const response = await fetch(`${API_BASE_URL}/v1/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ firebaseToken }),
    });
    if (!response.ok) return refused(response.status) ? "refused" : "unavailable";
    const json = await response.json();
    const data = json.data || json;
    if (!data.accessToken || !data.refreshToken || !storeTokens(data.accessToken, data.refreshToken)) return "unavailable";
    return { token: data.accessToken };
  } catch (error) {
    // Firebase refuses a disabled or deleted user; anything else (offline) is not a refusal.
    const code = typeof error === "object" && error && "code" in error ? String((error as { code: unknown }).code) : "";
    return ["auth/user-disabled", "auth/user-not-found", "auth/user-token-expired", "auth/invalid-user-token"].includes(code) ? "refused" : "unavailable";
  }
}

/** A fresh access token, or null. Ends the session only when the server refuses it. */
async function refreshAccessToken(): Promise<string | null> {
  refreshPromise ??= (async () => {
    try {
      let renewal = await renewWithRefreshToken();
      if (renewal === "refused") renewal = await renewWithFirebase();
      if (renewal === "refused") {
        console.warn("[ApiClient] Session refused; signing out on this device");
        endSession();
        return null;
      }
      return renewal === "unavailable" ? null : renewal.token;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

/** The error code of a failed response, without consuming its body. */
async function errorCode(response: Response): Promise<string> {
  const body = await response.clone().json().catch(() => ({}));
  return body?.error?.code ?? "";
}

// --------------------------------------------
// Errors
// --------------------------------------------

/** A failed API call, with the backend's error code (e.g. WORD_LIMIT_REACHED) and details. */
export class ApiError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly status: number,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** English text of a request that got no answer; the editor shows its own (editor.err.network). */
const NO_ANSWER_MESSAGE = "Couldn't reach Yigly. Check your connection and try again.";

/** Headers every AI call carries (ApiClient.sendAi). */
interface AiHeaders {
  requestId: string;
  idempotencyKey: string;
}

// --------------------------------------------
// API Client Class
// --------------------------------------------

class ApiClient {
  constructor(private baseUrl: string) {}

  /** fetch with the access token, one retry after refreshing it, and ApiError on failure. */
  private async send(endpoint: string, options?: RequestInit, ai?: AiHeaders): Promise<Response> {
    const token = getAccessToken();
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    // AI calls carry our own id so feedback can point at the result (and its model), and the action's
    // Idempotency-Key so the server charges a silent repeat once (lib/ai-retry.ts).
    if (ai) {
      headers["X-Request-ID"] = ai.requestId;
      headers["Idempotency-Key"] = ai.idempotencyKey;
    }

    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }

    let response = await fetch(`${this.baseUrl}${endpoint}`, { ...options, headers });

    // An expired access token: refresh once and retry. Other 401s (REAUTH_REQUIRED) go to the caller.
    if (response.status === 401 && token && (await errorCode(response)) === "INVALID_TOKEN") {
      const newToken = await refreshAccessToken();

      if (newToken) {
        headers["Authorization"] = `Bearer ${newToken}`;
        response = await fetch(`${this.baseUrl}${endpoint}`, { ...options, headers });
      }
    }

    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      const err = body.error ?? {};
      throw new ApiError(
        err.message || body.message || "Request failed. Please try again.",
        err.code || "REQUEST_FAILED",
        response.status,
        err.details,
      );
    }
    return response;
  }

  private async request<T>(endpoint: string, options?: RequestInit): Promise<T> {
    return this.unwrap<T>(await this.send(endpoint, options));
  }

  private async unwrap<T>(response: Response): Promise<T> {
    const json = await response.json();

    // Extract from {success: true, data: {...}}
    if (json.success && json.data !== undefined) {
      const data = json.data;
      const keys = Object.keys(data);
      // Handle nested structure (e.g., {quota: {...}})
      return keys.length === 1 ? data[keys[0]] : data;
    }

    return json as T;
  }

  /**
   * Sends one AI action: a new Idempotency-Key for the action, a time limit per attempt, and one
   * silent repeat with the same key and body when the first attempt got no answer or the AI was slow
   * (lib/ai-retry.ts). Each attempt has its own X-Request-ID; `run` reads the answer within the limit.
   */
  private sendAi<T>(endpoint: string, body: unknown, run: (response: Response) => Promise<T>): Promise<{ data: T; requestId: string }> {
    const idempotencyKey = uuid();
    const json = JSON.stringify(body);
    return withOneRepeat(
      async (signal) => {
        const requestId = uuid();
        const response = await this.send(endpoint, { method: "POST", body: json, signal }, { requestId, idempotencyKey });
        return { data: await run(response), requestId };
      },
      { limitMs: attemptLimitMs(inputLength(body)), fail: (code) => new ApiError(NO_ANSWER_MESSAGE, code, 0) },
    );
  }

  /** An AI call: returns the answer's X-Request-ID with the result (and data.meta). */
  private async ai<T extends { meta?: AiMeta }>(endpoint: string, body: unknown): Promise<T & AiCall> {
    const { data, requestId } = await this.sendAi(endpoint, body, (response) => this.unwrap<T>(response));
    return { ...data, requestId };
  }

  /**
   * An AI call whose confirmed answers this browser keeps for 3 days (lib/ai-result-cache.ts): a kept result
   * is returned without a request (`fromDevice`, nothing charged); otherwise the server is asked.
   */
  private async aiKept<T extends AiCall>(endpoint: string, body: unknown): Promise<T> {
    const kept = await readCachedResult<T>(endpoint, body);
    // A fresh id: the kept copy's id belongs to the earlier request, and feedback on this result must
    // not be filed against it. fromDevice tells the server-side record does not exist.
    if (kept) return { ...kept, requestId: uuid(), fromDevice: true };
    const data = await this.ai<T>(endpoint, body);
    await rememberResult(endpoint, body, data);
    return data;
  }

  // Auth endpoints
  async login(data: LoginRequest): Promise<LoginResponse> {
    return this.request("/v1/auth/login", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async refreshToken(data: RefreshTokenRequest): Promise<RefreshTokenResponse> {
    return this.request("/v1/auth/refresh", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  // Grammar
  async checkGrammar(data: GrammarCheckRequest): Promise<GrammarCheckResponse & AiCall> {
    return this.aiKept<GrammarCheckResponse & AiCall>("/v1/grammar/check-v2", data);
  }

  /**
   * The instant check's final text and rule results (lib/rulesUpload.ts; JSON body of a
   * RulesUploadBatch). `keepalive` lets a send started on pagehide finish after the page is gone.
   */
  async uploadRulesResults(body: string, keepalive: boolean): Promise<void> {
    await this.send("/v1/rules/results", { method: "POST", body, keepalive });
  }

  /** What the on-device model was asked and answered (lib/device-ai/results-queue.ts; JSON body of a DeviceAiBatch). */
  async uploadDeviceAiResults(body: string): Promise<void> {
    await this.send("/v1/device-ai/results", { method: "POST", body });
  }

  // Tone
  async adjustTone(data: ToneAdjustRequest): Promise<ToneAdjustResponse & AiCall> {
    return this.ai<ToneAdjustResponse>("/v1/tone/adjust", data);
  }

  // Humanize (Premium)
  async humanize(data: HumanizeRequest): Promise<HumanizeResponse & AiCall> {
    return this.ai<HumanizeResponse>("/v1/humanize", data);
  }

  // Translation
  async translate(data: TranslateRequest): Promise<TranslateResponse & AiCall> {
    return this.aiKept<TranslateResponse & AiCall>("/v1/translation/translate", data);
  }

  // Content Generation
  /**
   * Content generation streams server-sent events: start, chunk {text}…, done {fullText} or
   * error {message}. `onText` gets the text so far after each chunk.
   */
  async generateContent(data: ContentGenerateRequest, onText?: (soFar: string) => void): Promise<ContentGenerateResponse & AiCall> {
    // The time limit and the repeat cover the wait for the answer to start; once text streams in, the
    // stream may run as long as it needs (as before), and a stream that breaks is not repeated.
    const { data: response, requestId } = await this.sendAi("/v1/content/generate", data, async (r) => r);
    if (!response.body) throw new ApiError("Request failed. Please try again.", "REQUEST_FAILED", response.status);

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let text = "";
    let meta: AiMeta | undefined;
    for (;;) {
      const { done, value } = await reader.read().catch((e) => {
        throw e instanceof TypeError ? new ApiError(NO_ANSWER_MESSAGE, NETWORK_ERROR, 0) : e;
      });
      if (value) buffer += decoder.decode(value, { stream: !done });
      let end: number;
      while ((end = buffer.indexOf("\n\n")) >= 0) {
        const block = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        const event = /^event: (.*)$/m.exec(block)?.[1];
        const raw = /^data: (.*)$/m.exec(block)?.[1];
        const payload = raw ? JSON.parse(raw) : {};
        if (event === "chunk" && typeof payload.text === "string") {
          text += payload.text;
          onText?.(text);
        } else if (event === "done" && typeof payload.fullText === "string") {
          text = payload.fullText;
          meta = payload.meta;
        } else if (event === "error") {
          throw new ApiError(payload.message || "Generation failed. Please try again.", "GENERATION_FAILED", 500);
        }
      }
      if (done) break;
    }
    return { text, meta, requestId };
  }

  // Quota
  async getQuota(): Promise<QuotaResponse> {
    return this.request("/v1/user/quota");
  }

  // Me and profile
  async getMe(): Promise<Me> {
    return this.request("/v1/user/me");
  }

  async getProfile(): Promise<Profile | null> {
    return this.request("/v1/user/profile");
  }

  async updateProfile(patch: ProfilePatch): Promise<Profile> {
    return this.request("/v1/user/profile", { method: "PUT", body: JSON.stringify(patch) });
  }

  /**
   * Deletes the signed-in account and everything stored about it. `firebaseToken` must come from a
   * sign-in made in the last five minutes, or the server answers 401 REAUTH_REQUIRED.
   */
  async deleteAccount(firebaseToken: string): Promise<void> {
    await this.request("/v1/user", { method: "DELETE", body: JSON.stringify({ firebaseToken }) });
  }

  // Documents (shared with the Android app)
  async listDocuments(): Promise<DocumentSummary[]> {
    return this.request("/v1/documents");
  }

  async getDocument(id: string): Promise<SavedDocument> {
    return this.request(`/v1/documents/${encodeURIComponent(id)}`);
  }

  async createDocument(data: DocumentInput & { title: string }): Promise<SavedDocument> {
    return this.request("/v1/documents", { method: "POST", body: JSON.stringify(data) });
  }

  async updateDocument(id: string, data: DocumentInput): Promise<void> {
    await this.request(`/v1/documents/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(data) });
  }

  async deleteDocument(id: string): Promise<void> {
    await this.request(`/v1/documents/${encodeURIComponent(id)}`, { method: "DELETE" });
  }

  // Personal dictionary (lib/dictionary-store.ts): the account's list, changed by add/remove operations.
  // `since` = the list version this device has: the server may then answer with only the changes.
  async getDictionary(since?: number): Promise<DictionaryList> {
    return this.request(since ? `/v1/user/dictionary?since=${encodeURIComponent(String(since))}` : "/v1/user/dictionary");
  }

  /** At most 100 adds and 100 removes per call. Words the server refuses come back in `rejected`. */
  async updateDictionary(ops: { add?: string[]; remove?: string[]; since?: number }): Promise<DictionaryList> {
    return this.request("/v1/user/dictionary", { method: "POST", body: JSON.stringify(ops) });
  }
}

// --------------------------------------------
// Exports
// --------------------------------------------

export const apiClient = new ApiClient(API_BASE_URL);

import type {
  LoginRequest,
  LoginResponse,
  RefreshTokenRequest,
  RefreshTokenResponse,
  GrammarCheckRequest,
  GrammarCheckResponse,
  ToneAdjustRequest,
  ToneAdjustResponse,
  HumanizeRequest,
  HumanizeResponse,
  TranslateRequest,
  TranslateResponse,
  ContentGenerateRequest,
  ContentGenerateResponse,
  QuotaResponse,
  DocumentSummary,
  SavedDocument,
  DocumentInput,
  Me,
  Profile,
  ProfilePatch,
  AiCall,
  AiMeta,
  DictionaryList,
} from "./api-types";

export type {
  LoginRequest,
  LoginResponse,
  RefreshTokenRequest,
  RefreshTokenResponse,
  GrammarCheckRequest,
  GrammarCheckResponse,
  ToneAdjustRequest,
  ToneAdjustResponse,
  TranslateRequest,
  TranslateResponse,
  ContentGenerateRequest,
  ContentGenerateResponse,
  QuotaResponse,
  DictionaryList,
};
