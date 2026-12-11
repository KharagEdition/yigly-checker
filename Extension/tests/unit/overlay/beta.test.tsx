// "Beta" on the AI features still being improved (overlay/Beta.tsx): Rewrite, Translate and Humanize
// carry the pill and say "…, beta" to screen readers; the grammar check (Review in the card, Fix in
// the selection popup) does not. Where translation languages are listed: "95 languages · Beta".
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, type ComponentChild } from "preact";
import { act } from "preact/test-utils";
import type { AssistActions, AssistPopupView } from "../../../src/content/assist";
import { setLang } from "../../../src/i18n";
import { bo } from "../../../src/i18n/bo";
import { isBeta } from "../../../src/overlay/Beta";
import { LanguagePicker } from "../../../src/overlay/LanguagePicker";
import { SelectionLayer } from "../../../src/overlay/SelectionPopup";
import { emptyTool, Tabs } from "../../../src/overlay/Tools";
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

/** Each tab: its own name, whether it shows the pill, and the name a screen reader hears. */
const tabs = () =>
  Array.from(host!.querySelectorAll<HTMLButtonElement>('[role="tab"]')).map((b) => ({
    name: b.firstChild!.textContent,
    pill: b.querySelector(".beta")?.textContent ?? null,
    pillHidden: b.querySelector(".beta")?.getAttribute("aria-hidden") ?? null,
    label: b.getAttribute("aria-label"),
  }));

const noop = vi.fn();
const assistActions = (): AssistActions => ({
  buttonClick: noop, close: noop, setTab: noop, accept: noop, dismiss: noop, acceptAll: noop, undo: noop,
  recheck: noop, retry: noop, plans: noop, signIn: noop, run: noop, choose: noop, use: noop, copy: noop,
});
const assistPopup = (): AssistPopupView => {
  const tool = { ...emptyTool(), applied: false };
  return {
    at: { x: 10, y: 10 }, tab: "fix", upgrade: false, signedOut: false, stale: false, busy: false, canUndo: false, note: null,
    fix: { status: "done", cards: [], error: null, retry: false, planLimit: false, applied: false },
    tools: { rewrite: tool, translate: tool, humanize: tool },
  };
};

describe("Beta labels", () => {
  it("only the AI tools are beta; the grammar check is not", () => {
    expect(["rewrite", "translate", "humanize"].every(isBeta)).toBe(true);
    expect(isBeta("review")).toBe(false);
    expect(isBeta("fix")).toBe(false);
  });

  it("card tabs: Rewrite, Humanize and Translate show Beta; Review does not", () => {
    draw(<Tabs tab="review" onPick={noop} />);
    expect(tabs()).toEqual([
      { name: "Review", pill: null, pillHidden: null, label: null },
      { name: "Rewrite", pill: "Beta", pillHidden: "true", label: "Rewrite, beta" },
      { name: "Humanize", pill: "Beta", pillHidden: "true", label: "Humanize, beta" },
      { name: "Translate", pill: "Beta", pillHidden: "true", label: "Translate, beta" },
    ]);
  });

  it("selection popup tabs: Fix has no pill, the AI tabs do", () => {
    draw(<SelectionLayer v={{ button: null, highlight: [], popup: assistPopup() }} a={assistActions()} />);
    expect(tabs().map((t) => [t.name, t.pill, t.label])).toEqual([
      ["Fix", null, null],
      ["Rewrite", "Beta", "Rewrite, beta"],
      ["Translate", "Beta", "Translate, beta"],
      ["Humanize", "Beta", "Humanize, beta"],
    ]);
  });

  it("in Tibetan the pill and the spoken name use the Tibetan word", () => {
    setLang("bo");
    draw(<Tabs tab="review" onPick={noop} />);
    const [review, rewrite] = tabs();
    expect(review!.pill).toBeNull();
    expect(rewrite!.pill).toBe(bo.beta);
    expect(rewrite!.label).toBe(`${bo["tab.rewrite"]} ${bo.beta}`);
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
