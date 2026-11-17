import { act, render, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const fb = vi.hoisted(() => {
  const listeners: Array<(u: unknown) => void> = [];
  return { listeners, auth: { currentUser: null, onAuthStateChanged: (cb: (u: unknown) => void) => (listeners.push(cb), () => undefined) } };
});
vi.mock("firebase/auth", () => ({ getIdToken: vi.fn(), signOut: vi.fn(), signInWithPopup: vi.fn(), getRedirectResult: vi.fn() }));
vi.mock("@/lib/firebase", () => ({ auth: fb.auth, getFirebaseAuth: () => fb.auth, getGoogleProvider: vi.fn() }));
vi.mock("@/lib/config", () => ({ API_BASE_URL: "http://api.test" }));
vi.mock("@/lib/profile-store", () => ({ resetProfile: vi.fn() }));
vi.mock("@/lib/email-auth", () => ({ takePendingName: () => undefined }));
const toast = vi.hoisted(() => vi.fn());
vi.mock("@/lib/toast", () => ({ showToast: toast }));

import { AuthProvider, useAuth, type AuthContextValue } from "./AuthContext";
import { SESSION_EXPIRED_EVENT } from "@/lib/api-client";
import { storeTokens, storeUser } from "@/lib/auth";

let ctx: AuthContextValue | null = null;
function Probe() {
  ctx = useAuth();
  return null;
}

describe("WEB-8: an ended session says so instead of a silent redirect", () => {
  it("signs out in the app and shows 'sign in again'", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
    storeTokens("a", "r");
    storeUser({ uid: "u", email: "e@x.org", name: "N", picture: "" });
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
    await waitFor(() => expect(ctx?.isAuthenticated).toBe(true));

    act(() => {
      window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
    });

    await waitFor(() => expect(ctx?.isAuthenticated).toBe(false));
    expect(toast).toHaveBeenCalledWith("info", "Your session has ended. Please sign in again.", 6000);
    vi.unstubAllGlobals();
  });
});
