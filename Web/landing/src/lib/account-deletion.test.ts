import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Account deletion on the web: sign in again, then DELETE /v1/user, then forget the session.
// Firebase and the network are faked; the API client and the token store are the real ones.

const fb = vi.hoisted(() => ({
  auth: { currentUser: null as unknown },
  reauthenticateWithPopup: vi.fn(),
  reauthenticateWithCredential: vi.fn(),
  getIdToken: vi.fn(),
  signOut: vi.fn(),
  googleProvider: { providerId: "google.com" },
}));

vi.mock("firebase/auth", () => ({
  EmailAuthProvider: { credential: (email: string, password: string) => ({ email, password }) },
  reauthenticateWithPopup: fb.reauthenticateWithPopup,
  reauthenticateWithCredential: fb.reauthenticateWithCredential,
  getIdToken: fb.getIdToken,
  signOut: fb.signOut,
  signInWithPopup: vi.fn(),
  getRedirectResult: vi.fn(),
  createUserWithEmailAndPassword: vi.fn(),
  sendEmailVerification: vi.fn(),
  sendPasswordResetEmail: vi.fn(),
  signInWithEmailAndPassword: vi.fn(),
  updateProfile: vi.fn(),
}));
vi.mock("./firebase", () => ({ auth: fb.auth, getGoogleProvider: () => fb.googleProvider }));
vi.mock("./config", () => ({ API_BASE_URL: "http://api.test" }));

import { AccountDeletionError, deleteAccount, reauthMethod } from "./account-deletion";
import { getAccessToken, getRefreshToken, getStoredUser, storeTokens, storeUser } from "./auth";

const fetchMock = vi.fn();
const json = (status: number, body: unknown = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const deleted = () => json(200, { success: true, data: { deleted: true } });

const googleUser = { uid: "u1", email: "tashi@example.com", providerData: [{ providerId: "google.com" }] };
const passwordUser = { uid: "u2", email: "dolma@example.com", providerData: [{ providerId: "password" }] };

/** The message key deleteAccount failed with. */
async function failureKey(run: Promise<void>): Promise<string> {
  const error = await run.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(AccountDeletionError);
  return (error as AccountDeletionError).key;
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  fb.reauthenticateWithPopup.mockReset().mockResolvedValue({});
  fb.reauthenticateWithCredential.mockReset().mockResolvedValue({});
  fb.getIdToken.mockReset().mockResolvedValue("fresh-firebase-token");
  fb.signOut.mockReset().mockResolvedValue(undefined);
  fb.auth.currentUser = googleUser;
  storeTokens("access-1", "refresh-1");
  storeUser({ uid: "u1", email: "tashi@example.com", name: "Tashi", picture: "" });
});
afterEach(() => vi.unstubAllGlobals());

describe("deleteAccount", () => {
  it("Google account: signs in again in a popup, then deletes with the fresh token", async () => {
    fetchMock.mockResolvedValueOnce(deleted());

    await deleteAccount();

    expect(fb.reauthenticateWithPopup).toHaveBeenCalledWith(googleUser, fb.googleProvider);
    expect(fb.reauthenticateWithCredential).not.toHaveBeenCalled();
    expect(fb.getIdToken).toHaveBeenCalledWith(googleUser, true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://api.test/v1/user");
    expect(init.method).toBe("DELETE");
    expect(JSON.parse(init.body)).toEqual({ firebaseToken: "fresh-firebase-token" });
  });

  it("email account: signs in again with the typed password, without a popup", async () => {
    fb.auth.currentUser = passwordUser;
    fetchMock.mockResolvedValueOnce(deleted());

    await deleteAccount({ password: "correct horse" });

    expect(fb.reauthenticateWithCredential).toHaveBeenCalledWith(passwordUser, {
      email: "dolma@example.com",
      password: "correct horse",
    });
    expect(fb.reauthenticateWithPopup).not.toHaveBeenCalled();
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ firebaseToken: "fresh-firebase-token" });
  });

  // Firebase names a rejected password differently by version and project setting.
  it.each(["auth/wrong-password", "auth/invalid-credential", "auth/invalid-login-credentials", "auth/missing-password"])(
    "a wrong password (%s) deletes nothing and keeps the session",
    async (code) => {
    fb.auth.currentUser = passwordUser;
    fb.reauthenticateWithCredential.mockRejectedValueOnce({ code });

    expect(await failureKey(deleteAccount({ password: "nope" }))).toBe("profile.del.err.password");

    expect(fetchMock).not.toHaveBeenCalled();
    expect(getAccessToken()).toBe("access-1");
    expect(fb.signOut).not.toHaveBeenCalled();
    },
  );

  it("a closed popup deletes nothing", async () => {
    fb.reauthenticateWithPopup.mockRejectedValueOnce({ code: "auth/popup-closed-by-user" });

    expect(await failureKey(deleteAccount())).toBe("auth.err.cancelled");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("signing in again as another Google account deletes nothing", async () => {
    fb.reauthenticateWithPopup.mockRejectedValueOnce({ code: "auth/user-mismatch" });

    expect(await failureKey(deleteAccount())).toBe("profile.del.err.mismatch");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports REAUTH_REQUIRED from the server and keeps the session", async () => {
    const reauth = () => json(401, { success: false, error: { code: "REAUTH_REQUIRED", message: "Please sign in again to delete your account." } });
    fetchMock
      .mockResolvedValueOnce(reauth())
      .mockResolvedValueOnce(json(200, { success: true, data: { accessToken: "access-2" } })) // the client's token refresh
      .mockResolvedValueOnce(reauth());

    expect(await failureKey(deleteAccount())).toBe("profile.del.err.reauth");

    expect(getRefreshToken()).toBe("refresh-1");
    expect(getStoredUser()).not.toBeNull();
    expect(fb.signOut).not.toHaveBeenCalled();
  });

  it("reports a lost connection as a network error", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));

    expect(await failureKey(deleteAccount())).toBe("auth.err.network");
    expect(getAccessToken()).toBe("access-1");
  });

  it("reports any other server failure as a failed deletion", async () => {
    fetchMock.mockResolvedValueOnce(json(500, { success: false, error: { code: "INTERNAL_ERROR", message: "boom" } }));

    expect(await failureKey(deleteAccount())).toBe("profile.del.err.failed");
    expect(getAccessToken()).toBe("access-1");
  });

  it("forgets the session on this device once the account is deleted", async () => {
    fetchMock.mockResolvedValueOnce(deleted());

    await deleteAccount();

    expect(getAccessToken()).toBeNull();
    expect(getRefreshToken()).toBeNull();
    expect(getStoredUser()).toBeNull();
    expect(fb.signOut).toHaveBeenCalledWith(fb.auth);
    expect(fetchMock).toHaveBeenCalledTimes(1); // no logout call with a token the server now refuses
  });

  it("WEB-1: removes the deleted account's draft and other local text", async () => {
    localStorage.setItem("yigly.draft", '{"uid":"u","doc":{}}');
    localStorage.setItem("yigly.reviewCache.v1", "[]");
    localStorage.setItem("yigly.voiceSample", "sample");
    fetchMock.mockResolvedValueOnce(deleted());

    await deleteAccount();

    expect(localStorage.getItem("yigly.draft")).toBeNull();
    expect(localStorage.getItem("yigly.reviewCache.v1")).toBeNull();
    expect(localStorage.getItem("yigly.voiceSample")).toBeNull();
  });

  it("still succeeds when Firebase can no longer sign out the deleted user", async () => {
    fetchMock.mockResolvedValueOnce(deleted());
    fb.signOut.mockRejectedValueOnce({ code: "auth/user-token-expired" });

    await deleteAccount();

    expect(getAccessToken()).toBeNull();
    expect(getStoredUser()).toBeNull();
  });

  it("refuses when nobody is signed in", async () => {
    fb.auth.currentUser = null;

    expect(await failureKey(deleteAccount())).toBe("profile.del.signIn");
    expect(fb.reauthenticateWithPopup).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("reauthMethod", () => {
  it.each([
    ["a Google account", googleUser, "google"],
    ["an email account", passwordUser, "password"],
    ["an account with both, where the popup needs no password", { ...googleUser, providerData: [{ providerId: "password" }, { providerId: "google.com" }] }, "google"],
    ["an account with another provider", { ...googleUser, providerData: [{ providerId: "apple.com" }] }, null],
    ["nobody signed in", null, null],
  ])("%s", (_name, user, want) => {
    fb.auth.currentUser = user;
    expect(reauthMethod()).toBe(want);
  });
});
