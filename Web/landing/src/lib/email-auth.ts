// ============================================
// Email + password sign-in (docs/design/SIGN_IN.md). Firebase does the work; the AuthContext's
// auth-state listener exchanges the token with the backend, as it does for Google.
// ============================================

import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  updateProfile,
} from "firebase/auth";
import { auth } from "./firebase";
import type { MessageKey } from "./i18n";

/** Name typed at sign-up, sent with the first backend login (the first token may not carry it). */
let pendingName: string | undefined;

export function takePendingName(): string | undefined {
  const name = pendingName;
  pendingName = undefined;
  return name;
}

export const MIN_PASSWORD = 8;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validEmail(email: string): boolean {
  return EMAIL.test(email.trim());
}

export async function signInWithEmail(email: string, password: string): Promise<void> {
  await signInWithEmailAndPassword(auth, email.trim(), password);
}

export async function createEmailAccount(name: string, email: string, password: string): Promise<void> {
  pendingName = name.trim();
  try {
    const { user } = await createUserWithEmailAndPassword(auth, email.trim(), password);
    await updateProfile(user, { displayName: name.trim() });
    await sendEmailVerification(user);
  } catch (e) {
    pendingName = undefined;
    throw e;
  }
}

export async function sendResetEmail(email: string): Promise<void> {
  try {
    await sendPasswordResetEmail(auth, email.trim());
  } catch (e) {
    // Same answer whether or not the account exists.
    if (authErrorCode(e) === "auth/user-not-found") return;
    throw e;
  }
}

/** True for email+password users who haven't opened the verification link yet. */
export function needsVerification(): boolean {
  const user = auth.currentUser;
  return !!user && !user.emailVerified && user.providerData.some((p) => p.providerId === "password");
}

export async function resendVerification(): Promise<void> {
  if (auth.currentUser) await sendEmailVerification(auth.currentUser);
}

/** Reloads the user from Firebase; true once the email is verified. */
export async function checkVerified(): Promise<boolean> {
  if (!auth.currentUser) return false;
  await auth.currentUser.reload();
  if (auth.currentUser.emailVerified) {
    await auth.currentUser.getIdToken(true);
    return true;
  }
  return false;
}

export function authErrorCode(e: unknown): string {
  return typeof e === "object" && e && "code" in e ? String((e as { code: unknown }).code) : "";
}

/** The message key for a Firebase error code (spec table). */
export function authErrorKey(e: unknown): MessageKey {
  switch (authErrorCode(e)) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
    case "auth/invalid-login-credentials":
      return "auth.err.credentials";
    case "auth/email-already-in-use":
      return "auth.err.inUse";
    case "auth/weak-password":
      return "auth.err.weak";
    case "auth/invalid-email":
      return "auth.err.email";
    case "auth/too-many-requests":
      return "auth.err.tooMany";
    case "auth/network-request-failed":
      return "auth.err.network";
    case "auth/user-disabled":
      return "auth.err.disabled";
    case "auth/popup-closed-by-user":
    case "auth/cancelled-popup-request":
      return "auth.err.cancelled";
    case "auth/popup-blocked":
      return "auth.err.popup";
    default:
      return "auth.err.generic";
  }
}
