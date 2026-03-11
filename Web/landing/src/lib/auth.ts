// ============================================
// Authentication Utilities
// Fixed version with verification
// ============================================

import {
  User,
  signInWithRedirect,
  signInWithPopup,
  signOut as firebaseSignOut,
  getIdToken,
  getRedirectResult,
} from "firebase/auth";
import { auth, getGoogleProvider, isDevelopment } from "./firebase";
import type {
  LoginRequest,
  LoginResponse,
  RefreshTokenRequest,
  RefreshTokenResponse,
} from "./api-types";

// API base URL from environment variable
const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ||
  "https://yiglychecker-api-730775765637.asia-south1.run.app";

// Storage keys
const ACCESS_TOKEN_KEY = "yigly_access_token";
const REFRESH_TOKEN_KEY = "yigly_refresh_token";
const USER_KEY = "yigly_user";

// --------------------------------------------
// Token Management
// --------------------------------------------

/**
 * Store tokens in localStorage with verification
 * Returns true if storage was successful
 */
export const storeTokens = (
  accessToken: string,
  refreshToken: string
): boolean => {
  if (typeof window === "undefined") return false;

  try {
    console.log("[Auth] Storing tokens, access token length:", accessToken?.length);
    localStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
    localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);

    // Verify storage succeeded
    const storedAccess = localStorage.getItem(ACCESS_TOKEN_KEY);
    console.log("[Auth] Verification - stored token length:", storedAccess?.length);
    console.log("[Auth] Verification - tokens match:", storedAccess === accessToken);

    if (storedAccess !== accessToken) {
      console.error("[Auth] Token storage verification failed");
      console.error("[Auth] Expected length:", accessToken.length, "Got length:", storedAccess?.length);
      console.error("[Auth] Expected first 20 chars:", accessToken.substring(0, 20));
      console.error("[Auth] Got first 20 chars:", storedAccess?.substring(0, 20));
      return false;
    }

    console.log("[Auth] Tokens stored and verified successfully");
    return true;
  } catch (error) {
    console.error("[Auth] Error storing tokens:", error);
    return false;
  }
};

/**
 * Get access token from localStorage
 */
export const getAccessToken = (): string | null => {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(ACCESS_TOKEN_KEY);
};

/**
 * Get refresh token from localStorage
 */
export const getRefreshToken = (): string | null => {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(REFRESH_TOKEN_KEY);
};

/**
 * Verify that valid tokens exist in localStorage
 */
export const hasValidTokens = (): boolean => {
  if (typeof window === "undefined") return false;
  const token = localStorage.getItem(ACCESS_TOKEN_KEY);
  return token !== null && token.length > 0;
};

/**
 * Clear all tokens from localStorage
 */
export const clearTokens = (): void => {
  if (typeof window === "undefined") return;
  localStorage.removeItem(ACCESS_TOKEN_KEY);
  localStorage.removeItem(REFRESH_TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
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
  const userData = localStorage.getItem(USER_KEY);
  if (!userData) return null;

  try {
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
 * - Uses popup for local development (more reliable)
 * - Uses redirect for production (avoids COOP/COEP popup issues)
 */
export const signInWithGoogle = async (): Promise<{ success: boolean; user?: User }> => {
  console.log("[Auth] Starting Google sign-in, isDevelopment:", isDevelopment());

  // Prevent multiple simultaneous sign-in attempts
  if (signInInProgress) {
    console.log("[Auth] Sign-in already in progress, ignoring duplicate request");
    return { success: false };
  }

  signInInProgress = true;

  try {
    const provider = getGoogleProvider();

    // Use popup for local development - it's more reliable
    if (isDevelopment()) {
      console.log("[Auth] Using popup-based auth (development mode)");
      const result = await signInWithPopup(auth, provider);

      if (result.user) {
        console.log("[Auth] Popup auth successful, user:", result.user.email);
        return { success: true, user: result.user };
      }

      return { success: false };
    } else {
      // Use redirect for production
      console.log("[Auth] Using redirect-based auth (production mode)");
      await signInWithRedirect(auth, provider);
      // The redirect will cause a page reload, so we won't reach here
      return { success: true };
    }
  } catch (error: unknown) {
    console.error("[Auth] Error initiating Google sign-in:", error);

    // Provide specific error messages
    if (error instanceof Error && "code" in error) {
      const authError = error as { code: string; message: string };
      if (authError.code === "auth/popup-closed-by-user" || authError.code === "auth/cancelled-popup-request") {
        throw new Error("Sign-in was cancelled");
      } else if (authError.code === "auth/popup-blocked") {
        throw new Error("Sign-in popup was blocked. Please allow popups for this site.");
      }
    }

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

    console.log("[Auth] Got redirect result, user:", result.user.email);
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
          console.log("[Auth] Tokens stored in localStorage");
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

/**
 * Sign out and clear all stored data
 */
export const signOut = async (): Promise<void> => {
  try {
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
    // If refresh fails, clear tokens and force re-login
    clearTokens();
    throw new Error("Token refresh failed. Please sign in again.");
  }

  const responseJson = await response.json();
  // Extract data from wrapped response format: {success: true, data: {...}}
  const data = responseJson.data || responseJson;

  // Store new access token with existing refresh token
  // Backend only returns accessToken on refresh, keep existing refreshToken
  storeTokens(data.accessToken, refreshTokenValue);

  return { accessToken: data.accessToken };
};
