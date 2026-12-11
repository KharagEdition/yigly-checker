// ============================================
// Authentication Utilities
// Fixed version with verification
// ============================================

import { API_BASE_URL } from "./config";
import {
  User,
  signInWithPopup,
  signOut as firebaseSignOut,
  getIdToken,
  getRedirectResult,
} from "firebase/auth";
import { auth, getGoogleProvider } from "./firebase";
import type {
  LoginRequest,
  LoginResponse,
  RefreshTokenRequest,
} from "./api-types";


// Storage keys
const ACCESS_TOKEN_KEY = "yigly_access_token";
const REFRESH_TOKEN_KEY = "yigly_refresh_token";
const USER_KEY = "yigly_user";

// --------------------------------------------
// Token Management
// --------------------------------------------
//
// The backend tokens live in sessionStorage: one browser tab, gone when it closes. They used to sit
// in localStorage for 30 days. A new tab or visit gets a fresh pair from the Firebase session
// (AuthContext exchanges the Firebase ID token when no backend token is stored), so nothing is lost
// but a login call. Script running on the page can still read them; only an httpOnly cookie would
// stop that, which needs a backend change.

const tokenStore = (): Storage => window.sessionStorage;

/** Removes tokens that older builds kept in localStorage. */
const dropLegacyTokens = (): void => {
  try {
    localStorage.removeItem(ACCESS_TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
  } catch {
    // Storage blocked: nothing to remove.
  }
};

/**
 * Store tokens for this tab with verification
 * Returns true if storage was successful
 */
export const storeTokens = (
  accessToken: string,
  refreshToken: string
): boolean => {
  if (typeof window === "undefined") return false;

  try {
    tokenStore().setItem(ACCESS_TOKEN_KEY, accessToken);
    tokenStore().setItem(REFRESH_TOKEN_KEY, refreshToken);
    dropLegacyTokens();

    // Verify storage succeeded. Never log the tokens or any part of them.
    if (tokenStore().getItem(ACCESS_TOKEN_KEY) !== accessToken) {
      console.error("[Auth] Token storage verification failed");
      return false;
    }
    return true;
  } catch (error) {
    console.error("[Auth] Error storing tokens:", error);
    return false;
  }
};

/** Replace the access token after a refresh; the refresh token stays the same. */
export const storeAccessToken = (accessToken: string): void => {
  if (typeof window === "undefined") return;
  try {
    tokenStore().setItem(ACCESS_TOKEN_KEY, accessToken);
  } catch (error) {
    console.error("[Auth] Error storing access token:", error);
  }
};

const readToken = (key: string): string | null => {
  if (typeof window === "undefined") return null;
  try {
    return tokenStore().getItem(key);
  } catch {
    return null;
  }
};

/**
 * Get access token
 */
export const getAccessToken = (): string | null => readToken(ACCESS_TOKEN_KEY);

/**
 * Get refresh token
 */
export const getRefreshToken = (): string | null => readToken(REFRESH_TOKEN_KEY);

/**
 * Verify that valid tokens exist
 */
export const hasValidTokens = (): boolean => {
  const token = getAccessToken();
  return token !== null && token.length > 0;
};

/**
 * Clear all tokens and the stored user
 */
export const clearTokens = (): void => {
  if (typeof window === "undefined") return;
  try {
    tokenStore().removeItem(ACCESS_TOKEN_KEY);
    tokenStore().removeItem(REFRESH_TOKEN_KEY);
  } catch {
    // Storage blocked: nothing stored.
  }
  dropLegacyTokens();
  try {
    localStorage.removeItem(USER_KEY);
  } catch {
    // Storage blocked: no stored user.
  }
};

/**
 * Store user data in localStorage with verification
 */
export const storeUser = (user: {
  uid: string;
  email: string;
  name: string;
  picture: string;
  tier?: "free" | "paid";
}): boolean => {
  if (typeof window === "undefined") return false;

  try {
    const userData = JSON.stringify(user);
    localStorage.setItem(USER_KEY, userData);

    // Verify storage succeeded
    const stored = localStorage.getItem(USER_KEY);
    if (stored !== userData) {
      console.error("[Auth] User data storage verification failed");
      return false;
    }

    return true;
  } catch (error) {
    console.error("[Auth] Error storing user data:", error);
    return false;
  }
};

/**
 * Get user data from localStorage
 */
export const getStoredUser = (): {
  uid: string;
  email: string;
  name: string;
  picture: string;
  tier?: "free" | "paid";
} | null => {
  if (typeof window === "undefined") return null;
  try {
    const userData = localStorage.getItem(USER_KEY);
    if (!userData) return null;
    return JSON.parse(userData);
  } catch (error) {
    console.error("[Auth] Error parsing stored user data:", error);
    return null;
  }
};

// --------------------------------------------
// Authentication Functions
// --------------------------------------------

// Guard to prevent multiple simultaneous sign-in attempts
let signInInProgress = false;

/**
 * Sign in with Google
 * - Uses a popup everywhere; redirect sign-in breaks on browsers that partition third-party storage
 */
export const signInWithGoogle = async (): Promise<{ success: boolean; user?: User }> => {
  console.log("[Auth] Starting Google sign-in");

  // Prevent multiple simultaneous sign-in attempts
  if (signInInProgress) {
    console.log("[Auth] Sign-in already in progress, ignoring duplicate request");
    return { success: false };
  }

  signInInProgress = true;

  try {
    const provider = getGoogleProvider();

    // Always use a popup, in production too. The redirect flow sends the user through the
    // auth domain (yigly-checker.firebaseapp.com), which is a different site from the
    // website (yigly.app, and the old yiglychecker.kharagedition.com). Browsers that partition
    // third-party storage (current Chrome, Safari, Firefox) lose the sign-in result on the way
    // back, so users return signed out. Firebase lists switching to signInWithPopup as a fix:
    // https://firebase.google.com/docs/auth/web/redirect-best-practices
    // The popup works on any host listed in Firebase Auth > Settings > Authorized domains, with
    // authDomain unchanged: yigly.app (and www.yigly.app) must be on that list, or sign-in on
    // yigly.app fails with auth/unauthorized-domain. Keep the old host listed for its sign-in pages.
    console.log("[Auth] Using popup-based auth");
    const result = await signInWithPopup(auth, provider);

    if (result.user) {
      console.log("[Auth] Popup auth successful");
      return { success: true, user: result.user };
    }

    return { success: false };
  } catch (error: unknown) {
    console.error("[Auth] Error initiating Google sign-in:", error);
    // Rethrow Firebase's error as is: its `code` (auth/popup-blocked, auth/popup-closed-by-user…) picks
    // the message the user sees (email-auth.ts authErrorKey). Wrapping it lost the code.
    throw error;
  } finally {
    // Reset the guard after a short delay to prevent rapid retries
    setTimeout(() => {
      signInInProgress = false;
    }, 1000);
  }
};

/**
 * Handle redirect result when returning from Google sign-in
 * Call this on app mount to complete redirect-based auth
 * This processes the OAuth redirect and exchanges tokens with backend
 *
 * Note: This function is now simplified - it only handles the redirect result
 * The AuthContext handles the actual token exchange to avoid race conditions
 */
export const handleRedirectResult = async (): Promise<{
  success: boolean;
  user?: {
    uid: string;
    email: string;
    name: string;
    picture: string;
    tier: "free" | "paid";
  };
  error?: string;
}> => {
  console.log("[Auth] Checking for redirect result...");
  try {
    const result = await getRedirectResult(auth);

    if (!result || !result.user) {
      console.log("[Auth] No pending redirect result");
      return { success: false };
    }

    console.log("[Auth] Got redirect result");
    const user = result.user;

    // Get Firebase ID token
    console.log("[Auth] Getting Firebase ID token...");
    const idToken = await getIdToken(user, true);
    console.log("[Auth] Got ID token, exchanging for backend tokens...");

    let loginResponse: LoginResponse | null = null;

    try {
      // Exchange Firebase token for backend JWT
      loginResponse = await exchangeTokenForAuth(idToken);
      console.log("[Auth] Backend auth successful");

      // Store tokens and user data from backend response
      if (loginResponse?.accessToken && loginResponse?.refreshToken) {
        const stored = storeTokens(loginResponse.accessToken, loginResponse.refreshToken);
        if (!stored) {
          console.error("[Auth] Failed to store tokens");
        } else {
          console.log("[Auth] Tokens stored");
        }
      }

      // Store user data
      const userData = {
        uid: loginResponse?.user?.uid || user.uid,
        email: loginResponse?.user?.email || user.email || "",
        name: loginResponse?.user?.name || user.displayName || "",
        picture: loginResponse?.user?.picture || user.photoURL || "",
        tier: "free" as const,
      };
      storeUser(userData);
      console.log("[Auth] User data stored, auth complete");

      return { success: true, user: userData };
    } catch (apiError: unknown) {
      console.warn("[Auth] Backend authentication failed, using Firebase auth only:", apiError);

      // Store user data from Firebase as fallback
      const firebaseUserData = {
        uid: user.uid,
        email: user.email || "",
        name: user.displayName || "",
        picture: user.photoURL || "",
        tier: "free" as const,
      };
      storeUser(firebaseUserData);
      console.log("[Auth] Firebase fallback, user stored");

      return { success: true, user: firebaseUserData };
    }
  } catch (error: unknown) {
    // Check if this is a "no pending redirect" error (which is normal)
    if (error instanceof Error && "code" in error && (error as { code: string }).code === "auth/no-pending-redirect") {
      console.log("[Auth] No pending redirect (normal state)");
      return { success: false };
    }

    console.error("[Auth] Error handling redirect result:", error);
    return { success: false, error: error instanceof Error ? error.message : "Unknown error" };
  }
};

/**
 * Exchange Firebase ID token for backend authentication tokens
 */
export const exchangeTokenForAuth = async (
  firebaseToken: string
): Promise<LoginResponse> => {
  console.log("[Auth] Exchanging Firebase token for backend JWT...");

  const response = await fetch(`${API_BASE_URL}/v1/auth/login`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ firebaseToken } satisfies LoginRequest),
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({
      message: "Authentication failed",
    }));
    console.error("[Auth] Backend auth error:", error);
    throw new Error(error.message || "Authentication failed");
  }

  const responseJson = await response.json();
  // Extract data from wrapped response format: {success: true, data: {...}}
  const data = responseJson.data || responseJson;
  console.log("[Auth] Backend auth successful");
  return data;
};

/** How long sign-out waits for the backend before it signs out locally anyway. */
const LOGOUT_TIMEOUT_MS = 5000;

const postLogout = async (accessToken: string): Promise<Response> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LOGOUT_TIMEOUT_MS);
  try {
    return await fetch(`${API_BASE_URL}/v1/auth/logout`, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
};

/**
 * Ask the backend to revoke the session (POST /v1/auth/logout). An expired access token is
 * refreshed once and the call retried. Returns whether the backend confirmed; never throws.
 */
export const revokeSession = async (): Promise<boolean> => {
  const accessToken = getAccessToken();
  if (!accessToken) return false;

  try {
    let response = await postLogout(accessToken);
    if (response.status === 401 && getRefreshToken()) {
      const { accessToken: fresh } = await refreshAccessToken();
      response = await postLogout(fresh);
    }
    if (!response.ok) console.warn("[Auth] Logout request failed:", response.status);
    return response.ok;
  } catch (error) {
    console.warn("[Auth] Logout request failed:", error instanceof Error ? error.name : "unknown");
    return false;
  }
};

/**
 * Sign out: revoke the session on the backend, sign out of Firebase, and clear all stored data.
 * Local data is cleared even when the backend or Firebase call fails.
 */
export const signOut = async (): Promise<void> => {
  try {
    await revokeSession();
    await firebaseSignOut(auth);
  } catch (error) {
    console.error("[Auth] Error signing out from Firebase:", error);
  } finally {
    // Always clear local storage
    clearTokens();
  }
};

/**
 * Refresh access token using refresh token
 * Note: Backend only returns accessToken, not refreshToken (refresh token stays the same)
 */
export const refreshAccessToken = async (): Promise<{ accessToken: string }> => {
  const refreshTokenValue = getRefreshToken();

  if (!refreshTokenValue) {
    throw new Error("No refresh token available");
  }

  const response = await fetch(`${API_BASE_URL}/v1/auth/refresh`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ refreshToken: refreshTokenValue } satisfies RefreshTokenRequest),
  });

  if (!response.ok) {
    // Only a refusal ends the session; a 5xx keeps the tokens for the next try.
    if (response.status === 401 || response.status === 403) clearTokens();
    throw new Error("Token refresh failed.");
  }

  const responseJson = await response.json();
  // Extract data from wrapped response format: {success: true, data: {...}}
  const data = responseJson.data || responseJson;

  // Backend only returns accessToken on refresh, keep existing refreshToken
  storeAccessToken(data.accessToken);

  return { accessToken: data.accessToken };
};
