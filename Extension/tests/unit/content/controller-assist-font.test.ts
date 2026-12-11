// The selection popup showed Tibetan (a Tibetan UI, or Tibetan selected text) in a tiny system
// font: the controller loaded the bundled Noto Serif Tibetan only when the card opened. It now
// loads it for the popup too, once per page.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkerRequest, WorkerResult } from "../../../src/bg/wire";
import { Controller } from "../../../src/content/controller";
import type { SelectionAssist } from "../../../src/content/assist";
import { getLang, setLang } from "../../../src/i18n";
import { SELECTION_SETTLE_MS } from "../../../src/core/selection";
import { DEFAULT_SETTINGS } from "../../../src/settings";
import type { Ask } from "../../../src/ui/ask";
import { flush, trusted } from "../helpers/assist";

const box = () => ({ x: 0, y: 0, top: 0, left: 0, right: 400, bottom: 100, width: 400, height: 100, toJSON: () => ({}) });

function setup(text: string) {
  const ta = document.createElement("textarea");
  ta.getBoundingClientRect = box;
  ta.value = text;
  document.body.appendChild(ta);
  const asks: WorkerRequest[] = [];
  const ask = (async (req: WorkerRequest): Promise<WorkerResult<unknown>> => {
    asks.push(req);
    if (req.action === "font") return { ok: true, data: btoa("font bytes") };
    if (req.action === "assistAccess") return { ok: true, data: { premium: true } };
    // The popup's Fix tab checks the selection at once: nothing to fix.
    if (req.action === "translate") return { ok: true, data: { versions: ["བཀྲ་ཤིས་བདེ་ལེགས།"], requestId: "r" } };
    if (req.action === "check") return { ok: true, data: { answer: { original: req.text, corrections: [], selection: req.selection }, requestId: "r" } };
    return { ok: true, data: null };
  }) as Ask;
  // autoCheck off: the card never opens, so only the popup can ask for the font.
  const c = new Controller({ ask, openPlans: () => {}, settings: () => ({ ...DEFAULT_SETTINGS, autoCheck: false, basicCheck: false }) });
  ta.focus();
  c.start();
  const assist = (c as unknown as { assist: SelectionAssist }).assist;
  const openPopup = async (start: number, end: number) => {
    ta.setSelectionRange(start, end);
    assist.selectionChanged();
    await new Promise((r) => setTimeout(r, SELECTION_SETTLE_MS + 20));
    await flush();
    assist.buttonClick(trusted);
    await flush();
    // The next frame draws the overlay, which is when the controller builds the view.
    await new Promise((r) => setTimeout(r, 50));
    await flush();
  };
  const fontAsks = () => asks.filter((a) => a.action === "font").length;
  /** The family the overlay's root draws Tibetan with ("" = the system fallback). */
  const face = () => {
    const root = document.querySelector("yigly-overlay")?.shadowRoot?.querySelector<HTMLElement>(".root");
    return root?.style.getPropertyValue("--yigly-bo-face") ?? "";
  };
  return { c, ta, assist, openPopup, fontAsks, face };
}

describe("the selection popup's Tibetan font", () => {
  const lang = getLang();
  beforeEach(() => {
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} unobserve() {} });
    // jsdom has no FontFace or document.fonts: stand-ins that load at once.
    vi.stubGlobal("FontFace", class { constructor(public family: string) {} load() { return Promise.resolve(this); } });
    Object.defineProperty(document, "fonts", { configurable: true, value: { add: vi.fn() } });
  });
  afterEach(() => {
    setLang(lang);
    vi.unstubAllGlobals();
    delete (document as unknown as { fonts?: unknown }).fonts;
    document.body.replaceChildren();
    for (const host of document.querySelectorAll("yigly-overlay")) host.remove();
  });

  it("is loaded when the popup opens with the UI in Tibetan, without the card", async () => {
    setLang("bo");
    const h = setup("Keep this. i has a apple. Keep that.");
    expect(h.fontAsks()).toBe(0);
    await h.openPopup(11, 25);
    expect(h.assist.state.open).toBe(true);
    expect(h.fontAsks()).toBe(1);
    expect(h.face()).toMatch(/^"f[0-9a-f]{16}"$/);
    // Asked once per page, not once per frame.
    await h.openPopup(0, 4);
    expect(h.fontAsks()).toBe(1);
  });

  it("is loaded for a Tibetan selection with the UI in English", async () => {
    setLang("en");
    const h = setup("བཀྲ་ཤིས་བདེ་ལེགས། ཁྱེད་རང་སྐུ་གཟུགས་བདེ་པོ་ཡིན་ནམ།");
    await h.openPopup(0, 17);
    // The page already has the face (font.ts keeps one per document): the popup now uses it.
    expect(h.face()).toMatch(/^"f[0-9a-f]{16}"$/);
  });

  it("is loaded for a Tibetan translation of an English selection with the UI in English", async () => {
    // English text translates into Tibetan by default: the result must not fall back to a tiny system font.
    setLang("en");
    const h = setup("Keep this. i has a apple. Keep that.");
    await h.openPopup(11, 25);
    expect(h.face()).toBe("");
    h.assist.actions.setTab("translate");
    h.assist.actions.run("translate", "tibetan", false, trusted);
    await flush();
    await new Promise((r) => setTimeout(r, 50));
    await flush();
    expect(h.assist.view({ x: 0, y: 0, width: 1000, height: 800 }).popup!.tools.translate.versions).toEqual(["བཀྲ་ཤིས་བདེ་ལེགས།"]);
    expect(h.face()).toMatch(/^"f[0-9a-f]{16}"$/);
  });

  it("is not loaded for an English popup with the UI in English", async () => {
    setLang("en");
    const h = setup("Keep this. i has a apple. Keep that.");
    await h.openPopup(11, 25);
    expect(h.assist.state.open).toBe(true);
    expect(h.face()).toBe("");
  });
});
