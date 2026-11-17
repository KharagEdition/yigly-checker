// Sign-in handoff, extension side (plan §6.2). The website half is
// Web/landing/src/lib/extension-signin.ts; the two must change together.
//
// 1. "Sign in" creates a one-time state (5 minutes) and opens <website>/extension-signin?state=…
// 2. The page asks "hello" with the state; we answer ok only while that state is pending.
// 3. After the user's click, the page sends {state, firebaseToken}. We accept it only from the exact
//    website origin, with the pending state (constant-time compare), once. Then we log in.

import { browser } from "wxt/browser";

export const HELLO = "yigly-signin-hello";
export const SIGNIN = "yigly-signin";
export const STATE_TTL_MS = 5 * 60_000;
const PENDING = "signin.pending";

interface Pending {
  state: string;
  expires: number;
}

export function newState(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Constant-time string compare (lengths are not secret: states have a fixed length). */
export function sameState(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function startSignIn(website: string, now = Date.now()): Promise<string> {
  const state = newState();
  const pending: Pending = { state, expires: now + STATE_TTL_MS };
  await browser.storage.session.set({ [PENDING]: pending });
  return `${website}/extension-signin?state=${encodeURIComponent(state)}`;
}

async function pending(now: number): Promise<Pending | null> {
  const v = (await browser.storage.session.get(PENDING))[PENDING] as Partial<Pending> | undefined;
  if (!v || typeof v.state !== "string" || typeof v.expires !== "number") return null;
  if (now > v.expires) {
    await browser.storage.session.remove(PENDING);
    return null;
  }
  return { state: v.state, expires: v.expires };
}

export interface ExternalSender {
  origin?: string;
  url?: string;
}

/** True only for the website's sign-in page. */
export function fromWebsite(sender: ExternalSender, website: string): boolean {
  if (sender.origin !== website) return false;
  if (!sender.url) return false;
  try {
    const u = new URL(sender.url);
    return u.origin === website && u.pathname.replace(/\/$/, "") === "/extension-signin";
  } catch {
    return false;
  }
}

export type LoginFn = (firebaseToken: string) => Promise<boolean>;

/**
 * Handles one message from a web page (runtime.onMessageExternal). Returns the reply. Anything not
 * matching exactly is refused with {ok:false} and changes nothing.
 */
export async function handleExternal(
  message: unknown,
  sender: ExternalSender,
  website: string,
  login: LoginFn,
  now = Date.now(),
): Promise<{ ok: boolean; error?: string }> {
  if (!fromWebsite(sender, website)) return { ok: false, error: "origin" };
  if (!message || typeof message !== "object") return { ok: false, error: "message" };
  const m = message as Record<string, unknown>;
  if (typeof m.state !== "string" || m.state.length > 128) return { ok: false, error: "state" };
  const p = await pending(now);
  if (!p || !sameState(p.state, m.state)) return { ok: false, error: "state" };

  if (m.type === HELLO) return { ok: true };
  if (m.type !== SIGNIN) return { ok: false, error: "message" };
  if (typeof m.firebaseToken !== "string" || m.firebaseToken.length === 0 || m.firebaseToken.length > 8192) {
    return { ok: false, error: "token" };
  }
  // One use: the state is gone before the login call, whatever its result.
  await browser.storage.session.remove(PENDING);
  return (await login(m.firebaseToken)) ? { ok: true } : { ok: false, error: "login" };
}
