// Token store (plan §6.3). Service worker only.
// Access token (1 h): storage.session (memory, not written to disk).
// Refresh token (30 d): storage.local, so the user stays signed in after a browser restart (decision 5).
// Content scripts cannot read storage.session by default; the worker never sends a token to them.

import { browser } from "wxt/browser";

const ACCESS = "auth.accessToken";
const REFRESH = "auth.refreshToken";
const USER = "auth.user";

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
    const v = (await browser.storage.local.get(REFRESH))[REFRESH];
    return typeof v === "string" && v ? v : null;
  },
  async user(): Promise<StoredUser | null> {
    const v = (await browser.storage.local.get(USER))[USER];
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
    await browser.storage.local.set({ [REFRESH]: refreshToken, [USER]: user });
  },
  async clear(): Promise<void> {
    await browser.storage.session.remove(ACCESS);
    await browser.storage.local.remove([REFRESH, USER]);
  },
};

export type TokenStore = typeof tokens;
