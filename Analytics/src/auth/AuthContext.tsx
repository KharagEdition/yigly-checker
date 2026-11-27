import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { AppConfig } from "../config";
import { createApiClient } from "../api/client";
import { apiProvider, pendingProvider, type DataProvider } from "../api/provider";
import { sampleProvider } from "../api/sample";
import { classifyAccess, type Access } from "./access";
import { createFirebaseAuth, type AuthBackend, type SignedInUser } from "./firebase";

export type AuthState =
  | { phase: "loading" }
  | { phase: "signed_out"; error: string | null }
  | { phase: "checking"; user: SignedInUser }
  | { phase: "ready"; user: SignedInUser | null; access: Access };

interface AuthValue {
  state: AuthState;
  provider: DataProvider;
  sample: boolean;
  signIn(): Promise<void>;
  signOut(): Promise<void>;
  retry(): void;
}

const Ctx = createContext<AuthValue | null>(null);

export function useAuth(): AuthValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth outside <AuthProvider>");
  return v;
}

/** Sign-in errors staff can act on; everything else gets one generic line (details in the console). */
export function signInErrorMessage(e: unknown): string | null {
  const code = (e as { code?: string })?.code ?? "";
  if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") return null;
  if (code === "auth/popup-blocked") return "The browser blocked the sign-in window. Allow pop-ups for this site and try again.";
  if (code === "auth/unauthorized-domain") return "This site's domain is not allowed in Firebase Auth yet (Firebase console → Authentication → Settings → Authorized domains).";
  if (code === "auth/network-request-failed") return "No connection to Google. Check your network and try again.";
  return "Sign-in failed. Try again.";
}

interface Props {
  config: AppConfig;
  children: ReactNode;
  /** Tests pass a fake; production loads Firebase. */
  backendFactory?: (config: AppConfig) => Promise<AuthBackend>;
  /** Tests may pass a provider directly. */
  providerOverride?: DataProvider;
}

export function AuthProvider({ config, children, backendFactory, providerOverride }: Props) {
  const sample = config.dataSource === "sample";
  const [backend, setBackend] = useState<AuthBackend | null>(null);
  const [state, setState] = useState<AuthState>({ phase: "loading" });
  const [user, setUser] = useState<SignedInUser | null | undefined>(undefined);
  const [attempt, setAttempt] = useState(0);
  const queryClient = useQueryClient();

  const provider = useMemo<DataProvider>(() => {
    if (providerOverride) return providerOverride;
    if (sample) return sampleProvider();
    if (!backend) return pendingProvider();
    const client = createApiClient({
      baseUrl: config.apiBaseUrl,
      tokens: backend,
      // A 401 even with a fresh token means the session is gone: sign out cleanly.
      onUnauthorized: () => void backend.signOut(),
    });
    return apiProvider(client);
  }, [providerOverride, sample, backend, config.apiBaseUrl]);

  // Load the auth backend (not in sample mode).
  useEffect(() => {
    if (sample) return;
    let cancelled = false;
    const factory = backendFactory ?? ((c: AppConfig) => createFirebaseAuth(c.firebase!));
    factory(config)
      .then((b) => {
        if (!cancelled) setBackend(b);
      })
      .catch((e) => {
        console.error("Auth failed to load", e);
        if (!cancelled) setState({ phase: "signed_out", error: "Sign-in could not load. Reload the page." });
      });
    return () => {
      cancelled = true;
    };
  }, [sample, config, backendFactory]);

  useEffect(() => {
    if (!backend) return;
    return backend.onChange((u) => setUser(u));
  }, [backend]);

  // Decide access: sample mode asks the sample provider; real mode asks /me once per signed-in user.
  useEffect(() => {
    let cancelled = false;
    if (sample) {
      provider
        .me()
        .then((r) => !cancelled && setState({ phase: "ready", user: null, access: classifyAccess({ me: r.data }) }))
        .catch((error) => !cancelled && setState({ phase: "ready", user: null, access: classifyAccess({ error }) }));
      return () => {
        cancelled = true;
      };
    }
    if (user === undefined) return;
    if (user === null) {
      // Signed out by the button, by a refused token, or in another tab: drop every cached answer.
      queryClient.clear();
      setState((s) => ({ phase: "signed_out", error: s.phase === "signed_out" ? s.error : null }));
      return;
    }
    setState({ phase: "checking", user });
    provider
      .me()
      .then((r) => !cancelled && setState({ phase: "ready", user, access: classifyAccess({ me: r.data }) }))
      .catch((error) => !cancelled && setState({ phase: "ready", user, access: classifyAccess({ error }) }));
    return () => {
      cancelled = true;
    };
    // uid, not the user object: a token refresh must not re-check access.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sample, provider, user?.uid, user === null, attempt, queryClient]);

  const signIn = useCallback(async () => {
    if (!backend) return;
    try {
      await backend.signIn();
    } catch (e) {
      console.error("Sign-in failed", e);
      setState({ phase: "signed_out", error: signInErrorMessage(e) });
    }
  }, [backend]);

  const signOut = useCallback(async () => {
    if (backend) await backend.signOut();
  }, [backend]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  const value = useMemo(() => ({ state, provider, sample, signIn, signOut, retry }), [state, provider, sample, signIn, signOut, retry]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
