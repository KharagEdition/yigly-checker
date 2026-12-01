// The card flickered forever near the bottom of the screen: the body was narrower in one `fits`
// state than in the other, a row of four buttons wrapped in one only, and the height went
// A, B, A, B. jsdom lays nothing out, so the height here depends on the class by hand.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import type { View } from "../lib/types";

const invoke = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...args: unknown[]) => invoke(...args) }));
vi.mock("@tauri-apps/api/event", () => ({ listen: () => Promise.resolve(() => {}) }));

const { CardWindow, CUT_CHECK_MS } = await import("./CardWindow");

/** A hovered word's card. */
function view(focusIssue: number): View {
  return {
    session: {
      text: "I has a apple",
      status: "ready",
      honorific: null,
      error: null,
      errorCode: null,
      planLimit: false,
      checkedText: "I has a apple",
      checkedPart: "I has a apple",
      undoText: null,
      redoText: null,
      requestId: "req-1",
      model: null,
      provider: null,
      fallback: false,
    },
    cards: [
      { id: 0, type: "grammar", original: "has", replacement: "have", explanation: "Agreement", word: { before: "has", after: "have", start: 2, end: 5 }, options: null },
      { id: 1, type: "grammar", original: "a apple", replacement: "an apple", explanation: "Article", word: { before: "a", after: "an", start: 6, end: 7 }, options: null },
    ],
    pill: "found",
    count: 2,
    app: { id: "notepad.exe", title: "Untitled - Notepad" },
    signedIn: true,
    cardOpen: true,
    docked: null,
    focusIssue,
    autoCheck: false,
  };
}

/** The ResizeObservers watching now: `resize()` runs them, as the browser does after a reflow. */
const observers = new Set<() => void>();
class FakeResizeObserver {
  constructor(private readonly cb: () => void) {}
  observe() {
    observers.add(this.cb);
  }
  unobserve() {}
  disconnect() {
    observers.delete(this.cb);
  }
}
const resize = () => act(() => [...observers].forEach((cb) => cb()));

/** The body's height with the `fits` class and without it. */
let body = { fits: 240, scrolls: 200 };
/** What the window is sent for a word's card: body + slack + footer + border + inset. */
const windowHeight = (h: number) => h + 6 + 30 + 2 + 12;

const sent = () => invoke.mock.calls.filter(([cmd]) => cmd === "set_card_height").map(([, a]) => (a as { height: number }).height);
const fitsClass = (c: HTMLElement) => c.querySelector(".panel")!.classList.contains("fits");
const click = (c: HTMLElement) => fireEvent.click(c.querySelector(".diff")!);

/** The content is seen cut off once, as when the window did not take its height in time. */
function cutOnce(c: HTMLElement) {
  const el = c.querySelector(".panel-body") as HTMLElement;
  Object.defineProperty(el, "scrollHeight", { configurable: true, value: 500 });
  Object.defineProperty(el, "clientHeight", { configurable: true, value: 300 });
  act(() => void vi.advanceTimersByTime(CUT_CHECK_MS + 10));
  Object.defineProperty(el, "scrollHeight", { configurable: true, value: 300 });
}

/** Reflows a few times, then returns what the window was sent and the class after each one. */
function settle(c: HTMLElement) {
  for (let i = 0; i < 4; i++) resize();
  invoke.mockClear();
  const fits: boolean[] = [];
  for (let i = 0; i < 6; i++) {
    resize();
    fits.push(fitsClass(c));
  }
  return { heights: [...new Set(sent())], fits: [...new Set(fits)] };
}

beforeEach(() => {
  invoke.mockReset().mockResolvedValue(undefined);
  vi.useFakeTimers();
  observers.clear();
  body = { fits: 240, scrolls: 200 };
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    const fits = this.closest(".panel")?.classList.contains("fits");
    const height = this.classList.contains("panel-body") ? (fits ? body.fits : body.scrolls) : this.classList.contains("panel-foot") ? 30 : 0;
    return { height, width: 0, x: 0, y: 0, top: 0, left: 0, right: 0, bottom: height, toJSON: () => ({}) } as DOMRect;
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("CardWindow: a height that depends on `fits`", () => {
  it("settles on the larger, scrollable state after content was once seen cut off", () => {
    const { container } = render(<CardWindow view={view(1)} />);
    resize();
    cutOnce(container);
    expect(settle(container)).toEqual({ heights: [windowHeight(240)], fits: [false] });
  });

  it("settles too when only one state is past the card's tallest", () => {
    body = { fits: 600, scrolls: 480 };
    const { container } = render(<CardWindow view={view(1)} />);
    expect(settle(container)).toEqual({ heights: [windowHeight(600)], fits: [false] });
  });

  it("follows the content again once it has a new height, or after a click", () => {
    body = { fits: 600, scrolls: 480 };
    const { container } = render(<CardWindow view={view(1)} />);
    settle(container);
    body = { fits: 320, scrolls: 320 };
    resize();
    expect(sent().at(-1)).toBe(windowHeight(320));
    expect(fitsClass(container)).toBe(true);
    // Held again; then the user clicks and the content is the smaller of the two.
    body = { fits: 600, scrolls: 480 };
    settle(container);
    click(container);
    body = { fits: 480, scrolls: 480 };
    resize();
    expect(sent().at(-1)).toBe(windowHeight(480));
    expect(fitsClass(container)).toBe(true);
  });

  it("does not hold a height the user switched back and forth to by clicking", () => {
    body = { fits: 200, scrolls: 200 };
    const { container } = render(<CardWindow view={view(1)} />);
    for (const h of [300, 200, 300, 200]) {
      click(container);
      body = { fits: h, scrolls: h };
      resize();
    }
    expect(sent().at(-1)).toBe(windowHeight(200));
    expect(fitsClass(container)).toBe(true);
  });

  // The measurement keeps the body's overflow (for its width), so the browser scrolls an unclamped
  // body back to the top: the place the user had scrolled to must be put back.
  it("keeps the scroll position through a measurement", () => {
    const { container } = render(<CardWindow view={view(1)} />);
    const el = container.querySelector(".panel-body") as HTMLElement;
    vi.mocked(HTMLElement.prototype.getBoundingClientRect).mockImplementation(function (this: HTMLElement) {
      if (this === el && el.style.height === "auto") el.scrollTop = 0;
      return { height: 100, width: 0, x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 100, toJSON: () => ({}) } as DOMRect;
    });
    el.scrollTop = 150;
    resize();
    expect(el.scrollTop).toBe(150);
  });

  it("does not carry one word's cut-off height over to the next word", () => {
    body = { fits: 240, scrolls: 240 };
    const { container, rerender } = render(<CardWindow view={view(0)} />);
    cutOnce(container);
    expect(fitsClass(container)).toBe(false);
    rerender(<CardWindow view={view(1)} />);
    resize();
    expect(fitsClass(container)).toBe(true);
  });
});
