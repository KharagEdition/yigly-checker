// AuthContext - Authentication State Management
// Handles user authentication, token management, and quota tracking

"use client";

import { createContext, useContext, useState, useEffect, useRef, useMemo, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { User as FirebaseUser } from "firebase/auth";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  signInWithGoogle,
  signOut as signOutUser,
  getStoredUser,
  getAccessToken,
  storeTokens,
  storeUser,
} from "@/lib/auth";
import { apiClient } from "@/lib/api-client";
import type { User, QuotaResponse, LoginResponse } from "@/lib/api-types";

// --------------------------------------------
// Constants
// --------------------------------------------

const AUTH_TIMEOUTS = {
  INITIALIZATION: 10000, // 10 seconds
  SIGN_IN: 8000,         // 8 seconds
  POLL_INTERVAL: 100,    // 100ms
  STATE_DELAY: 300,      // 300ms
} as const;

const DEFAULT_QUOTA: QuotaResponse = {
  tier: "free",
  used: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
  limits: { dailyTokens: 500, maxRequestTokens: 10000 },
  remaining: { dailyTokens: 500 },
  resetAt: new Date(Date.now() + 86400000).toISOString(),
  isExceeded: false,
};

// --------------------------------------------
// Types
// --------------------------------------------

interface AuthContextValue {
  // State
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isSigningIn: boolean;
  accessToken: string | null;
  refreshToken: string | null;
  quota: QuotaResponse | null;

  // Computed
  hasQuotaRemaining: boolean;
  tokensRemaining: number;
  tier: "free" | "paid";

  // Actions
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  refreshQuota: () => Promise<void>;
  deductQuota: (tokensUsed: number) => void;
}

interface AuthProviderProps {
  children: ReactNode;
}

// --------------------------------------------
// Context
// --------------------------------------------

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

// --------------------------------------------
// Helper Functions
// --------------------------------------------

function updateAuthState(
  setUser: (user: User | null) => void,
  setAccessToken: (token: string | null) => void,
  setIsAuthenticated: (value: boolean) => void,
  userData: User,
  token: string,
  refs: { isAuthenticatedRef: React.MutableRefObject<boolean>; userRef: React.MutableRefObject<User | null> }
) {
  setUser(userData);
  setAccessToken(token);
  setIsAuthenticated(true);
  refs.isAuthenticatedRef.current = true;
  refs.userRef.current = userData;
}

function clearAuthState(
  setUser: (user: User | null) => void,
  setAccessToken: (token: string | null) => void,
  setRefreshToken: (token: string | null) => void,
  setIsAuthenticated: (value: boolean) => void,
  setQuota: (quota: QuotaResponse | null) => void,
  refs: { isAuthenticatedRef: React.MutableRefObject<boolean>; userRef: React.MutableRefObject<User | null> }
) {
  setUser(null);
  setAccessToken(null);
  setRefreshToken(null);
  setIsAuthenticated(false);
  setQuota(null);
  refs.isAuthenticatedRef.current = false;
  refs.userRef.current = null;
}

function fetchQuotaInBackground(
  setQuota: (quota: QuotaResponse | null) => void,
  setUser: Dispatch<SetStateAction<User | null>>
) {
  apiClient.getQuota()
    .then((quotaData) => {
      setQuota(quotaData);
      if (quotaData.tier) {
        setUser((prev) => prev ? { ...prev, tier: quotaData.tier } : null);
      }
    })
    .catch(() => {
      // Set default quota on error - non-blocking
      setQuota(DEFAULT_QUOTA);
    });
}

// --------------------------------------------
// Provider Component
// --------------------------------------------

export function AuthProvider({ children }: AuthProviderProps) {
  // State
  const [user, setUser] = useState<User | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState<string | null>(null);
  const [quota, setQuota] = useState<QuotaResponse | null>(null);

  // Refs to avoid stale closures
  const initializationCompleteRef = useRef(false);
  const isInitializingRef = useRef(false);
  const authInProgressRef = useRef<string | null>(null);
  const signInTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const isAuthenticatedRef = useRef(false);
  const userRef = useRef<User | null>(null);

  // Sync refs with state
  useEffect(() => {
    isAuthenticatedRef.current = isAuthenticated;
    userRef.current = user;
  }, [isAuthenticated, user]);

  // --------------------------------------------
  // Token Exchange
  // --------------------------------------------

  const exchangeToken = async (
    firebaseUser: FirebaseUser
  ): Promise<{ success: boolean; token?: string; userData?: User }> => {
    try {
      const { getIdToken } = await import("firebase/auth");
      const idToken = await getIdToken(firebaseUser, true);

      const loginResponse = await apiClient.login({ firebaseToken: idToken }) as LoginResponse;
      const { accessToken: newToken, refreshToken: newRefreshToken } = loginResponse;

      if (!newToken || !newRefreshToken) {
        console.error("[AuthContext] Backend did not return tokens");
        return { success: false };
      }

      // Store and verify tokens
      const stored = storeTokens(newToken, newRefreshToken);
      if (!stored || !getAccessToken()) {
        console.error("[AuthContext] Token storage failed");
        return { success: false };
      }

      // Create user data
      const userData: User = {
        uid: loginResponse.user?.uid || firebaseUser.uid,
        email: loginResponse.user?.email || firebaseUser.email || "",
        name: loginResponse.user?.name || firebaseUser.displayName || "",
        picture: loginResponse.user?.picture || firebaseUser.photoURL || "",
        tier: "free",
      };
      storeUser(userData);

      return { success: true, token: newToken, userData };
    } catch (error) {
      console.error("[AuthContext] Token exchange error:", error);
      return { success: false };
    }
  };

  // --------------------------------------------
  // Complete Authentication
  // --------------------------------------------

  const completeAuthentication = async (firebaseUser: FirebaseUser): Promise<boolean> => {
    const userId = firebaseUser.uid;

    // Prevent concurrent authentication for same user
    if (authInProgressRef.current === userId) {
      return false;
    }

    // Check if already authenticated with this user
    if (isAuthenticatedRef.current && userRef.current?.uid === userId) {
      return true;
    }

    authInProgressRef.current = userId;

    try {
      // Check for existing valid session
      const existingToken = getAccessToken();
      const storedUser = getStoredUser();

      if (existingToken && storedUser) {
        const userData = { ...storedUser, tier: storedUser.tier || "free" };
        updateAuthState(setUser, setAccessToken, setIsAuthenticated, userData, existingToken, {
          isAuthenticatedRef,
          userRef,
        });
        fetchQuotaInBackground(setQuota, setUser);
        return true;
      }

      // Exchange Firebase token for backend tokens
      const exchangeResult = await exchangeToken(firebaseUser);

      if (exchangeResult.success && exchangeResult.token && exchangeResult.userData) {
        updateAuthState(setUser, setAccessToken, setIsAuthenticated, exchangeResult.userData, exchangeResult.token, {
          isAuthenticatedRef,
          userRef,
        });
        setRefreshToken(getAccessToken());
        fetchQuotaInBackground(setQuota, setUser);
        return true;
      }

      return false;
    } finally {
      // Clear lock after state updates
      setTimeout(() => {
        if (authInProgressRef.current === userId) {
          authInProgressRef.current = null;
        }
      }, 100);
    }
  };

  // --------------------------------------------
  // Initialization
  // --------------------------------------------

  useEffect(() => {
    if (initializationCompleteRef.current || isInitializingRef.current) {
      return;
    }

    isInitializingRef.current = true;
    const firebaseAuth = getFirebaseAuth();
    let authUnsubscribe: (() => void) | null = null;

    // Timeout to prevent infinite loading
    const timeoutId = setTimeout(() => {
      if (!initializationCompleteRef.current) {
        console.warn("[AuthContext] Initialization timeout");
        initializationCompleteRef.current = true;
        setIsLoading(false);
      }
    }, AUTH_TIMEOUTS.INITIALIZATION);

    // Initialize auth
    const initializeAuth = async () => {
      try {
        // Check for existing session
        const storedUser = getStoredUser();
        const storedToken = getAccessToken();

        if (storedUser && storedToken) {
          const userData = { ...storedUser, tier: storedUser.tier || "free" };
          updateAuthState(setUser, setAccessToken, setIsAuthenticated, userData, storedToken, {
            isAuthenticatedRef,
            userRef,
          });
          fetchQuotaInBackground(setQuota, setUser);
        }

        // Set up Firebase auth listener
        authUnsubscribe = firebaseAuth.onAuthStateChanged(
          async (firebaseUser: FirebaseUser | null) => {
            if (firebaseUser) {
              await completeAuthentication(firebaseUser);
            } else {
              clearAuthState(setUser, setAccessToken, setRefreshToken, setIsAuthenticated, setQuota, {
                isAuthenticatedRef,
                userRef,
              });
            }

            // Mark initialization complete
            if (!initializationCompleteRef.current) {
              initializationCompleteRef.current = true;
              setIsLoading(false);
              clearTimeout(timeoutId);
            }
          }
        );
      } catch (error) {
        console.error("[AuthContext] Initialization error:", error);
        initializationCompleteRef.current = true;
        setIsLoading(false);
        clearTimeout(timeoutId);
      }
    };

    initializeAuth();

    return () => {
      clearTimeout(timeoutId);
      authUnsubscribe?.();
    };
  }, []);

  // --------------------------------------------
  // Persistent Auth Listener (for multi-tab sync)
  // --------------------------------------------

  useEffect(() => {
    if (!initializationCompleteRef.current) return;

    const firebaseAuth = getFirebaseAuth();

    const unsubscribe = firebaseAuth.onAuthStateChanged((firebaseUser: FirebaseUser | null) => {
      // Only handle sign-out events from other tabs
      if (!firebaseUser && isAuthenticated) {
        clearAuthState(setUser, setAccessToken, setRefreshToken, setIsAuthenticated, setQuota, {
          isAuthenticatedRef,
          userRef,
        });
        authInProgressRef.current = null;
      }
    });

    return () => unsubscribe();
  }, [isAuthenticated]);

  // --------------------------------------------
  // Sign In
  // --------------------------------------------

  const signIn = async () => {
    if (signInTimeoutRef.current) {
      clearTimeout(signInTimeoutRef.current);
    }

    if (isSigningIn) {
      return;
    }

    try {
      setIsSigningIn(true);
      const result = await signInWithGoogle();

      if (result.success && result.user) {
        // Wait for authentication to complete using refs to avoid stale closures
        await Promise.race([
          new Promise<void>((resolve) => {
            const checkInterval = setInterval(() => {
              if (isAuthenticatedRef.current && userRef.current) {
                clearInterval(checkInterval);
                setTimeout(() => setIsSigningIn(false), AUTH_TIMEOUTS.STATE_DELAY);
                resolve();
              }
            }, AUTH_TIMEOUTS.POLL_INTERVAL);

            signInTimeoutRef.current = setTimeout(() => {
              clearInterval(checkInterval);
              if (!isAuthenticatedRef.current || !userRef.current) {
                console.warn("[AuthContext] Sign-in timeout");
              }
              setIsSigningIn(false);
              resolve();
            }, AUTH_TIMEOUTS.SIGN_IN);
          }),
        ]);
      } else {
        setIsSigningIn(false);
      }
    } catch (error) {
      console.error("[AuthContext] Sign-in error:", error);
      setIsSigningIn(false);
      throw error;
    }
  };

  // --------------------------------------------
  // Sign Out
  // --------------------------------------------

  const signOut = async () => {
    try {
      await signOutUser();
      clearAuthState(setUser, setAccessToken, setRefreshToken, setIsAuthenticated, setQuota, {
        isAuthenticatedRef,
        userRef,
      });
      authInProgressRef.current = null;
    } catch (error) {
      console.error("[AuthContext] Sign-out error:", error);
      throw error;
    }
  };

  // --------------------------------------------
  // Quota Management
  // --------------------------------------------

  const refreshQuota = async () => {
    if (!isAuthenticated || !accessToken) return;

    try {
      const quotaData = await apiClient.getQuota();
      setQuota(quotaData);

      if (quotaData.tier) {
        setUser((prev) => prev ? { ...prev, tier: quotaData.tier } : null);
      }
    } catch (error) {
      console.error("[AuthContext] Failed to refresh quota:", error);
      throw error;
    }
  };

  const deductQuota = (tokensUsed: number) => {
    setQuota((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        used: {
          ...prev.used,
          totalTokens: prev.used.totalTokens + tokensUsed,
        },
        remaining: {
          dailyTokens: Math.max(0, prev.remaining.dailyTokens - tokensUsed),
        },
      };
    });
  };

  // --------------------------------------------
  // Computed Values
  // --------------------------------------------

  const tokensRemaining = useMemo(() => {
    if (!quota) return 500;
    return quota.remaining?.dailyTokens ?? 500;
  }, [quota]);

  const hasQuotaRemaining = useMemo(() => {
    if (!quota) return true;
    if (quota.tier === "paid") return true;
    return tokensRemaining > 0;
  }, [quota, tokensRemaining]);

  const tier: "free" | "paid" = user?.tier || "free";

  // --------------------------------------------
  // Context Value
  // --------------------------------------------

  const value: AuthContextValue = {
    user,
    isAuthenticated,
    isLoading,
    isSigningIn,
    accessToken,
    refreshToken,
    quota,
    hasQuotaRemaining,
    tokensRemaining,
    tier,
    signIn,
    signOut,
    refreshQuota,
    deductQuota,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// --------------------------------------------
// Hook
// --------------------------------------------

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);

  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }

  return context;
}

// --------------------------------------------
// HOC for Protected Routes
// --------------------------------------------

interface WithAuthProps {
  signIn: () => Promise<void>;
}

export function withAuth<P extends object>(
  Component: React.ComponentType<P & WithAuthProps>
): React.ComponentType<P> {
  const WrappedComponent = (props: P) => {
    const { isAuthenticated, isLoading, signIn } = useAuth();

    if (isLoading) {
      return (
        <div className="flex items-center justify-center min-h-screen">
          <div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full" />
        </div>
      );
    }

    if (!isAuthenticated) {
      return (
        <div className="flex items-center justify-center min-h-screen">
          <Component {...props} signIn={signIn} />
        </div>
      );
    }

    return <Component {...(props as P & WithAuthProps)} />;
  };

  WrappedComponent.displayName = `withAuth(${Component.displayName || Component.name || "Component"})`;

  return WrappedComponent;
}
