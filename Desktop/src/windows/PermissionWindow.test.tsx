import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

const invoke = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...args: unknown[]) => invoke(...args) }));
vi.mock("@tauri-apps/api/event", () => ({ listen: () => Promise.resolve(() => {}) }));

const { PermissionWindow, POLL_MS } = await import("./PermissionWindow");

let trusted = false;

beforeEach(() => {
  trusted = false;
  invoke.mockReset();
  invoke.mockImplementation((cmd: string) => Promise.resolve(cmd === "accessibility_status" ? trusted : null));
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("PermissionWindow (macOS)", () => {
  it("waits for access and opens System Settings on request", async () => {
    render(<PermissionWindow />);
    await act(async () => {});
    expect(screen.getByText("Waiting for permission…")).toBeTruthy();
    expect(screen.getByText("Needed")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open System Settings" }));
    expect(invoke).toHaveBeenCalledWith("open_accessibility_settings");
    fireEvent.click(screen.getByRole("button", { name: "Later" }));
    expect(invoke).toHaveBeenCalledWith("permission_later");
  });

  it("moves on by itself once access is given", async () => {
    render(<PermissionWindow />);
    await act(async () => {});
    expect(invoke).not.toHaveBeenCalledWith("permission_done");
    trusted = true;
    await act(async () => {
      vi.advanceTimersByTime(POLL_MS);
    });
    expect(screen.getByText("Allowed. Yigly is ready.")).toBeTruthy();
    expect(screen.getByText("Allowed")).toBeTruthy();
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(invoke).toHaveBeenCalledWith("permission_done");
    // Only once, however long the window stays.
    await act(async () => {
      vi.advanceTimersByTime(POLL_MS * 3);
    });
    expect(invoke.mock.calls.filter(([c]) => c === "permission_done")).toHaveLength(1);
  });
});
