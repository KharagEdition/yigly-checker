import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { View } from "../lib/types";

const invoke = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...args: unknown[]) => invoke(...args) }));
vi.mock("@tauri-apps/api/event", () => ({ listen: () => Promise.resolve(() => {}) }));

const { CardWindow, CUT_CHECK_MS, fallbackNote } = await import("./CardWindow");

function view(overrides: Partial<View> = {}): View {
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
    focusIssue: null,
    autoCheck: false,
    ...overrides,
  };
}

beforeEach(() => invoke.mockReset().mockResolvedValue(undefined));
afterEach(cleanup);

describe("CardWindow", () => {
  it("Check again sends the text for a fresh check, with or without suggestions", async () => {
    const { rerender } = render(<CardWindow view={view()} />);
    fireEvent.click(screen.getByText("Check again"));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("recheck"));
    // No suggestions left (all accepted): still there, so the text can be checked afresh.
    rerender(<CardWindow view={view({ cards: [], count: 0 })} />);
    expect(screen.getByText("Check again")).toBeTruthy();
    // Auto-check off and nothing checked yet: Check again starts the first check.
    rerender(<CardWindow view={view({ cards: [], session: { ...view().session, status: "idle", checkedText: null, requestId: null } })} />);
    expect(screen.getByText("Check again")).toBeTruthy();
    expect(screen.queryByText("Report a problem with this check")).toBeNull();
  });

  it("Check again is hidden while checking, after an error (Try again instead) and with no text", () => {
    const { rerender } = render(<CardWindow view={view({ session: { ...view().session, status: "checking" } })} />);
    expect(screen.queryByText("Check again")).toBeNull();
    rerender(<CardWindow view={view({ cards: [], session: { ...view().session, status: "error", error: "Something went wrong. Try again." } })} />);
    expect(screen.queryByText("Check again")).toBeNull();
    expect(screen.getByText("Try again")).toBeTruthy();
    rerender(<CardWindow view={view({ cards: [], session: { ...view().session, status: "idle", text: "  " } })} />);
    expect(screen.queryByText("Check again")).toBeNull();
  });

  it("shows each suggestion and accepts one", async () => {
    render(<CardWindow view={view()} />);
    expect(screen.getByText("2 suggestions")).toBeTruthy();
    expect(screen.getByText("have")).toBeTruthy();
    fireEvent.click(screen.getAllByText("Accept")[0]);
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("accept", { id: 0, choice: null }));
  });

  it("Rewrite tab: picks a style, shows the versions, uses the chosen one", async () => {
    invoke.mockImplementation((cmd: string) =>
      cmd === "rewrite" ? Promise.resolve({ versions: ["I have an apple.", "I've got an apple."], requestId: "r", source: "I has a apple" }) : Promise.resolve(),
    );
    render(<CardWindow view={view()} />);
    fireEvent.click(screen.getByRole("tab", { name: "Rewrite, beta" }));
    fireEvent.click(screen.getByText("Formal"));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("rewrite", { tone: "formal", fresh: false }));
    fireEvent.click(await screen.findByText("I've got an apple."));
    // One chosen version at a time (the CSS shows it in full and the others as 2-line previews).
    const versions = screen.getAllByRole("radio");
    expect(versions.map((r) => r.getAttribute("aria-checked"))).toEqual(["false", "true"]);
    fireEvent.click(screen.getByText("Use this"));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("use_version", { text: "I've got an apple.", source: "I has a apple" }));
    fireEvent.click(screen.getByText("3 more"));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("rewrite", { tone: "formal", fresh: true }));
  });

  it("Use this says so when the text changed since the versions were made", async () => {
    invoke.mockImplementation((cmd: string) =>
      cmd === "humanize"
        ? Promise.resolve({ versions: ["I have an apple."], requestId: "h", source: "I has a apple" })
        : cmd === "use_version"
          ? Promise.reject("Your text changed — rewrite again.")
          : Promise.resolve(),
    );
    render(<CardWindow view={view()} />);
    fireEvent.click(screen.getByRole("tab", { name: "Humanize, beta" }));
    fireEvent.click(screen.getByText("Humanize", { selector: "button.btn" }));
    fireEvent.click(await screen.findByText("Use this"));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("use_version", { text: "I have an apple.", source: "I has a apple" }));
    expect(await screen.findByText("Your text changed — rewrite again.")).toBeTruthy();
  });

  it("Translate tab: English text goes to Tibetan by default", async () => {
    invoke.mockImplementation((cmd: string) => (cmd === "translate" ? Promise.resolve({ versions: ["ང་ལ་ཀུ་ཤུ་གཅིག་ཡོད།"], requestId: "t" }) : Promise.resolve()));
    render(<CardWindow view={view()} />);
    fireEvent.click(screen.getByRole("tab", { name: "Translate, beta" }));
    fireEvent.click(screen.getByText("Translate", { selector: "button.btn" }));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("translate", { source: "auto", target: "tibetan" }));
    expect(await screen.findByText("ང་ལ་ཀུ་ཤུ་གཅིག་ཡོད།")).toBeTruthy();
  });

  it("Translate tab: a language from the search translates at once and stays chosen", async () => {
    invoke.mockImplementation((cmd: string) => (cmd === "translate" ? Promise.resolve({ versions: ["Habari"], requestId: "t" }) : Promise.resolve()));
    render(<CardWindow view={view()} />);
    fireEvent.click(screen.getByRole("tab", { name: "Translate, beta" }));
    const search = screen.getByPlaceholderText("Search 95 languages…");
    fireEvent.focus(search);
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("set_keyboard", { window: "card", on: true }));
    fireEvent.change(search, { target: { value: "kiswa" } });
    fireEvent.click(screen.getByRole("option", { name: /Swahili/ }));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("translate", { source: "auto", target: "swahili" }));
    expect(await screen.findByText("Habari")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Swahili" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("Humanize tab: shows why it failed", async () => {
    invoke.mockImplementation((cmd: string) => (cmd === "humanize" ? Promise.reject("Out of words for today") : Promise.resolve()));
    render(<CardWindow view={view()} />);
    fireEvent.click(screen.getByRole("tab", { name: "Humanize, beta" }));
    fireEvent.click(screen.getByText("Storyteller"));
    fireEvent.click(screen.getByText("Humanize", { selector: "button.btn" }));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("humanize", { voice: "storyteller" }));
    expect(await screen.findByText("Out of words for today")).toBeTruthy();
  });

  it("a hovered word's card shows only that fix and can open the rest", async () => {
    render(<CardWindow view={view({ focusIssue: 1 })} />);
    expect(screen.getByText("an")).toBeTruthy();
    expect(screen.queryByText("have")).toBeNull();
    expect(screen.queryByRole("tab")).toBeNull();
    fireEvent.click(screen.getByText("Accept"));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("accept", { id: 1, choice: null }));
    fireEvent.click(screen.getByText("See all 2 suggestions"));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("show_all_suggestions"));
  });

  it("a hovered word's card closes when its fix is gone", async () => {
    render(<CardWindow view={view({ focusIssue: 7 })} />);
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("close_card"));
  });

  it("says when the AI check is unavailable and the basic fixes are shown", () => {
    // H1: the AI was down; the fixes on screen are the rules' (this device's or the server's).
    const session = { ...view().session, status: "idle" as const, checkedText: null, fallback: true };
    const { rerender } = render(<CardWindow view={view({ session })} />);
    expect(screen.getByText("AI check unavailable — showing basic fixes.")).toBeTruthy();
    expect(screen.getByText("have")).toBeTruthy();
    expect(screen.queryByText(/Type a little more/)).toBeNull();
    rerender(<CardWindow view={view()} />);
    expect(screen.queryByText(/AI check unavailable/)).toBeNull();
  });

  it("past Premium's fair-use limit the note says when AI is back", () => {
    const aiBackAt = "2026-11-30T18:40:00.000Z";
    const time = new Date(aiBackAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const session = { ...view().session, status: "idle" as const, checkedText: null, fallback: true, aiBackAt };
    render(<CardWindow view={view({ session })} />);
    expect(screen.getByText(`Fair-use limit for AI reached — basic fixes until ${time}.`)).toBeTruthy();
    expect(screen.queryByText(/AI check unavailable/)).toBeNull();
    expect(fallbackNote("not a date")).toBe("AI check unavailable — showing basic fixes.");
  });

  it("marks the instant rules' fixes as Basic check, and only those", () => {
    // Without the mark the rule fixes looked exactly like the AI's, so the instant check seemed off.
    const [ai, rule] = view().cards;
    render(<CardWindow view={view({ cards: [ai, { ...rule, basic: true }] })} />);
    expect(screen.getAllByText("Basic check")).toHaveLength(1);
    const ruleCard = screen.getByText("an").closest("article")!;
    expect(ruleCard.textContent).toContain("Basic check");
    expect(screen.getByText("have").closest("article")!.textContent).not.toContain("Basic check");
  });

  it("shows the instant (rules) fixes at once, before any AI check, with their count", () => {
    // The owner's report: with auto-check off the card said "Type a little more, then click the
    // pill to check." over the rules' fixes, and the header gave no count.
    const session = { ...view().session, status: "idle" as const, checkedText: null, checkedPart: null, requestId: null };
    const cards = view().cards.map((c) => ({ ...c, basic: true }));
    render(<CardWindow view={view({ session, cards })} />);
    expect(screen.getByText("2 suggestions")).toBeTruthy();
    expect(screen.getByText("have")).toBeTruthy();
    expect(screen.queryByText(/Type a little more/)).toBeNull();
  });

  it("says how to check again: by the pill, or as you type when that is on", () => {
    const none = { cards: [], count: 0, pill: "all_good" as const };
    const { rerender } = render(<CardWindow view={view(none)} />);
    expect(screen.getByText(/click the pill to check again/)).toBeTruthy();
    expect(screen.queryByText(/checks as you go/)).toBeNull();
    rerender(<CardWindow view={view({ ...none, autoCheck: true })} />);
    expect(screen.getByText(/Yigly checks as you go/)).toBeTruthy();
  });

  it("Copy goes through the core (the card never has focus)", async () => {
    invoke.mockImplementation((cmd: string) =>
      cmd === "humanize" ? Promise.resolve({ versions: ["I have an apple."], requestId: "h" }) : Promise.resolve(),
    );
    render(<CardWindow view={view()} />);
    fireEvent.click(screen.getByRole("tab", { name: "Humanize, beta" }));
    fireEvent.click(screen.getByText("Humanize", { selector: "button.btn" }));
    fireEvent.click(await screen.findByText("Copy"));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("copy_text", { text: "I have an apple." }));
    expect(await screen.findByText("Copied.")).toBeTruthy();
  });

  it("Escape closes the feedback form (the only time the card has the keyboard)", async () => {
    render(<CardWindow view={view()} />);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(invoke).not.toHaveBeenCalledWith("close_card");
    fireEvent.click(screen.getByLabelText("Bad result"));
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("send_feedback", { payload: expect.objectContaining({ rating: "down" }) }));
    expect(screen.queryByText("What went wrong?")).toBeNull();
  });

  it("a possible issue offers its options and Keep, and is left out of Accept all", async () => {
    // DSK-A-17: possible issues were dropped; now shown like on the website.
    const possible = {
      id: 2,
      type: "grammar" as const,
      original: "ཁོ་ཚོས",
      replacement: "ཁོ་ཚོ",
      explanation: "Maybe no agentive here.",
      word: { before: "ཁོ་ཚོས", after: "ཁོ་ཚོ", start: 14, end: 20 },
      options: ["ཁོ་ཚོ", "ཁོང་ཚོས"],
    };
    render(<CardWindow view={view({ cards: [...view().cards, possible] })} />);
    expect(screen.getByText("Possible issue")).toBeTruthy();
    expect(screen.getByText("Accept all 2")).toBeTruthy();
    fireEvent.click(screen.getByText("ཁོང་ཚོས"));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("accept", { id: 2, choice: "ཁོང་ཚོས" }));
    fireEvent.click(screen.getByText("Keep as is"));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("dismiss", { id: 2 }));
  });

  it("accepts all", async () => {
    render(<CardWindow view={view()} />);
    fireEvent.click(screen.getByText("Accept all 2"));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("accept_all"));
  });

  it("shows why a write failed", async () => {
    invoke.mockImplementation((cmd: string) => (cmd === "accept" ? Promise.reject("The text changed. Check again.") : Promise.resolve()));
    render(<CardWindow view={view()} />);
    fireEvent.click(screen.getAllByText("Accept")[0]);
    expect(await screen.findByText("The text changed. Check again.")).toBeTruthy();
  });

  it("thumbs up says what it sends, then sends only the checked part", async () => {
    // DSK-A-6: a long document is checked around the caret; 👍 must not send the whole field.
    const long = view({ session: { ...view().session, text: "Private notes…\nI has a apple", checkedPart: "I has a apple" } });
    render(<CardWindow view={long} />);
    fireEvent.click(screen.getByLabelText("Good result"));
    expect(screen.getByText(/will be sent to the Yigly team/)).toBeTruthy();
    expect(invoke).not.toHaveBeenCalledWith("send_feedback", expect.anything());
    fireEvent.click(screen.getByText("Send 👍"));
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith("send_feedback", { payload: expect.objectContaining({ rating: "up", requestId: "req-1", inputText: "I has a apple" }) }),
    );
  });

  it("thumbs up can be cancelled without sending", () => {
    render(<CardWindow view={view()} />);
    fireEvent.click(screen.getByLabelText("Good result"));
    fireEvent.click(screen.getByText("Cancel"));
    expect(invoke).not.toHaveBeenCalledWith("send_feedback", expect.anything());
  });

  it("closing the thumbs-down form still sends the bare thumbs down", async () => {
    render(<CardWindow view={view()} />);
    fireEvent.click(screen.getByLabelText("Bad result"));
    expect(screen.getByText("What went wrong?")).toBeTruthy();
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("set_card_focusable", { focusable: true }));
    fireEvent.click(screen.getByText("Cancel"));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("send_feedback", { payload: expect.objectContaining({ rating: "down" }) }));
  });

  it("reports a problem with the check, with every suggestion", async () => {
    invoke.mockImplementation((cmd: string) =>
      cmd === "suggestion_report" ? Promise.resolve([{ original: "has", replacement: "have", type: "grammar", status: "pending" }]) : Promise.resolve(null),
    );
    render(<CardWindow view={view()} />);
    fireEvent.click(screen.getByText("Report a problem with this check"));
    const send = screen.getByText("Send") as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    fireEvent.change(screen.getByPlaceholderText("Tell us what went wrong"), { target: { value: "Missed a mistake" } });
    fireEvent.click(screen.getByText("Send"));
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith("send_feedback", {
        payload: expect.objectContaining({ comment: "Missed a mistake", suggestions: [expect.objectContaining({ status: "pending" })] }),
      }),
    );
    expect(await screen.findByText("Thanks — we got your feedback.")).toBeTruthy();
  });

  it("sizes its window to the content", async () => {
    // jsdom lays nothing out: give the head, tabs, body (its natural height) and foot a height each.
    const heights = { "panel-head": 40, tabs: 30, "panel-body": 300, "panel-foot": 50 } as Record<string, number>;
    const spy = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const height = heights[this.className.split(" ")[0]] ?? 0;
      return { height, width: 0, x: 0, y: 0, top: 0, left: 0, right: 0, bottom: height, toJSON: () => ({}) } as DOMRect;
    });
    try {
      const { container } = render(<CardWindow view={view()} />);
      await waitFor(() => expect(invoke).toHaveBeenCalledWith("set_card_height", { height: 40 + 30 + 300 + 6 + 50 + 2 + 12 }));
      // It fits, so the body never shows a scrollbar (not even while the window is resizing).
      expect(container.querySelector(".panel")?.classList.contains("fits")).toBe(true);
    } finally {
      spy.mockRestore();
    }
  });

  it("grows a word's card to the whole feedback form, and back", async () => {
    // The bug: the form sat outside the measured body, so the small word's card never grew and
    // the form scrolled inside about 100 px.
    const heights = { "panel-head": 40, "panel-body": 300, "panel-foot": 30 } as Record<string, number>;
    const spy = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const height = heights[this.className.split(" ")[0]] ?? 0;
      return { height, width: 0, x: 0, y: 0, top: 0, left: 0, right: 0, bottom: height, toJSON: () => ({}) } as DOMRect;
    });
    try {
      const { container } = render(<CardWindow view={view({ focusIssue: 1 })} />);
      fireEvent.click(screen.getByText("Wrong suggestion?"));
      expect(screen.getByRole("dialog", { name: "What went wrong?" }).closest(".panel-body")).toBeTruthy();
      invoke.mockClear();
      heights["panel-body"] = 420;
      fireEvent.change(container.querySelector("textarea")!, { target: { value: "x" } });
      await waitFor(() => expect(invoke).toHaveBeenCalledWith("set_card_height", { height: 40 + 420 + 6 + 2 + 12 }));
      expect(container.querySelector(".panel")?.classList.contains("fits")).toBe(true);
      heights["panel-body"] = 100;
      fireEvent.click(screen.getByText("Cancel"));
      await waitFor(() => expect(invoke).toHaveBeenCalledWith("set_card_height", { height: 100 + 6 + 30 + 2 + 12 }));
    } finally {
      spy.mockRestore();
    }
  });

  it("lets the body scroll only when the card is at its tallest", async () => {
    const heights = { "panel-head": 40, tabs: 30, "panel-body": 900, "panel-foot": 50 } as Record<string, number>;
    const spy = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const height = heights[this.className.split(" ")[0]] ?? 0;
      return { height, width: 0, x: 0, y: 0, top: 0, left: 0, right: 0, bottom: height, toJSON: () => ({}) } as DOMRect;
    });
    try {
      const { container } = render(<CardWindow view={view()} />);
      await waitFor(() => expect(invoke).toHaveBeenCalledWith("set_card_height", expect.anything()));
      expect(container.querySelector(".panel")?.classList.contains("fits")).toBe(false);
    } finally {
      spy.mockRestore();
    }
  });

  it("scrolls when the content is still cut off after the window took its size", () => {
    vi.useFakeTimers();
    try {
      const { container, rerender } = render(<CardWindow view={view()} />);
      const panel = container.querySelector(".panel")!;
      const body = container.querySelector(".panel-body") as HTMLElement;
      // The measurement says it fits (jsdom lays nothing out) …
      expect(panel.classList.contains("fits")).toBe(true);
      // … but the window stayed too small: 200 px of content are cut off.
      Object.defineProperty(body, "scrollHeight", { configurable: true, value: 500 });
      Object.defineProperty(body, "clientHeight", { configurable: true, value: 300 });
      const sent = invoke.mock.calls.filter(([cmd]) => cmd === "set_card_height").length;
      act(() => void vi.advanceTimersByTime(CUT_CHECK_MS + 10));
      expect(panel.classList.contains("fits")).toBe(false);
      // The height is sent again, in case the window never got it.
      expect(invoke.mock.calls.filter(([cmd]) => cmd === "set_card_height").length).toBeGreaterThan(sent);
      // It stays scrollable at that height: no flicker on the next render.
      rerender(<CardWindow view={view()} />);
      expect(panel.classList.contains("fits")).toBe(false);
      act(() => void vi.advanceTimersByTime(CUT_CHECK_MS + 10));
      expect(panel.classList.contains("fits")).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps the scrollbar away when nothing is cut off", () => {
    vi.useFakeTimers();
    try {
      const { container } = render(<CardWindow view={view()} />);
      act(() => void vi.advanceTimersByTime(CUT_CHECK_MS + 10));
      expect(container.querySelector(".panel")?.classList.contains("fits")).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows a tool's result buttons in the footer, below the scrolling body", async () => {
    invoke.mockImplementation((cmd: string) => (cmd === "rewrite" ? Promise.resolve({ versions: ["I have an apple.", "I've got an apple."], requestId: "r" }) : Promise.resolve()));
    const { container } = render(<CardWindow view={view()} />);
    fireEvent.click(screen.getByRole("tab", { name: "Rewrite, beta" }));
    // Nothing to apply yet: the footer is empty (so hidden).
    expect(container.querySelector(".panel-foot")?.children.length).toBe(0);
    fireEvent.click(screen.getByText("Formal"));
    const foot = container.querySelector(".panel-foot") as HTMLElement;
    await waitFor(() => expect(foot.querySelector(".version-actions")).not.toBeNull());
    expect(container.querySelector(".panel-body .version-actions")).toBeNull();
    expect(foot.textContent).toContain("Use this");
    expect(foot.textContent).toContain("3 more");
  });

  it("asks a signed-out user to sign in", () => {
    render(<CardWindow view={view({ signedIn: false, cards: [], session: { ...view().session, status: "idle" } })} />);
    fireEvent.click(screen.getByText("Sign in"));
    expect(invoke).toHaveBeenCalledWith("open_settings");
  });
  it("keeps its tab while focus is outside the field, and starts on Review in another app", () => {
    const { rerender } = render(<CardWindow view={view()} />);
    fireEvent.click(screen.getByRole("tab", { name: "Rewrite, beta" }));
    rerender(<CardWindow view={view({ app: null })} />);
    rerender(<CardWindow view={view()} />);
    expect(screen.getByRole("tab", { name: "Rewrite, beta" }).getAttribute("aria-selected")).toBe("true");
    rerender(<CardWindow view={view({ app: { id: "chrome.exe", title: "Chrome" } })} />);
    expect(screen.getByRole("tab", { name: "Review" }).getAttribute("aria-selected")).toBe("true");
  });
});

describe("CardWindow → personal dictionary", () => {
  const samye = (o: Partial<View["cards"][number]> = {}) => ({
    id: 5,
    type: "spelling" as const,
    original: "Samye",
    replacement: "Same",
    explanation: "Spelling",
    word: { before: "Samye", after: "Same", start: 0, end: 5 },
    options: null,
    dictionaryWord: "Samye",
    offerAdd: false,
    ...o,
  });

  it("adds the card's word, says so, and Undo takes it out again", async () => {
    invoke.mockImplementation((cmd: string) => Promise.resolve(cmd === "dictionary_add" ? "Samye" : undefined));
    render(<CardWindow view={view({ cards: [samye()] })} />);
    fireEvent.click(screen.getByRole("button", { name: "Add Samye to your dictionary" }));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("dictionary_add", { word: "Samye" }));
    expect(await screen.findByText(/to your dictionary ·/)).toBeTruthy();
    fireEvent.click(screen.getByText("Undo"));
    expect(invoke).toHaveBeenCalledWith("dictionary_remove", { word: "Samye" });
    expect(screen.queryByText(/to your dictionary ·/)).toBeNull();
  });

  it("offers no dictionary action on a card that is not one word", () => {
    render(<CardWindow view={view()} />);
    expect(screen.queryByText("Add to dictionary")).toBeNull();
  });

  it("says why a word can't be added (the list is full, at the account's limit)", async () => {
    invoke.mockImplementation((cmd: string) => (cmd === "dictionary_add" ? Promise.reject("list_full:5000") : Promise.resolve()));
    render(<CardWindow view={view({ cards: [samye()] })} />);
    fireEvent.click(screen.getByText("Add to dictionary"));
    expect(await screen.findByText("Your dictionary is full (5,000 words on your plan). Remove a word to add another.")).toBeTruthy();
  });

  it("asks about a word the user keeps dismissing: Add, Not now, Never", async () => {
    invoke.mockImplementation((cmd: string, args?: { answer?: string }) => Promise.resolve(cmd === "dictionary_offer_answer" && args?.answer === "add" ? "Samye" : null));
    render(<CardWindow view={view({ cards: [samye({ offerAdd: true })] })} />);
    expect(screen.getByText(/You often keep/)).toBeTruthy();
    expect(screen.queryByText("Add to dictionary")).toBeNull();
    fireEvent.click(screen.getByText("Not now"));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("dictionary_offer_answer", { word: "Samye", answer: "not_now" }));
    fireEvent.click(screen.getByText("Never for this word"));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("dictionary_offer_answer", { word: "Samye", answer: "never" }));
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("dictionary_offer_answer", { word: "Samye", answer: "add" }));
    expect(await screen.findByText(/to your dictionary ·/)).toBeTruthy();
  });

  it("counts Wrong suggestion as keeping the word, and opens the form", async () => {
    render(<CardWindow view={view({ cards: [samye()] })} />);
    fireEvent.click(screen.getByText("Wrong suggestion?"));
    expect(invoke).toHaveBeenCalledWith("wrong_suggestion", { id: 5 });
  });

  it("a word's card says the word was added, with Undo, after its fix went", async () => {
    // The bug: the word's card closed as soon as its fix went, so nothing said the word was added.
    invoke.mockImplementation((cmd: string) => Promise.resolve(cmd === "dictionary_add" ? "Samye" : undefined));
    const { rerender } = render(<CardWindow view={view({ cards: [samye(), view().cards[0]], focusIssue: 5 })} />);
    fireEvent.click(screen.getByRole("button", { name: "Add Samye to your dictionary" }));
    // The core keeps the card open without a fix in focus (the fix is gone).
    rerender(<CardWindow view={view({ cards: [view().cards[0]], focusIssue: null })} />);
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("dictionary_add", { word: "Samye" }));
    expect((await screen.findByRole("status")).textContent).toBe("Added “Samye” to your dictionary · Undo");
    // Still the small card: not the whole list.
    expect(screen.queryByText("have")).toBeNull();
    expect(screen.queryByRole("tab")).toBeNull();
    fireEvent.click(screen.getByText("Undo"));
    expect(invoke).toHaveBeenCalledWith("dictionary_remove", { word: "Samye" });
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("close_card"));
  });

  it("a word's card can go on to the rest after adding its word", async () => {
    invoke.mockImplementation((cmd: string) => Promise.resolve(cmd === "dictionary_add" ? "Samye" : undefined));
    const { rerender } = render(<CardWindow view={view({ cards: [samye(), view().cards[0]], focusIssue: 5 })} />);
    fireEvent.click(screen.getByRole("button", { name: "Add Samye to your dictionary" }));
    rerender(<CardWindow view={view({ cards: [view().cards[0]], focusIssue: null })} />);
    await screen.findByRole("status");
    fireEvent.click(screen.getByText("Open Yigly"));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("show_all_suggestions"));
    expect(screen.getByText("have")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("Added “Samye”");
  });

  it("shows the added word outside the scrolling list, so it is seen when the list is scrolled", async () => {
    invoke.mockImplementation((cmd: string) => Promise.resolve(cmd === "dictionary_add" ? "Samye" : undefined));
    const { container } = render(<CardWindow view={view({ cards: [samye()] })} />);
    fireEvent.click(screen.getByText("Add to dictionary"));
    const status = await screen.findByRole("status");
    expect(container.querySelector(".panel-body")?.contains(status)).toBe(false);
    expect(status.closest(".panel")).toBeTruthy();
  });

  it("a word's card that fails to add its word says why and keeps the fix", async () => {
    invoke.mockImplementation((cmd: string) => (cmd === "dictionary_add" ? Promise.reject("list_full:5000") : Promise.resolve()));
    render(<CardWindow view={view({ cards: [samye()], focusIssue: 5 })} />);
    fireEvent.click(screen.getByText("Add to dictionary"));
    expect(await screen.findByText(/Your dictionary is full/)).toBeTruthy();
    expect(screen.getByText("Same")).toBeTruthy();
  });

  it("shows a Tibetan word in the Tibetan font", () => {
    const { container } = render(<CardWindow view={view({ cards: [samye({ original: "བསམ་ཡས", dictionaryWord: "བསམ་ཡས", offerAdd: true, word: { before: "བསམ་ཡས", after: "བསམ་ཡེ", start: 0, end: 6 } })] })} />);
    expect(container.querySelector(".offer b.bo")?.textContent).toBe("བསམ་ཡས");
  });
});

describe("CardWindow in the app's language", () => {
  it("switches between English and Tibetan at once, without reopening", async () => {
    const { LocaleProvider } = await import("../lib/i18n");
    const { rerender } = render(
      <LocaleProvider locale="en">
        <CardWindow view={view()} />
      </LocaleProvider>,
    );
    expect(screen.getByText("2 suggestions")).toBeTruthy();
    expect(screen.getAllByText("Accept").length).toBe(2);
    rerender(
      <LocaleProvider locale="bo">
        <CardWindow view={view()} />
      </LocaleProvider>,
    );
    expect(screen.getByText("གྲོས་འགོ་ ༢")).toBeTruthy();
    expect(screen.getAllByText("དང་ལེན།").length).toBe(2);
    expect(screen.getByRole("tab", { name: "བསྐྱར་འབྲི། ཚོད་ལྟའི་པར་གཞི།" })).toBeTruthy();
    expect(screen.getByText("ཡང་བསྐྱར་ཞིབ་བཤེར།")).toBeTruthy();
    expect(screen.queryByText("Check again")).toBeNull();
    expect(screen.queryByText("Accept")).toBeNull();
    expect(screen.queryByText("Wrong suggestion?")).toBeNull();
    // No English UI sentence is left (the explanations come from the server, in the text's language).
    const english = (document.body.textContent ?? "").match(/[A-Za-z]{3,}(?: [A-Za-z]{2,})+/g) ?? [];
    expect(english).toEqual([]);
    // The user's own words stay as they are.
    expect(screen.getByText("have")).toBeTruthy();
  });

  it("offers See plans when the plan's limit is reached, and says it in Tibetan", async () => {
    const { LocaleProvider } = await import("../lib/i18n");
    const s = view().session;
    const limited = view({ cards: [], session: { ...s, status: "error", error: "Out of words", errorCode: "WORD_LIMIT_REACHED", planLimit: true } });
    render(
      <LocaleProvider locale="bo">
        <CardWindow view={limited} />
      </LocaleProvider>,
    );
    expect(screen.queryByText("Out of words")).toBeNull();
    fireEvent.click(screen.getByText("འཆར་གཞི་ལ་ལྟ།"));
    expect(invoke).toHaveBeenCalledWith("open_link", { which: "pricing" });
  });
});
