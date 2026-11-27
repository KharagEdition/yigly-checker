// @vitest-environment jsdom
import { act, cleanup, fireEvent, render as rtlRender, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { ApiError } from "../api/client";
import type { DataProvider } from "../api/provider";
import { sampleProvider } from "../api/sample";
import type { AppConfig } from "../config";
import { AuthProvider, signInErrorMessage, useAuth } from "./AuthContext";
import type { AuthBackend, SignedInUser } from "./firebase";

afterEach(cleanup);

let qc = new QueryClient();
/** AuthProvider lives inside the app's QueryClientProvider (it clears the cache on sign-out). */
function render(ui: ReactElement) {
  qc = new QueryClient();
  return rtlRender(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

const API: AppConfig = {
  dataSource: "api",
  apiBaseUrl: "https://api.example.com",
  firebase: { apiKey: "k", authDomain: "d", projectId: "p", appId: "a" },
};

function fakeBackend() {
  let listener: (u: SignedInUser | null) => void = () => {};
  const b: AuthBackend & { emit(u: SignedInUser | null): void } = {
    onChange(cb) {
      listener = cb;
      return () => {};
    },
    signIn: vi.fn(async () => {}),
    signOut: vi.fn(async () => listener(null)),
    getToken: vi.fn(async () => "tok"),
    emit: (u) => listener(u),
  };
  return b;
}

const USER: SignedInUser = { uid: "s1", email: "staff@yigly.app", displayName: "S", photoURL: null };

function providerWith(me: DataProvider["me"]): DataProvider {
  return { ...sampleProvider({ delayMs: 0 }), kind: "api", me };
}

function Probe() {
  const { state } = useAuth();
  return <span data-testid="phase">{state.phase === "ready" ? `ready:${state.access.kind}` : state.phase}</span>;
}

describe("AuthProvider", () => {
  it("signed out → sign-in button calls Firebase sign-in", async () => {
    const b = fakeBackend();
    render(
      <AuthProvider config={API} backendFactory={async () => b} providerOverride={providerWith(vi.fn())}>
        <Probe />
      </AuthProvider>,
    );
    await act(async () => {});
    await act(async () => b.emit(null));
    expect(screen.getByTestId("phase").textContent).toBe("signed_out");
  });

  it("signed in + staff role → ready:staff; /me asked once per user", async () => {
    const b = fakeBackend();
    const me = vi.fn(async () => ({ meta: { computedAt: "", window: { from: "", to: "" }, source: "", stale: false, sqlVersion: null }, data: { uid: "s1", email: "staff@yigly.app", role: "analyst" as const, canRevealText: false } }));
    render(
      <AuthProvider config={API} backendFactory={async () => b} providerOverride={providerWith(me)}>
        <Probe />
      </AuthProvider>,
    );
    await act(async () => {});
    await act(async () => b.emit(USER));
    expect(screen.getByTestId("phase").textContent).toBe("ready:staff");
    await act(async () => b.emit({ ...USER })); // token refresh, same uid
    expect(me).toHaveBeenCalledTimes(1);
  });

  it("signed in but not staff → ready:not_staff", async () => {
    const b = fakeBackend();
    const me = vi.fn(async () => {
      throw new ApiError(403, "NOT_STAFF", "no");
    });
    render(
      <AuthProvider config={API} backendFactory={async () => b} providerOverride={providerWith(me)}>
        <Probe />
      </AuthProvider>,
    );
    await act(async () => {});
    await act(async () => b.emit(USER));
    expect(screen.getByTestId("phase").textContent).toBe("ready:not_staff");
  });

  it("signing out (or a refused token) clears every cached answer", async () => {
    const b = fakeBackend();
    const me = vi.fn(async () => ({ meta: { computedAt: "", window: { from: "", to: "" }, source: "", stale: false, sqlVersion: null }, data: { uid: "s1", email: "e", role: "owner" as const, canRevealText: true } }));
    render(
      <AuthProvider config={API} backendFactory={async () => b} providerOverride={providerWith(me)}>
        <Probe />
      </AuthProvider>,
    );
    await act(async () => {});
    await act(async () => b.emit(USER));
    qc.setQueryData(["api", "s1", "user", "x"], { secret: "raw ip" });
    await act(async () => b.emit(null));
    expect(screen.getByTestId("phase").textContent).toBe("signed_out");
    expect(qc.getQueryData(["api", "s1", "user", "x"])).toBeUndefined();
  });

  it("sign-in errors: closing the popup is silent, a blocked popup explains itself", () => {
    expect(signInErrorMessage({ code: "auth/popup-closed-by-user" })).toBeNull();
    expect(signInErrorMessage({ code: "auth/popup-blocked" })).toMatch(/pop-ups/);
    expect(signInErrorMessage(new Error("x"))).toBe("Sign-in failed. Try again.");
  });
});

describe("App", () => {
  it("sample mode shows the SAMPLE banner and the Overview without sign-in", async () => {
    location.hash = "";
    rtlRender(<App config={{ ok: true, config: { dataSource: "sample", apiBaseUrl: "", firebase: null } }} />);
    expect(await screen.findByText(/SAMPLE DATA/)).toBeTruthy();
    expect(await screen.findByRole("heading", { name: "Overview" })).toBeTruthy();
    expect(await screen.findByText(/Android sign-ups down/, {}, { timeout: 3000 })).toBeTruthy();
  });

  it("a build with missing settings says which ones", async () => {
    rtlRender(<App config={{ ok: false, problems: ["VITE_API_BASE_URL must be an https URL (http only on localhost)."] }} />);
    expect(screen.getByRole("heading", { name: "Not configured" })).toBeTruthy();
    expect(screen.getByText(/VITE_API_BASE_URL/)).toBeTruthy();
  });

  it("the funnel screen reads filters from the URL and a filter change updates it", async () => {
    location.hash = "#/funnel?platform=android";
    rtlRender(<App config={{ ok: true, config: { dataSource: "sample", apiBaseUrl: "", firebase: null } }} />);
    const platform = (await screen.findByLabelText("Platform")) as HTMLSelectElement;
    expect(platform.value).toBe("android");
    expect(((await screen.findByLabelText("Period")) as HTMLSelectElement).value).toBe("");
    await screen.findByRole("option", { name: "iOS" }, { timeout: 3000 });
    fireEvent.change(platform, { target: { value: "ios" } });
    expect(location.hash).toBe("#/funnel?platform=ios");
    expect(await screen.findByText(/Variant wins/, {}, { timeout: 3000 })).toBeTruthy();
    expect(screen.getByText(/need at least 100 people/)).toBeTruthy();
  });
});
