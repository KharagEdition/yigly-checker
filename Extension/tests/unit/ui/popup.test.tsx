import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "preact";
import { act } from "preact/test-utils";
import { Popup, wordsLine } from "../../../src/ui/Popup";
import type { Ask } from "../../../src/ui/ask";

let host: HTMLElement;
afterEach(() => {
  render(null, host);
  host.remove();
});

async function mount(ask: Ask) {
  host = document.createElement("div");
  document.body.appendChild(host);
  await act(async () => {
    render(<Popup ask={ask} />, host);
  });
  await act(async () => {});
}

const button = (name: string) => [...host.querySelectorAll("button")].find((b) => b.textContent === name);

describe("Popup", () => {
  it("signed out: offers Sign in, which asks the worker", async () => {
    const ask = vi.fn(async (req: { action: string }) => (req.action === "getAccount" ? { ok: true, data: { signedIn: false } } : { ok: true, data: null })) as unknown as Ask;
    const close = vi.spyOn(window, "close").mockImplementation(() => {});
    await mount(ask);
    expect(host.textContent).toContain("Sign in with your Yigly account");
    await act(async () => button("Sign in")!.click());
    expect(ask).toHaveBeenCalledWith({ action: "signIn" });
    close.mockRestore();
  });

  it("signed in: shows account, plan and words; sign out needs a second click", async () => {
    const ask = vi.fn(async (req: { action: string }) =>
      req.action === "getAccount"
        ? { ok: true, data: { signedIn: true, user: { uid: "u", email: "a@b.c", name: "Ann" }, plan: "free", words: { period: "day", used: 1200, limit: 5000 } } }
        : { ok: true, data: null },
    ) as unknown as Ask;
    await mount(ask);
    expect(host.textContent).toContain("Ann");
    expect(host.textContent).toContain("Plan: Free");
    expect(host.textContent).toContain("Words used today: 1,200 of 5,000");
    await act(async () => button("Sign out")!.click());
    expect(ask).not.toHaveBeenCalledWith({ action: "signOut" });
    expect(host.textContent).toContain("also signs you out of Yigly on your other devices");
    await act(async () => button("Sign out everywhere")!.click());
    expect(ask).toHaveBeenCalledWith({ action: "signOut" });
  });

  it("renders server text as text, not HTML", async () => {
    const ask = (async () => ({ ok: true, data: { signedIn: true, user: { uid: "u", email: "x", name: "<img src=x onerror=alert(1)>" } } })) as unknown as Ask;
    await mount(ask);
    expect(host.querySelector("img")).toBeNull();
  });
});

describe("wordsLine", () => {
  it("handles monthly and unlimited plans", () => {
    expect(wordsLine({ signedIn: true, words: { period: "month", used: 5, limit: 200000 } })).toBe("Words used this month: 5 of 200,000");
    expect(wordsLine({ signedIn: true, words: { period: "day", used: 5, limit: null } })).toBe("Words used today: 5");
    expect(wordsLine({ signedIn: true })).toBeNull();
  });
});
