// The selection popup as drawn (overlay/SelectionPopup.tsx): the upgrade view for Free and Starter,
// the button's crown, the out-of-date view, and that a press inside never moves the page's focus.
import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "preact";
import type { AssistActions, AssistPopupView, AssistView } from "../../../src/content/assist";
import { emptyTool } from "../../../src/overlay/Tools";
import { SelectionLayer } from "../../../src/overlay/SelectionPopup";

let host: HTMLElement;
afterEach(() => {
  render(null, host);
  host.remove();
});

const actions = (): AssistActions => ({
  buttonClick: vi.fn(),
  close: vi.fn(),
  setTab: vi.fn(),
  accept: vi.fn(),
  dismiss: vi.fn(),
  acceptAll: vi.fn(),
  undo: vi.fn(),
  recheck: vi.fn(),
  retry: vi.fn(),
  plans: vi.fn(),
  signIn: vi.fn(),
  run: vi.fn(),
  choose: vi.fn(),
  use: vi.fn(),
  copy: vi.fn(),
});

function popup(over: Partial<AssistPopupView> = {}): AssistPopupView {
  const tool = { ...emptyTool(), applied: false };
  return {
    at: { x: 10, y: 10 },
    tab: "fix",
    upgrade: false,
    signedOut: false,
    stale: false,
    busy: false,
    canUndo: false,
    note: null,
    fix: { status: "done", cards: [], error: null, retry: false, planLimit: false, applied: false },
    tools: { rewrite: tool, translate: tool, humanize: tool },
    ...over,
  };
}

function draw(v: AssistView, a = actions()) {
  host = document.createElement("div");
  document.body.appendChild(host);
  render(<SelectionLayer v={v} a={a} />, host);
  return a;
}

describe("SelectionLayer", () => {
  it("the upgrade view: four tab names, disabled; one message; See plans", () => {
    const a = draw({ button: null, highlight: [], popup: popup({ upgrade: true }) });
    const tabs = Array.from(host.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    // The tab's own name (the AI tabs also carry a "Beta" pill: tests/unit/overlay/beta.test.tsx).
    expect(tabs.map((t) => t.firstChild!.textContent)).toEqual(["Fix", "Rewrite", "Translate", "Humanize"]);
    expect(tabs.every((t) => t.disabled)).toBe(true);
    expect(host.textContent).toContain("Selection assist is part of Premium.");
    const plans = Array.from(host.querySelectorAll("button")).find((b) => b.textContent === "See plans")!;
    plans.click();
    expect(a.plans).toHaveBeenCalledTimes(1);
  });

  it("the button carries a crown for Free and Starter", () => {
    draw({ button: { at: { x: 5, y: 5 }, crown: true }, highlight: [], popup: null });
    expect(host.querySelector(".sel-btn.crown .sel-crown")).not.toBeNull();
    expect(host.querySelector(".sel-btn")!.getAttribute("aria-label")).toContain("Premium");
  });

  it("no mistakes, and the out-of-date view with Check again", () => {
    const a = draw({ button: null, highlight: [{ left: 1, top: 2, width: 3, height: 4 }], popup: popup({ stale: true }) });
    expect(host.textContent).toContain("No mistakes in the selection.");
    expect(host.textContent).toContain("The text changed.");
    expect(host.querySelectorAll(".sel-hl")).toHaveLength(1);
    Array.from(host.querySelectorAll("button")).find((b) => b.textContent === "Check again")!.click();
    expect(a.recheck).toHaveBeenCalledTimes(1);
  });

  it("Humanize shows the four voices and Replace", () => {
    const tool = { ...emptyTool("natural"), versions: ["A human version"], applied: false };
    const a = draw({ button: null, highlight: [], popup: popup({ tab: "humanize", tools: { rewrite: tool, translate: tool, humanize: tool } }) });
    const chips = Array.from(host.querySelectorAll(".chip-btn")).map((b) => b.textContent);
    expect(chips).toEqual(["Natural", "Scholar", "Storyteller", "Concise"]);
    Array.from(host.querySelectorAll("button")).find((b) => b.textContent === "Replace")!.click();
    expect(a.use).toHaveBeenCalledWith("humanize", expect.anything());
  });

  it("Undo shows on the tab whose step is on top of the stack, also when its result was cleared (regression)", () => {
    const a = draw({ button: null, highlight: [], popup: popup({ canUndo: true, fix: { status: "loading", cards: [], error: null, retry: false, planLimit: false, applied: false } }) });
    expect(host.textContent).not.toContain("Applied.");
    Array.from(host.querySelectorAll("button")).find((b) => b.textContent === "Undo")!.click();
    expect(a.undo).toHaveBeenCalledTimes(1);
  });

  it("a press inside the popup or on the button keeps the page's focus and selection (rule 7)", () => {
    draw({ button: { at: { x: 5, y: 5 }, crown: false }, highlight: [], popup: popup() });
    for (const el of [host.querySelector(".sel-pop")!, host.querySelector(".sel-btn")!]) {
      const down = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
      el.dispatchEvent(down);
      expect(down.defaultPrevented).toBe(true);
    }
  });
});
