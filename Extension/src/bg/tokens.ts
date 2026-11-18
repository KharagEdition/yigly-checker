// Token store (plan §6.3). Service worker only.
// Access token (1 h): storage.session — memory only, and not readable by content scripts (Chrome's
// default access level for session storage is trusted contexts).
// Refresh token (30 d) and the account: the extension origin's IndexedDB (vault.ts), so the user
// stays signed in after a browser restart (decision 5) and content scripts cannot read them.
// Content scripts never receive a token.

import { browser } from "wxt/browser";
import { vault } from "./vault";
import { AUTH_SIGNAL, type AuthSignal } from "./wire";

const ACCESS = "auth.accessToken";
const REFRESH = "auth.refreshToken";
const USER = "auth.user";


type Listener = (signedIn: boolean) => void;
const listeners = new Set<Listener>();

async function announce(signedIn: boolean): Promise<void> {
  for (const l of listeners) {
    try {
      l(signedIn);
    } catch {
      // One listener failing must not stop the others or the sign-out.
    }
  }
  const signal: AuthSignal = { signedIn, at: Date.now() };
  await browser.storage.local.set({ [AUTH_SIGNAL]: signal });
}

export interface StoredUser {
  uid: string;
  email: string;
  name: string;
}

export const tokens = {
  async access(): Promise<string | null> {
    const v = (await browser.storage.session.get(ACCESS))[ACCESS];
    return typeof v === "string" && v ? v : null;
  },
  async refresh(): Promise<string | null> {
    const v = await vault.get(REFRESH);
    return typeof v === "string" && v ? v : null;
  },
  async user(): Promise<StoredUser | null> {
    const v = await vault.get(USER);
    if (!v || typeof v !== "object") return null;
    const u = v as Record<string, unknown>;
    return typeof u.uid === "string" && typeof u.email === "string" && typeof u.name === "string"
      ? { uid: u.uid, email: u.email, name: u.name }
      : null;
  },
  async setAccess(token: string): Promise<void> {
    await browser.storage.session.set({ [ACCESS]: token });
  },
  async signIn(accessToken: string, refreshToken: string, user: StoredUser): Promise<void> {
    await browser.storage.session.set({ [ACCESS]: accessToken });
    await vault.set({ [REFRESH]: refreshToken, [USER]: user });
    await announce(true);
  },
  /**
   * Signs out on this browser: by the user, or because the server ended the session (a refused
   * refresh, a 401). Listeners (the worker's result cache) and every tab's content script hear it.
   */
  async clear(): Promise<void> {
    await browser.storage.session.remove(ACCESS);
    await vault.remove([REFRESH, USER]);
    await announce(false);
  },
  /** Calls `cb` after every sign-in and sign-out in this worker; returns the unsubscribe. */
  onChange(cb: Listener): () => void {
    listeners.add(cb);
    return () => listeners.delete(cb);
  },
};

export type TokenStore = typeof tokens;
