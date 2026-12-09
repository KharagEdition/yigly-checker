// ============================================
// Account deletion on the web (docs/privacy/RETENTION.md, "Account deletion").
//
// The server deletes an account only for someone who signed in during the last five minutes, so the
// user signs in again first: a Google popup, or the password for an email account. Then
// DELETE /v1/user erases the account, and this device forgets the session.
// ============================================

import {
  EmailAuthProvider,
  getIdToken,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  signOut as firebaseSignOut,
} from "firebase/auth";
import { auth, getGoogleProvider } from "./firebase";
import { apiClient, ApiError } from "./api-client";
import { clearTokens } from "./auth";
import { authErrorCode, authErrorKey } from "./email-auth";
import { clearLocalUserData } from "./local-user-data";
import { resetProfile } from "./profile-store";
import type { MessageKey } from "./i18n";

/** A deletion that did not happen; `key` is the message to show. */
export class AccountDeletionError extends Error {
  constructor(public readonly key: MessageKey) {
    super(key);
    this.name = "AccountDeletionError";
  }
}

export type ReauthMethod = "google" | "password";

/** How the signed-in user proves it is them; null when signed out or signed in some other way. */
export function reauthMethod(): ReauthMethod | null {
  const providers = auth.currentUser?.providerData.map((p) => p.providerId) ?? [];
  // Google first: an account with both needs no password typed.
  if (providers.includes("google.com")) return "google";
  if (providers.includes("password")) return "password";
  return null;
}

function reauthErrorKey(e: unknown): MessageKey {
  switch (authErrorCode(e)) {
    case "auth/wrong-password":
    case "auth/invalid-credential":
    case "auth/invalid-login-credentials":
    case "auth/missing-password":
      return "profile.del.err.password";
    case "auth/user-mismatch":
      return "profile.del.err.mismatch";
    default:
      return authErrorKey(e);
  }
}

function serverErrorKey(e: unknown): MessageKey {
  if (e instanceof ApiError) return e.code === "REAUTH_REQUIRED" ? "profile.del.err.reauth" : "profile.del.err.failed";
  // fetch rejects with a TypeError when the request never reached the server.
  return e instanceof TypeError ? "auth.err.network" : "profile.del.err.failed";
}

/** Forget the account on this device. The server has already refused its tokens, so no logout call. */
async function forgetSession(): Promise<void> {
  try {
    await firebaseSignOut(auth);
  } catch {
    // The Firebase user no longer exists; there is nothing left to sign out of.
  }
  clearTokens();
  resetProfile();
  clearLocalUserData(); // drafts, review cache, kept AI results: the deleted account's text
}

/**
 * Deletes the signed-in account for good. Call it straight from a click: the Google popup is
 * blocked otherwise. Throws AccountDeletionError when nothing was deleted.
 */
export async function deleteAccount({ password }: { password?: string } = {}): Promise<void> {
  const user = auth.currentUser;
  const method = reauthMethod();
  if (!user || !method) throw new AccountDeletionError("profile.del.signIn");

  let firebaseToken: string;
  try {
    if (method === "google") await reauthenticateWithPopup(user, getGoogleProvider());
    else await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email ?? "", password ?? ""));
    firebaseToken = await getIdToken(user, true);
  } catch (e) {
    throw new AccountDeletionError(reauthErrorKey(e));
  }

  try {
    await apiClient.deleteAccount(firebaseToken);
  } catch (e) {
    throw new AccountDeletionError(serverErrorKey(e));
  }

  await forgetSession();
}
