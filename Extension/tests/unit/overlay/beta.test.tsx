// "Beta" on the AI features still being improved (overlay/Beta.tsx): Rewrite, Translate and Humanize
// say "…, beta" to screen readers and show the pill before their intro line; the grammar check (Review
// in the card, Fix in the selection popup) does not. The tabs themselves stay as they were (no pill
// inside: the header must not grow). Where translation languages are listed: "95 languages · Beta".
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, type ComponentChild } from "preact";
import { act } from "preact/test-utils";
import type { AssistActions, AssistPopupView } from "../../../src/content/assist";
import { setLang } from "../../../src/i18n";
import { bo } from "../../../src/i18n/bo";
import { isBeta } from "../../../src/overlay/Beta";
import { LanguagePicker } from "../../../src/overlay/LanguagePicker";
import { SelectionLayer } from "../../../src/overlay/SelectionPopup";
import { OVERLAY_CSS } from "../../../src/overlay/css";
import { emptyTool, HumanizePanel, RewritePanel, Tabs, TranslatePanel, type PanelActions } from "../../../src/overlay/Tools";
import { Options } from "../../../src/ui/Options";
import { memoryStorage } from "../helpers/settings";

let host: HTMLElement | null = null;
afterEach(() => {
  if (host) {
    render(null, host);
    host.remove();
    host = null;
  }
  setLang("en");
});

function draw(node: ComponentChild) {
  host = document.createElement("div");
  document.body.appendChild(host);
  render(node, host);
}

/** Each tab: the text it shows, and the name a screen reader hears (null: the text itself). */
const tabs = () =>
  Array.from(host!.querySelectorAll<HTMLButtonElement>('[role="tab"]')).map((b) => ({ text: b.textContent, label: b.getAttribute("aria-label") }));

/** The text of every Beta pill drawn. */
const pills = () => Array.from(host!.querySelectorAll(".beta")).map((p) => p.textContent);

const noop = vi.fn();
const assistActions = (): AssistActions => ({
  buttonClick: noop, close: noop, setTab: noop, accept: noop, dismiss: noop, acceptAll: noop, undo: noop,
  recheck: noop, retry: noop, plans: noop, signIn: noop, run: noop, choose: noop, use: noop, copy: noop,
});
const assistPopup = (over: Partial<AssistPopupView> = {}): AssistPopupView => {
  const tool = { ...emptyTool(), applied: false };
  return {
    at: { x: 10, y: 10 }, tab: "fix", upgrade: false, signedOut: false, stale: false, busy: false, canUndo: false, note: null,
    fix: { status: "done", cards: [], error: null, retry: false, planLimit: false, applied: false },
    tools: { rewrite: tool, translate: tool, humanize: tool },
    ...over,
  };
};
const panelActions = (): PanelActions => ({ run: noop, choose: noop, use: noop, copy: noop });

describe("Beta labels", () => {
  it("only the AI tools are beta; the grammar check is not", () => {
    expect(["rewrite", "translate", "humanize"].every(isBeta)).toBe(true);
    expect(isBeta("review")).toBe(false);
    expect(isBeta("fix")).toBe(false);
  });

  it("card tabs: the AI tabs are named '…, beta'; Review is not; no pill inside a tab", () => {
    draw(<Tabs tab="review" onPick={noop} />);
    expect(tabs()).toEqual([
      { text: "Review", label: null },
      { text: "Rewrite", label: "Rewrite, beta" },
      { text: "Humanize", label: "Humanize, beta" },
      { text: "Translate", label: "Translate, beta" },
    ]);
    expect(pills()).toEqual([]);
  });

  it("each AI tool shows one pill, before its intro line", () => {
    const panels = [
      [<RewritePanel s={emptyTool()} a={panelActions()} />, "Rewrite the whole text in a style:"],
      [<HumanizePanel s={emptyTool()} a={panelActions()} />, "Make the selection sound like you wrote it, in a voice:"],
      [<TranslatePanel s={emptyTool("english")} a={panelActions()} />, "Translate the whole text to:"],
    ] as const;
    for (const [panel, intro] of panels) {
      draw(panel);
      expect(pills()).toEqual(["Beta"]);
      const line = host!.querySelector(".beta")!.parentElement!;
      expect(line.firstElementChild).toBe(host!.querySelector(".beta"));
      expect(line.textContent).toBe(`Beta ${intro}`);
      render(null, host!);
      host!.remove();
      host = null;
    }
  });

  it("selection popup: Fix has no pill; each AI tab is named '…, beta' and shows one when open", () => {
    const view = (tab: AssistPopupView["tab"]) => <SelectionLayer v={{ button: null, highlight: [], popup: assistPopup({ tab }) }} a={assistActions()} />;
    draw(view("fix"));
    expect(tabs()).toEqual([
      { text: "Fix", label: null },
      { text: "Rewrite", label: "Rewrite, beta" },
      { text: "Translate", label: "Translate, beta" },
      { text: "Humanize", label: "Humanize, beta" },
    ]);
    expect(pills()).toEqual([]);
    for (const tab of ["rewrite", "translate", "humanize"] as const) {
      render(view(tab), host!);
      expect(pills()).toEqual(["Beta"]);
    }
  });

  it("Free and Starter (the upgrade view): the greyed-out tabs keep their names, no pill", () => {
    draw(<SelectionLayer v={{ button: null, highlight: [], popup: assistPopup({ upgrade: true }) }} a={assistActions()} />);
    expect(tabs().map((t) => t.label)).toEqual([null, "Rewrite, beta", "Translate, beta", "Humanize, beta"]);
    expect(Array.from(host!.querySelectorAll<HTMLButtonElement>('[role="tab"]')).every((b) => b.disabled)).toBe(true);
    expect(pills()).toEqual([]);
  });

  it("in Tibetan the pill and the spoken name use the Tibetan word", () => {
    setLang("bo");
    draw(<Tabs tab="review" onPick={noop} />);
    const [review, rewrite] = tabs();
    expect(review!.label).toBeNull();
    expect(rewrite!.label).toBe(`${bo["tab.rewrite"]} ${bo.beta}`);
    render(<RewritePanel s={emptyTool()} a={panelActions()} />, host!);
    expect(pills()).toEqual([bo.beta]);
  });

  it("the tabs' own layout is untouched: the header must not grow (no pill rules for .tab, no wrapping)", () => {
    expect(OVERLAY_CSS).not.toMatch(/\.tab \.beta/);
    // The English tab row never wraps. Tibetan tabs may wrap as whole names (css.test.ts): their names
    // broke at a tsheg onto two lines before, so the header is no taller than it was.
    expect(OVERLAY_CSS).not.toMatch(/\n\.tabs \{[^}]*flex-wrap/);
    // The pill uses the overlay's own tokens (no new colours), and Tibetan stays at 14 px.
    const rule = /\n\.beta \{([^}]*)\}/.exec(OVERLAY_CSS)![1]!;
    expect(rule).not.toMatch(/#[0-9a-f]{3,8}|rgb/i);
    expect(rule).toContain("var(--muted)");
    expect(OVERLAY_CSS).toMatch(/\.root:lang\(bo\) \.beta \{[^}]*font-size: 14px/);
  });

  it("the Translate language picker says 95 languages · Beta", () => {
    draw(<LanguagePicker value="english" onPick={noop} />);
    expect(host!.querySelector(".lang-count")!.textContent).toBe("95 languages · Beta");
  });

  it("the options page's Translate to list says 95 languages · Beta", async () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    const el = host;
    await act(async () => {
      render(<Options settings={memoryStorage({}).store} />, el);
    });
    await act(async () => {});
    const note = host!.querySelector("#translate-count")!;
    expect(note.textContent).toBe("95 languages · Beta");
    // Read out with the "Translate to" list, but not part of its label.
    const select = Array.from(host!.querySelectorAll(".field")).find((f) => f.textContent!.includes("Translate to"))!.querySelector("select")!;
    expect(select.getAttribute("aria-describedby")).toBe("translate-count");
  });
});
