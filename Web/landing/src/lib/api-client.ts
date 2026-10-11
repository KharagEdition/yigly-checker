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
// Token Estimation Utilities
// --------------------------------------------

const CHARS_PER_TOKEN_MAP = {
  cjk: 2, // Chinese, Japanese, Korean
  latin: 4, // English, Spanish, French, German, etc.
  default: 3, // Mixed or unknown languages
} as const;

const OUTPUT_MULTIPLIERS = {
  grammar: 0.5,
  tone: 1.5,
  translation: 1.0,
  content: 0.8,
} as const;

const MIN_TOKENS_BY_TASK = {
  grammar: { input: 5, output: 3 },
  tone: { input: 5, output: 8 },
  translation: { input: 5, output: 6 },
  content: { input: 5, output: 20 },
} as const;

export function getCharsPerToken(language: string): number {
  const lowerLang = language.toLowerCase();

  // CJK languages
  if (["chinese", "japanese", "korean", "zh", "ja", "ko", "tibetan", "bo"]
    .some(l => lowerLang.includes(l))) {
    return CHARS_PER_TOKEN_MAP.cjk;
  }

  // Latin languages
  if (["english", "spanish", "french", "german", "italian", "portuguese", "dutch",
      "en", "es", "fr", "de", "it", "pt", "nl"]
    .some(l => lowerLang.includes(l) || lowerLang.startsWith(l))) {
    return CHARS_PER_TOKEN_MAP.latin;
  }

  return CHARS_PER_TOKEN_MAP.default;
}

export function estimateTokens(
  text: string,
  task: keyof typeof OUTPUT_MULTIPLIERS = "grammar",
  language = "english",
  maxLength?: number
): { input: number; output: number; total: number } {
  const charsPerToken = getCharsPerToken(language);

  // Use minimum tokens for very short texts
  if (text.length < 20) {
    const min = MIN_TOKENS_BY_TASK[task];
    return {
      input: min.input,
      output: min.output,
      total: min.input + min.output,
    };
  }

  const estimatedInput = Math.ceil(text.length / charsPerToken);
  const multiplier = OUTPUT_MULTIPLIERS[task];

  let estimatedOutput: number;
  if (task === "content" && maxLength) {
    estimatedOutput = Math.ceil(maxLength / charsPerToken);
  } else if (task === "content") {
    estimatedOutput = 1000;
  } else {
    estimatedOutput = Math.ceil(estimatedInput * multiplier);
  }

  // Add small buffer for accuracy
  const BUFFER = 1.05;
  return {
    input: Math.ceil(estimatedInput * BUFFER),
    output: Math.ceil(estimatedOutput * BUFFER),
    total: Math.ceil((estimatedInput + estimatedOutput) * BUFFER),
  };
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
      const error = await response.json()
        .catch(() => ({ message: "Request failed" }));
      throw new Error(error.error?.message || error.message || "Request failed");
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
