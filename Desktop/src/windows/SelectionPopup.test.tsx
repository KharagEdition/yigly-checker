import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { Card, PopupView } from "../lib/types";

const invoke = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...args: unknown[]) => invoke(...args) }));
vi.mock("@tauri-apps/api/event", () => ({ listen: () => Promise.resolve(() => {}) }));

const { SelectionPopup } = await import("./SelectionPopup");
const { CUT_CHECK_MS } = await import("../lib/useFitWindow");
const { SelectionButton } = await import("./SelectionButton");

const has: Card = { id: 0, type: "grammar", original: "has", replacement: "have", explanation: "Agreement", word: { before: "has", after: "have", start: 2, end: 5 }, options: null };
const an: Card = { id: 1, type: "grammar", original: "a", replacement: "an", explanation: "Article", word: { before: "a", after: "an", start: 6, end: 7 }, options: null };

function view(overrides: Partial<PopupView> = {}): PopupView {
  return {
    open: true,
    generation: 1,
    tab: "fix",
    upgrade: false,
    premium: true,
    stale: false,
    busy: false,
    note: null,
    fix: { state: "ready", value: { cards: [has, an], sure: 2 } },
    rewrite: { state: "empty" },
    translate: { state: "empty" },
    humanize: { state: "empty" },
    undo: null,
    selected: "has a apple",
    closeOnOutsideClick: false,
    ...overrides,
  };
}

beforeEach(() => invoke.mockReset().mockResolvedValue(undefined));
afterEach(cleanup);

describe("SelectionPopup → Fix", () => {
  it("shows the fixes in the selection, accepts one and all", async () => {
    render(<SelectionPopup view={view()} />);
    expect(screen.getByRole("tab", { name: "Fix" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByText("have")).toBeTruthy();
    // No feedback form in the popup: no "Wrong suggestion?".
    expect(screen.queryByText("Wrong suggestion?")).toBeNull();
    fireEvent.click(screen.getAllByText("Accept")[0]);
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("selection_accept", { id: 0, choice: null }));
    fireEvent.click(screen.getByText("Accept all 2"));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("selection_accept_all"));
    fireEvent.click(screen.getAllByText("Dismiss")[1]);
    expect(invoke).toHaveBeenCalledWith("selection_dismiss", { id: 1 });
  });

  it("says when there is nothing to fix, and while it checks", () => {
    render(<SelectionPopup view={view({ fix: { state: "ready", value: { cards: [], sure: 0 } } })} />);
    expect(screen.getByText("No mistakes in the selection.")).toBeTruthy();
    cleanup();
    render(<SelectionPopup view={view({ fix: { state: "loading", option: null } })} />);
    expect(screen.getByText("Checking the selection…")).toBeTruthy();
  });

  it("offers Try again when the model failed, and says why otherwise", () => {
    render(<SelectionPopup view={view({ fix: { state: "error", message: "Request failed. Please try again.", retry: true } })} />);
    fireEvent.click(screen.getByText("Try again"));
    expect(invoke).toHaveBeenCalledWith("selection_fix");
    cleanup();
    render(<SelectionPopup view={view({ fix: { state: "error", message: "Something went wrong. Select the text again.", retry: false } })} />);
    expect(screen.getByText("Something went wrong. Select the text again.")).toBeTruthy();
    expect(screen.queryByText("Try again")).toBeNull();
  });

  it("shows why an apply failed", async () => {
    invoke.mockImplementation((cmd: string) => (cmd === "selection_accept" ? Promise.reject("The text changed.") : Promise.resolve()));
    render(<SelectionPopup view={view()} />);
    fireEvent.click(screen.getAllByText("Accept")[0]);
    expect(await screen.findByText("The text changed.")).toBeTruthy();
  });
});

describe("SelectionPopup → tab rules", () => {
  it("switching tabs asks the core (which keeps every result)", () => {
    render(<SelectionPopup view={view()} />);
    fireEvent.click(screen.getByRole("tab", { name: "Translate, beta" }));
    expect(invoke).toHaveBeenCalledWith("selection_tab", { tab: "translate" });
  });

  it("out of date: says the text changed, offers Check again, applies nothing", () => {
    render(<SelectionPopup view={view({ stale: true })} />);
    expect(screen.getByText("The text changed.")).toBeTruthy();
    expect((screen.getAllByText("Accept")[0] as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByText("Accept all 2") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByText("Check again"));
    expect(invoke).toHaveBeenCalledWith("selection_fix");
  });

  it("after an apply the tab shows Applied and Undo", async () => {
    render(<SelectionPopup view={view({ fix: { state: "applied" }, undo: { tab: "fix", enabled: true, hint: null } })} />);
    expect(screen.getByText("Applied")).toBeTruthy();
    fireEvent.click(screen.getByText("Undo"));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("selection_undo"));
  });

  it("Undo is off with a hint once it can not put the text back", () => {
    render(<SelectionPopup view={view({ fix: { state: "applied" }, undo: { tab: "fix", enabled: false, hint: "Use Ctrl+Z in the app." } })} />);
    expect((screen.getByText("Undo") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Use Ctrl+Z in the app.")).toBeTruthy();
  });

  it("Undo shows only on the tab that applied", () => {
    render(<SelectionPopup view={view({ tab: "rewrite", undo: { tab: "fix", enabled: true, hint: null } })} />);
    expect(screen.queryByText("Undo")).toBeNull();
  });

  it("✕ closes", () => {
    render(<SelectionPopup view={view()} />);
    fireEvent.click(screen.getByLabelText("Close"));
    expect(invoke).toHaveBeenCalledWith("selection_close");
  });
});

describe("SelectionPopup → Rewrite, Translate, Humanize", () => {
  it("Rewrite has a Friendly chip that asks for the friendly style", async () => {
    render(<SelectionPopup view={view({ tab: "rewrite" })} />);
    fireEvent.click(screen.getByText("Friendly"));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("selection_run", { tab: "rewrite", option: "friendly", fresh: false }));
  });

  it("Rewrite runs on a chip, Replace puts the chosen version in, 3 more asks fresh", async () => {
    const v = view({ tab: "rewrite", rewrite: { state: "ready", value: { option: "formal", versions: ["I have an apple.", "I possess an apple."] } } });
    render(<SelectionPopup view={v} />);
    fireEvent.click(screen.getByText("Funny"));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("selection_run", { tab: "rewrite", option: "funny", fresh: false }));
    fireEvent.click(screen.getByText("I possess an apple."));
    fireEvent.click(screen.getByText("Replace"));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("selection_replace", { tab: "rewrite", index: 1 }));
    fireEvent.click(screen.getByText("3 more"));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("selection_run", { tab: "rewrite", option: "formal", fresh: true }));
  });

  it("shows the line breaks of a version from Word or Notepad (a lone CR)", () => {
    render(<SelectionPopup view={view({ tab: "rewrite", rewrite: { state: "ready", value: { option: "formal", versions: ["first line\rsecond line"] } } })} />);
    expect(document.querySelector(".version-text")?.textContent).toBe("first line\nsecond line");
  });

  it("Translate suggests English for Tibetan text and copies through the core", async () => {
    const v = view({ tab: "translate", selected: "བཀྲ་ཤིས", translate: { state: "empty" } });
    render(<SelectionPopup view={v} />);
    expect(screen.getByText("English").getAttribute("aria-pressed")).toBe("true");
    cleanup();
    render(<SelectionPopup view={view({ tab: "translate", translate: { state: "ready", value: { option: "tibetan", versions: ["ཀ་"] } } })} />);
    fireEvent.click(screen.getByText("Copy"));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("copy_text", { text: "ཀ་" }));
    expect(await screen.findByText("Copied.")).toBeTruthy();
  });

  it("Translate: the search filters by English and native name, and picking runs that language", async () => {
    render(<SelectionPopup view={view({ tab: "translate", selected: "hello", translate: { state: "empty" } })} />);
    // Chips: the suggested ones, Tibetan chosen for English text.
    expect(screen.getByText("Tibetan").getAttribute("aria-pressed")).toBe("true");
    const search = screen.getByPlaceholderText("Search 95 languages…");
    fireEvent.focus(search);
    // The window takes the keyboard while the field has focus.
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("set_keyboard", { window: "popup", on: true }));
    expect(within(screen.getByRole("listbox")).getAllByRole("option")).toHaveLength(95);
    fireEvent.change(search, { target: { value: "SWA" } });
    expect(within(screen.getByRole("listbox")).getAllByRole("option").map((o) => o.textContent)).toEqual(["SwahiliKiswahili"]);
    fireEvent.change(search, { target: { value: "ਪੰਜਾਬੀ" } });
    expect(within(screen.getByRole("listbox")).getByText("Punjabi")).toBeTruthy();
    fireEvent.change(search, { target: { value: "swa" } });
    fireEvent.click(within(screen.getByRole("listbox")).getByText("Swahili"));
    expect(invoke).toHaveBeenCalledWith("selection_run", { tab: "translate", option: "swahili", fresh: false });
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("Translate: a language picked from the list is shown as chosen, after the suggested chips", () => {
    render(<SelectionPopup view={view({ tab: "translate", translate: { state: "loading", option: "swahili" } })} />);
    const chips = within(screen.getByRole("group", { name: "Suggested languages" })).getAllByRole("button");
    expect(chips.map((c) => c.textContent)).toEqual(["English", "Tibetan", "Hindi", "Nepali", "Chinese", "French", "Spanish", "Swahili"]);
    expect(chips[7].getAttribute("aria-pressed")).toBe("true");
  });

  it("Translate: Tibetan names use the Tibetan font and right-to-left names read right to left", () => {
    render(<SelectionPopup view={view({ tab: "translate", translate: { state: "empty" } })} />);
    fireEvent.focus(screen.getByPlaceholderText("Search 95 languages…"));
    const list = screen.getByRole("listbox");
    expect(within(list).getByText("བོད་སྐད་").className).toContain("bo");
    expect(within(list).getByText("العربية").getAttribute("dir")).toBe("rtl");
  });

  it("Translate: Escape in the search clears it and gives the keyboard back, without closing the popup", async () => {
    render(<SelectionPopup view={view({ tab: "translate", translate: { state: "empty" } })} />);
    const search = screen.getByPlaceholderText("Search 95 languages…") as HTMLInputElement;
    search.focus();
    fireEvent.change(search, { target: { value: "fre" } });
    fireEvent.keyDown(search, { key: "Escape" });
    expect(search.value).toBe("");
    expect(screen.queryByRole("listbox")).toBeNull();
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("set_keyboard", { window: "popup", on: false }));
    expect(invoke).not.toHaveBeenCalledWith("selection_close");
  });

  it("Humanize runs on a voice chip; nothing runs while writing", () => {
    render(<SelectionPopup view={view({ tab: "humanize", humanize: { state: "loading", option: "natural" } })} />);
    expect(screen.getByText("Writing…")).toBeTruthy();
    expect((screen.getByText("Scholar") as HTMLButtonElement).disabled).toBe(true);
    cleanup();
    render(<SelectionPopup view={view({ tab: "humanize" })} />);
    fireEvent.click(screen.getByText("Scholar"));
    expect(invoke).toHaveBeenCalledWith("selection_run", { tab: "humanize", option: "scholar", fresh: false });
  });
});

describe("SelectionPopup → footer and window fit", () => {
  const rewriteReady = () => view({ tab: "rewrite", rewrite: { state: "ready", value: { option: "formal", versions: ["I have an apple.", "I possess an apple."] } } });

  /** jsdom lays nothing out: give each part of the panel a height (by its first class). */
  function mockHeights(heights: Record<string, number>) {
    return vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const height = heights[this.className.split(" ")[0]] ?? 0;
      return { height, width: 0, x: 0, y: 0, top: 0, left: 0, right: 0, bottom: height, toJSON: () => ({}) } as DOMRect;
    });
  }

  it("shows Replace, Copy and 3 more in the footer, not in the scrolling body", async () => {
    const { container } = render(<SelectionPopup view={rewriteReady()} />);
    const foot = container.querySelector(".panel-foot") as HTMLElement;
    await waitFor(() => expect(foot.querySelector(".version-actions")).not.toBeNull());
    expect(container.querySelector(".panel-body .version-actions")).toBeNull();
    expect(within(foot).getByText("Replace")).toBeTruthy();
    expect(within(foot).getByText("3 more")).toBeTruthy();
  });

  it("keeps the footer empty (so hidden) until there are results", () => {
    const { container } = render(<SelectionPopup view={view({ tab: "rewrite" })} />);
    expect(container.querySelector(".panel-foot")?.children.length).toBe(0);
  });

  it("fits the window again when something inside a tab changes without the popup rendering", async () => {
    const heights = { "panel-head": 40, "panel-body": 300, "panel-foot": 50 } as Record<string, number>;
    const spy = mockHeights(heights);
    try {
      const { container } = render(<SelectionPopup view={rewriteReady()} />);
      await waitFor(() => expect(invoke).toHaveBeenCalledWith("set_popup_height", { height: 2 + 40 + 300 + 6 + 50 + 12 }));
      // A version is chosen (state inside the tab): the body grows, the popup is not re-rendered.
      heights["panel-body"] = 420;
      container.querySelector(".panel-body")!.appendChild(document.createElement("p"));
      await waitFor(() => expect(invoke).toHaveBeenCalledWith("set_popup_height", { height: 2 + 40 + 420 + 6 + 50 + 12 }));
    } finally {
      spy.mockRestore();
    }
  });

  it("scrolls when the content is still cut off after the window took its height", () => {
    vi.useFakeTimers();
    try {
      const { container } = render(<SelectionPopup view={rewriteReady()} />);
      const panel = container.querySelector(".panel")!;
      const body = container.querySelector(".panel-body") as HTMLElement;
      // The measurement says it fits (jsdom lays nothing out) …
      expect(panel.classList.contains("fits")).toBe(true);
      // … but the window stayed too small: 200 px of content are cut off, and the scrollbar is hidden.
      Object.defineProperty(body, "scrollHeight", { configurable: true, value: 500 });
      Object.defineProperty(body, "clientHeight", { configurable: true, value: 300 });
      const sent = invoke.mock.calls.filter(([cmd]) => cmd === "set_popup_height").length;
      act(() => void vi.advanceTimersByTime(CUT_CHECK_MS + 10));
      expect(panel.classList.contains("fits")).toBe(false);
      expect(invoke.mock.calls.filter(([cmd]) => cmd === "set_popup_height").length).toBeGreaterThan(sent);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("SelectionPopup → Free and Starter", () => {
  it("shows the four tabs disabled, one message and See plans; sends nothing", () => {
    render(<SelectionPopup view={view({ upgrade: true, premium: false, fix: { state: "empty" } })} />);
    for (const name of ["Fix", "Rewrite, beta", "Translate, beta", "Humanize, beta"]) {
      const tab = screen.getByRole("tab", { name }) as HTMLButtonElement;
      expect(tab.disabled).toBe(true);
      fireEvent.click(tab);
    }
    expect(screen.getByText("Selection assist is part of Premium.")).toBeTruthy();
    expect(screen.queryByText("Checking the selection…")).toBeNull();
    fireEvent.click(screen.getByText("See plans"));
    expect(invoke).toHaveBeenCalledWith("open_link", { which: "pricing" });
    expect(invoke.mock.calls.map((c) => String(c[0])).filter((c) => c.startsWith("selection_"))).toEqual([]);
  });
});

describe("SelectionButton", () => {
  it("opens the popup; a crown for Free and Starter only", () => {
    render(<SelectionButton premium={true} />);
    expect(document.querySelector(".selbtn-crown")).toBeNull();
    fireEvent.click(screen.getByRole("button"));
    expect(invoke).toHaveBeenCalledWith("selection_open");
    cleanup();
    render(<SelectionButton premium={false} />);
    expect(document.querySelector(".selbtn-crown")).toBeTruthy();
    expect(screen.getByRole("button").getAttribute("aria-label")).toMatch(/Premium/);
    cleanup();
    // Plan not known yet: no crown (the server decides on the first request).
    render(<SelectionButton premium={null} />);
    expect(document.querySelector(".selbtn-crown")).toBeNull();
  });
});
