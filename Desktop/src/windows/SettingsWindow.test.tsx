import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { Settings } from "../lib/types";

const invoke = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...args: unknown[]) => invoke(...args) }));
vi.mock("@tauri-apps/api/event", () => ({ listen: () => Promise.resolve(() => {}) }));
vi.mock("@tauri-apps/plugin-autostart", () => ({
  enable: () => Promise.resolve(),
  disable: () => Promise.resolve(),
  isEnabled: () => Promise.resolve(false),
}));

const { SettingsWindow } = await import("./SettingsWindow");

function settings(overrides: Partial<Settings> = {}): Settings {
  return { enabled: true, autoCheck: false, disabledApps: [], seenApps: [], user: null, anonId: "anon", pillDock: null, ...overrides };
}

function answer(s: Settings) {
  invoke.mockImplementation((cmd: string) => {
    if (cmd === "get_settings") return Promise.resolve(s);
    if (cmd === "app_info") return Promise.resolve({ version: "0.1.0", apiBaseUrl: "https://api.example.com", devSignin: false });
    return Promise.resolve(null);
  });
}

beforeEach(() => invoke.mockReset());
afterEach(cleanup);

describe("SettingsWindow → General", () => {
  it("says checking while typing sends the text, and leaves it off until the user turns it on", async () => {
    answer(settings());
    render(<SettingsWindow />);
    fireEvent.click(await screen.findByRole("tab", { name: "General" }));
    const toggle = screen.getByRole("checkbox", { name: /send the field's text to Yigly/i }) as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    fireEvent.click(toggle);
    expect(invoke).toHaveBeenCalledWith("set_auto_check", { on: true });
  });

  it("lists what Yigly never reads", async () => {
    answer(settings());
    render(<SettingsWindow />);
    fireEvent.click(await screen.findByRole("tab", { name: "General" }));
    const note = screen.getByText(/never reads password fields/i).textContent ?? "";
    expect(note).toMatch(/terminals, password managers, remote\s+desktops/i);
    expect(note).toMatch(/bank and payment pages/i);
  });
});
