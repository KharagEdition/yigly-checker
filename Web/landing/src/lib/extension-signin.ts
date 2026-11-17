// Yigly browser extension sign-in (app/extension-signin). The other half is
// Extension/src/bg/signin.ts; the two must change together. Plan: docs/extension/BROWSER-EXTENSION-PLAN.md §6.2.
//
// The extension opens /extension-signin?state=<state>. After the user signs in here and clicks
// "Sign in to the Yigly extension", the page sends {state, firebaseToken} to the extension with
// chrome.runtime.sendMessage. Only the extension IDs below can receive it: an ID is never taken
// from the URL. The token travels in a message body, never in a URL.

/**
 * Store IDs, filled in when the Chrome Web Store and Edge Add-ons items are created (plan §17,
 * decision 8). Until then only development builds can sign in.
 */
export const RELEASE_EXTENSION_IDS: readonly string[] = [];

/**
 * The ID of development and tester builds, fixed by the public key in Extension/src/config-build.ts
 * (plan §6.2: "Chrome store ID, Edge store ID, one dev ID"). Anyone can load an unpacked extension
 * with that public key, but such an extension must be installed by the user in developer mode, and
 * an extension installed that way could read this site's pages anyway; so accepting it adds no new
 * way in. Review this when the store IDs above are filled in.
 */
export const DEV_EXTENSION_ID = "focjkdfkblkchdadpkcbcldapobfnpho";

export function allowedExtensionIds(): readonly string[] {
  return [...RELEASE_EXTENSION_IDS, DEV_EXTENSION_ID];
}

/** The extension's one-time state, or null when it is missing or malformed. */
export function signinState(state: string | null): string | null {
  return state && /^[A-Za-z0-9_-]{32,128}$/.test(state) ? state : null;
}

/** Message types; Extension/src/bg/signin.ts accepts exactly these. */
export const HELLO = "yigly-signin-hello";
export const SIGNIN = "yigly-signin";

interface Reply {
  ok?: boolean;
  error?: string;
}

/** The subset of chrome.runtime the page uses (present only when an extension allows this site). */
export interface RuntimeLike {
  sendMessage(extensionId: string, message: unknown, callback: (reply: unknown) => void): void;
  lastError?: { message?: string };
}

export function pageRuntime(): RuntimeLike | null {
  const c = (globalThis as { chrome?: { runtime?: RuntimeLike } }).chrome;
  return c?.runtime && typeof c.runtime.sendMessage === "function" ? c.runtime : null;
}

function send(runtime: RuntimeLike, id: string, message: unknown, timeoutMs: number): Promise<Reply | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), timeoutMs);
    try {
      runtime.sendMessage(id, message, (reply) => {
        clearTimeout(timer);
        // Reading lastError marks it handled; a missing extension sets it.
        if (runtime.lastError || !reply || typeof reply !== "object") resolve(null);
        else resolve(reply as Reply);
      });
    } catch {
      clearTimeout(timer);
      resolve(null);
    }
  });
}

/** Which allowed extension is waiting for this state (it answers the hello), or null. */
export async function findWaitingExtension(
  runtime: RuntimeLike | null,
  state: string,
  ids: readonly string[] = allowedExtensionIds(),
  timeoutMs = 1500,
): Promise<string | null> {
  if (!runtime) return null;
  for (const id of ids) {
    const reply = await send(runtime, id, { type: HELLO, state }, timeoutMs);
    if (reply?.ok === true) return id;
  }
  return null;
}

export type HandoffResult = "signed-in" | "refused" | "no-extension";

/** Sends the token to the one extension that answered the hello. */
export async function sendToExtension(
  runtime: RuntimeLike | null,
  extensionId: string,
  state: string,
  firebaseToken: string,
  ids: readonly string[] = allowedExtensionIds(),
  timeoutMs = 20_000,
): Promise<HandoffResult> {
  if (!runtime || !ids.includes(extensionId)) return "no-extension";
  const reply = await send(runtime, extensionId, { type: SIGNIN, state, firebaseToken }, timeoutMs);
  if (!reply) return "no-extension";
  return reply.ok === true ? "signed-in" : "refused";
}
