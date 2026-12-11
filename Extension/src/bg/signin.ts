// Sign-in handoff, extension side (plan §6.2). The website half is
// Web/landing/src/lib/extension-signin.ts; the two must change together.
//
// 1. "Sign in" creates a one-time state (5 minutes; up to MAX_PENDING may wait at once) and opens <website>/extension-signin?state=…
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

/** At most this many sign-in pages may wait at once (each "Sign in" click opens one). */
export const MAX_PENDING = 5;

/** The waiting states, newest last, without the expired ones. Reads the old single-state form too. */
async function pendingList(now: number): Promise<Pending[]> {
  const raw = (await browser.storage.session.get(PENDING))[PENDING] as unknown;
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  return list
    .filter((v): v is Pending => !!v && typeof (v as Pending).state === "string" && typeof (v as Pending).expires === "number")
    .filter((v) => now <= v.expires)
    .map((v) => ({ state: v.state, expires: v.expires }));
}

async function savePending(list: Pending[]): Promise<void> {
  if (list.length === 0) await browser.storage.session.remove(PENDING);
  else await browser.storage.session.set({ [PENDING]: list });
}

/**
 * A new one-time state and the sign-in page URL for it. Earlier states that have not expired stay
 * valid (up to MAX_PENDING), so a second "Sign in" click does not break a page that is already open.
 */
export async function startSignIn(website: string, now = Date.now()): Promise<string> {
  const state = newState();
  const list = [...(await pendingList(now)), { state, expires: now + STATE_TTL_MS }].slice(-MAX_PENDING);
  await savePending(list);
  return `${website}/extension-signin?state=${encodeURIComponent(state)}`;
}

async function pending(now: number, state: string): Promise<Pending | null> {
  const list = await pendingList(now);
  // Compare against every entry (no early exit), so timing does not tell which one matched.
  let found: Pending | null = null;
  for (const p of list) if (sameState(p.state, state)) found = p;
  return found;
}

export interface ExternalSender {
  origin?: string;
  url?: string;
}

/** True only for the website's sign-in page, on one of the website's origins (exact match). */
export function fromWebsite(sender: ExternalSender, website: string | readonly string[]): boolean {
  const origins: readonly string[] = typeof website === "string" ? [website] : website;
  if (!sender.origin || !origins.includes(sender.origin)) return false;
  if (!sender.url) return false;
  try {
    const u = new URL(sender.url);
    return u.origin === sender.origin && u.pathname.replace(/\/$/, "") === "/extension-signin";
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
  website: string | readonly string[],
  login: LoginFn,
  now = Date.now(),
): Promise<{ ok: boolean; error?: string }> {
  if (!fromWebsite(sender, website)) return { ok: false, error: "origin" };
  if (!message || typeof message !== "object") return { ok: false, error: "message" };
  const m = message as Record<string, unknown>;
  if (typeof m.state !== "string" || m.state.length > 128) return { ok: false, error: "state" };
  const p = await pending(now, m.state);
  if (!p) return { ok: false, error: "state" };

  if (m.type === HELLO) return { ok: true };
  if (m.type !== SIGNIN) return { ok: false, error: "message" };
  if (typeof m.firebaseToken !== "string" || m.firebaseToken.length === 0 || m.firebaseToken.length > 8192) {
    return { ok: false, error: "token" };
  }
  // One use: every waiting state is gone before the login call, whatever its result (one sign-in
  // finishes them all; an older page left open cannot sign in a second account later).
  await browser.storage.session.remove(PENDING);
  return (await login(m.firebaseToken)) ? { ok: true } : { ok: false, error: "login" };
}
