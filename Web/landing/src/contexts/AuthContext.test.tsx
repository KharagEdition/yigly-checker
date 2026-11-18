import { act, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Firebase: one auth object whose listeners the test drives.
const fb = vi.hoisted(() => {
  const listeners: Array<(u: unknown) => void> = [];
  return {
    listeners,
    auth: {
      onAuthStateChanged: (cb: (u: unknown) => void) => {
        listeners.push(cb);
        return () => undefined;
      },
    },
    emit: async (u: unknown) => {
      for (const l of [...listeners]) await l(u);
    },
  };
});
vi.mock("firebase/auth", () => ({
  getIdToken: vi.fn(async () => "firebase-id-token"),
  signOut: vi.fn(async () => undefined),
  signInWithPopup: vi.fn(),
  getRedirectResult: vi.fn(),
}));
vi.mock("@/lib/firebase", () => ({ auth: fb.auth, getFirebaseAuth: () => fb.auth, getGoogleProvider: vi.fn() }));
vi.mock("@/lib/config", () => ({ API_BASE_URL: "http://api.test" }));
const api = vi.hoisted(() => ({ login: vi.fn(), getQuota: vi.fn() }));
vi.mock("@/lib/api-client", () => ({ apiClient: api, SESSION_EXPIRED_EVENT: "yigly:session-expired" }));
vi.mock("@/lib/profile-store", () => ({ resetProfile: vi.fn() }));
vi.mock("@/lib/email-auth", () => ({ takePendingName: () => undefined }));

import { AuthProvider, useAuth, type AuthContextValue } from "./AuthContext";
import { getAccessToken, getRefreshToken, getStoredUser, storeTokens, storeUser } from "@/lib/auth";

let ctx: AuthContextValue | null = null;
function Probe() {
  ctx = useAuth();
  return null;
}

const userA = { uid: "user-a", email: "a@x.org", name: "A", picture: "" };
const draftOfA = JSON.stringify({ uid: "user-a", id: null, title: "A's", doc: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "secret" }] }] } });

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  fb.listeners.length = 0;
  ctx = null;
  api.login.mockReset().mockResolvedValue({ accessToken: "access-b", refreshToken: "refresh-b", user: { uid: "user-b", email: "b@x.org", name: "B", picture: "" } });
  api.getQuota.mockReset().mockReturnValue(new Promise(() => {}));
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
});
afterEach(() => vi.unstubAllGlobals());

async function mount() {
  render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  );
  await waitFor(() => expect(fb.listeners.length).toBeGreaterThan(0));
}

describe("WEB-9: the stored session must belong to the Firebase user", () => {
  it("a different Firebase user drops the stored tokens and the last user's text, then signs in fresh", async () => {
    storeTokens("access-a", "refresh-a");
    storeUser(userA);
    localStorage.setItem("yigly.draft", draftOfA);
    localStorage.setItem("yigly.voiceSample", "A's voice");
    await mount();

    await act(() => fb.emit({ uid: "user-b", email: "b@x.org" }));

    expect(api.login).toHaveBeenCalledTimes(1);
    expect(getAccessToken()).toBe("access-b");
    expect(getStoredUser()?.uid).toBe("user-b");
    expect(localStorage.getItem("yigly.draft")).toBeNull();
    expect(localStorage.getItem("yigly.voiceSample")).toBeNull();
    await waitFor(() => expect(ctx?.user?.uid).toBe("user-b"));
  });

  it("the same Firebase user reuses the stored session", async () => {
    storeTokens("access-a", "refresh-a");
    storeUser(userA);
    localStorage.setItem("yigly.draft", draftOfA);
    await mount();

    await act(() => fb.emit({ uid: "user-a" }));

    expect(api.login).not.toHaveBeenCalled();
    expect(getAccessToken()).toBe("access-a");
    expect(localStorage.getItem("yigly.draft")).toBe(draftOfA);
  });

  it("no Firebase user clears the stored tokens, user and text", async () => {
    storeTokens("access-a", "refresh-a");
    storeUser(userA);
    localStorage.setItem("yigly.draft", draftOfA);
    await mount();

    await act(() => fb.emit(null));

    expect(getAccessToken()).toBeNull();
    expect(getRefreshToken()).toBeNull();
    expect(getStoredUser()).toBeNull();
    expect(localStorage.getItem("yigly.draft")).toBeNull();
    await waitFor(() => expect(ctx?.isAuthenticated).toBe(false));
  });

  it("after a token exchange the refresh token (not the access token) is exposed as refreshToken", async () => {
    await mount();
    await act(() => fb.emit({ uid: "user-b" }));
    await waitFor(() => expect(ctx?.refreshToken).toBe("refresh-b"));
  });
});

describe("WEB-1: sign-out clears every local copy of the user's text", () => {
  it("removes the draft, review cache, voice sample, recent languages and kept AI results", async () => {
    storeTokens("access-a", "refresh-a");
    storeUser(userA);
    const keys = ["yigly.draft", "yigly.currentDocument", "yigly.reviewCache.v1", "yigly.voiceSample", "yigly.recentLanguages", "yg-ai:x"];
    keys.forEach((k) => localStorage.setItem(k, "x"));
    await mount();
    await act(() => fb.emit({ uid: "user-a" }));

    await act(() => ctx!.signOut());

    for (const k of keys) expect(localStorage.getItem(k), k).toBeNull();
    expect(getAccessToken()).toBeNull();
  });
});
