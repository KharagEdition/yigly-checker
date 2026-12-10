import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { applyOs, asOs, currentOs, osFromUserAgent, useAppOs } from "./os";

afterEach(() => {
  cleanup();
  delete document.documentElement.dataset.os;
});

describe("os", () => {
  it("reads the core's answer, and treats anything unknown as Windows", () => {
    expect(asOs("macos")).toBe("macos");
    expect(asOs("linux")).toBe("linux");
    expect(asOs("windows")).toBe("windows");
    expect(asOs("ios")).toBe("windows");
    expect(asOs(undefined)).toBe("windows");
  });

  it("knows the OS from each web view's user agent", () => {
    // WKWebView (macOS), WebView2 (Windows), WebKitGTK (Linux)
    expect(osFromUserAgent("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)")).toBe("macos");
    expect(osFromUserAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0")).toBe("windows");
    expect(osFromUserAgent("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15 (KHTML, like Gecko)")).toBe("linux");
    expect(osFromUserAgent("")).toBe("windows");
  });

  it("puts the OS on <html data-os>", () => {
    expect(currentOs()).toBe("windows");
    applyOs("macos");
    expect(document.documentElement.dataset.os).toBe("macos");
    expect(currentOs()).toBe("macos");
  });

  it("starts from <html data-os>, then follows the core's app_info", async () => {
    applyOs("windows");
    let answer: (v: { os?: string }) => void = () => {};
    const load = () => new Promise<{ os?: string }>((r) => (answer = r));
    const { result } = renderHook(() => useAppOs(load));
    expect(result.current).toBe("windows");
    await act(async () => answer({ os: "macos" }));
    expect(result.current).toBe("macos");
    expect(document.documentElement.dataset.os).toBe("macos");
  });

  it("keeps the first answer when the core has none (an older core) or fails", async () => {
    applyOs("macos");
    const { result } = renderHook(() => useAppOs(() => Promise.resolve({})));
    await act(async () => {});
    expect(result.current).toBe("macos");
    const failed = renderHook(() => useAppOs(() => Promise.reject(new Error("no core"))));
    await act(async () => {});
    expect(failed.result.current).toBe("macos");
  });
});
