// Token store (plan §6.3). Service worker only.
// Access token (1 h): storage.session — memory only, and not readable by content scripts (Chrome's
// default access level for session storage is trusted contexts).
// Refresh token (30 d) and the account: the extension origin's IndexedDB (vault.ts), so the user
// stays signed in after a browser restart (decision 5) and content scripts cannot read them.
// Content scripts never receive a token.

import { browser } from "wxt/browser";
import { vault } from "./vault";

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
  },
  async clear(): Promise<void> {
    await browser.storage.session.remove(ACCESS);
    await vault.remove([REFRESH, USER]);
  },
};

export type TokenStore = typeof tokens;
