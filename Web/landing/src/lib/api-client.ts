// API Client - Centralized API Communication
// Handles authentication, token refresh, and API requests

import { API_BASE_URL } from "./config";
import { getAccessToken, clearTokens } from "./auth";

// Storage keys
const STORAGE_KEYS = {
  ACCESS_TOKEN: "yigly_access_token",
  REFRESH_TOKEN: "yigly_refresh_token",
} as const;

// --------------------------------------------
// Token Refresh
// --------------------------------------------

let isRefreshing = false;
let refreshPromise: Promise<string | null> | null = null;

function redirectToLogin(): void {
  if (typeof window !== "undefined") {
    clearTokens();
    window.location.href = "/?auth=expired";
  }
}

async function refreshAccessToken(): Promise<string | null> {
  // Return existing promise if refresh is already in progress
  if (isRefreshing && refreshPromise) {
    return refreshPromise;
  }

  isRefreshing = true;
  refreshPromise = (async () => {
    try {
      const refreshToken = localStorage.getItem(STORAGE_KEYS.REFRESH_TOKEN);

      if (!refreshToken) {
        console.warn("[ApiClient] No refresh token available");
        redirectToLogin();
        return null;
      }

      const response = await fetch(`${API_BASE_URL}/v1/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken }),
      });

      if (!response.ok) {
        console.warn("[ApiClient] Token refresh failed");
        redirectToLogin();
        return null;
      }

      const json = await response.json();
      const data = json.data || json;
      const accessToken = data.accessToken;

      localStorage.setItem(STORAGE_KEYS.ACCESS_TOKEN, accessToken);
      return accessToken;
    } catch (error) {
      console.error("[ApiClient] Token refresh error:", error);
      redirectToLogin();
      return null;
    } finally {
      isRefreshing = false;
      refreshPromise = null;
    }
  })();

  return refreshPromise;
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

// --------------------------------------------
// API Client Class
// --------------------------------------------

class ApiClient {
  constructor(private baseUrl: string) {}

  private async request<T>(endpoint: string, options?: RequestInit): Promise<T> {
    const token = getAccessToken();
    const headers: HeadersInit = { "Content-Type": "application/json" };

    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }

    let response = await fetch(`${this.baseUrl}${endpoint}`, { ...options, headers });

    // Handle 401 - attempt token refresh
    if (response.status === 401) {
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
  async checkGrammar(data: GrammarCheckRequest): Promise<GrammarCheckResponse> {
    return this.request("/v1/grammar/check-v2", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  // Tone
  async adjustTone(data: ToneAdjustRequest): Promise<ToneAdjustResponse> {
    return this.request("/v1/tone/adjust", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  // Humanize (Premium)
  async humanize(data: HumanizeRequest): Promise<HumanizeResponse> {
    return this.request("/v1/humanize", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  // Translation
  async translate(data: TranslateRequest): Promise<TranslateResponse> {
    return this.request("/v1/translation/translate", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  // Content Generation
  async generateContent(data: ContentGenerateRequest): Promise<ContentGenerateResponse> {
    return this.request("/v1/content/generate", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  // Quota
  async getQuota(): Promise<QuotaResponse> {
    return this.request("/v1/user/quota");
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
};
