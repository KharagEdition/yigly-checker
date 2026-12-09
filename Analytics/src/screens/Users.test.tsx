// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { StaffRole } from "../../../shared/analytics-contract";
import { App } from "../App";
import type { DataProvider } from "../api/provider";
import { sampleProvider } from "../api/sample";
import { AuthProvider } from "../auth/AuthContext";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { UsersScreen } from "./Users";
import { parseHash } from "../lib/route";

afterEach(cleanup);

const SAMPLE = { dataSource: "sample" as const, apiBaseUrl: "", firebase: null };

function asRole(role: StaffRole, canRevealText: boolean): DataProvider {
  const p = sampleProvider({ delayMs: 0 });
  return {
    ...p,
    me: async () => ({ ...(await p.me()), data: { uid: "s", email: "s@example.com", role, canRevealText } }),
    revealText: vi.fn(p.revealText),
  };
}

function renderUser(provider: DataProvider, uid = "sample-005") {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <AuthProvider config={SAMPLE} providerOverride={provider}>
        <UsersScreen route={parseHash(`#/users/${uid}`)} />
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe("Users", () => {
  it("search runs after typing stops, keeps the text out of the URL, and is remembered on Back", async () => {
    location.hash = "#/users";
    render(<App config={{ ok: true, config: SAMPLE }} />);
    const box = await screen.findByRole("searchbox", { name: "Search users" });
    fireEvent.change(box, { target: { value: "pema" } });
    await act(() => new Promise((r) => setTimeout(r, 400)));
    expect(location.hash).toBe("#/users");
    expect(await screen.findByRole("heading", { name: "Matches for “pema”" })).toBeTruthy();
    const link = (await screen.findAllByRole("link", { name: /Pema/ }))[0]!;
    expect(link.getAttribute("href")).toMatch(/^#\/users\/sample-\d+$/);
    await act(async () => {
      location.hash = link.getAttribute("href")!;
      dispatchEvent(new HashChangeEvent("hashchange"));
    });
    await act(async () => {
      location.hash = "#/users";
      dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(((await screen.findByRole("searchbox")) as HTMLInputElement).value).toBe("pema");
  });

  it("refuses a malformed uid in the URL without calling the API", async () => {
    const p = asRole("owner", true);
    const user = vi.spyOn(p, "user");
    renderUser(p, "..");
    expect(await screen.findByText("That is not a valid user id.")).toBeTruthy();
    expect(user).not.toHaveBeenCalled();
  });

  it("owner: View text asks for a reason, then shows the text; closing forgets it", async () => {
    const provider = asRole("owner", true);
    renderUser(provider);
    const buttons = await screen.findAllByRole("button", { name: "View text" }, { timeout: 3000 });
    fireEvent.click(buttons[0]!);
    const reason = screen.getByLabelText(/Why do you need to read it/);
    fireEvent.change(reason, { target: { value: "short" } });
    fireEvent.click(screen.getByRole("button", { name: "Log and read text" }));
    expect(screen.getByRole("alert").textContent).toMatch(/at least 10/);
    expect(provider.revealText).not.toHaveBeenCalled();

    fireEvent.change(reason, { target: { value: "support ticket 1234: wrong fix" } });
    fireEvent.click(screen.getByRole("button", { name: "Log and read text" }));
    expect(await screen.findByText(/read logged as sample-log-/)).toBeTruthy();
    expect(provider.revealText).toHaveBeenCalledWith("sample-005", expect.stringMatching(/^req-/), "support ticket 1234: wrong fix");

    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByText(/read logged as/)).toBeNull();
  });

  it("analyst: the server's redacted IP list says why it is empty", async () => {
    const p = asRole("analyst", false);
    const user = p.user;
    p.user = async (uid) => {
      const r = await user(uid);
      return { ...r, data: { ...r.data, ipHistory: [], ipHistoryRedacted: true } };
    };
    renderUser(p);
    expect(await screen.findByText("Raw IPs are shown to owner and admin only.", {}, { timeout: 3000 })).toBeTruthy();
  });

  it("analyst: no View text button, and says why", async () => {
    renderUser(asRole("analyst", true));
    expect(await screen.findByText(/limited to owner and admin/, {}, { timeout: 3000 })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "View text" })).toBeNull();
  });

  it("detail shows IP history, flags and health reasons", async () => {
    renderUser(asRole("owner", true), "sample-005"); // i = 4 → risky in the sample set
    expect(await screen.findByRole("heading", { name: "IP and location history" }, { timeout: 3000 })).toBeTruthy();
    expect(screen.getByText("Checks faster than typing")).toBeTruthy();
    expect(screen.getAllByText("data centre").length).toBeGreaterThan(0);
  });
});
