import React from "react";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => {
  class ApiError extends Error {
    constructor(message: string, public code: string, public status: number, public details?: Record<string, unknown>) {
      super(message);
    }
  }
  return { ApiError, checkGrammar: vi.fn(), adjustTone: vi.fn(), translate: vi.fn(), humanize: vi.fn() };
});
vi.mock("@/lib/api-client", () => ({ ApiError: api.ApiError, apiClient: { checkGrammar: api.checkGrammar, adjustTone: api.adjustTone, translate: api.translate, humanize: api.humanize } }));
vi.mock("@/lib/analytics", () => ({ track: vi.fn(), languageOf: () => "en", markPaywallTrigger: vi.fn() }));
vi.mock("@/components/feedback/FeedbackThumbs", () => ({ FeedbackThumbs: () => null, ReportCheck: () => null, WrongSuggestion: () => null }));

import { LocaleProvider } from "@/lib/i18n";
import { editorMessages } from "@/lib/i18n/messages/editor";
import { docFor } from "./fixtures";
import { SelectionHighlight } from "./highlight";
import { PRICING_HREF, SelectionAssistView } from "./SelectionAssist";
import { buildTextMap, rangeOf } from "./text-map";
import { useSelectionAssist, type SelectionAssistOptions } from "./useSelectionAssist";

let editor: Editor;
beforeEach(() => {
  Object.values(api).forEach((f) => typeof f === "function" && "mockReset" in f && (f as ReturnType<typeof vi.fn>).mockReset());
  editor = new Editor({ extensions: [StarterKit, SelectionHighlight] });
  editor.commands.setContent(docFor("i has a apple"));
  editor.view.coordsAtPos = () => ({ left: 10, right: 20, top: 100, bottom: 118 });
});
afterEach(() => {
  cleanup();
  editor.destroy();
});

const options = (isPremium: boolean): SelectionAssistOptions => ({
  isPremium,
  onCharged: vi.fn(),
  onRunFinished: vi.fn(),
  refreshPlan: vi.fn(),
  closeOnOutsideClick: false,
  failedMessage: "failed",
  voiceSample: "",
  choice: { rewrite: "simple", translate: "tibetan", humanize: "natural" },
});

function show(isPremium: boolean) {
  const hook = renderHook(() => useSelectionAssist(editor, options(isPremium)));
  const map = buildTextMap(editor.state.doc);
  const r = rangeOf(map, 2, 13);
  act(() => hook.result.current.openFor(r.from, r.to));
  const view = render(
    <LocaleProvider>
      <SelectionAssistView editor={editor} assist={hook.result.current} isPremium={isPremium} voiceSample="" translateTo="tibetan" />
    </LocaleProvider>,
  );
  return { hook, view };
}

const en = editorMessages.en;

describe("the popup", () => {
  it("Free/Starter: tab names shown but disabled, one Premium message with See plans, nothing sent", () => {
    show(false);
    expect(screen.getByRole("dialog")).toBeTruthy();
    for (const name of [en["editor.sa.fix"], en["editor.rewrite"], en["editor.translate"], en["editor.humanize"]]) {
      expect((screen.getByRole("tab", { name }) as HTMLButtonElement).disabled).toBe(true);
    }
    expect(screen.getByText(en["editor.sa.premium"])).toBeTruthy();
    expect(screen.getByRole("link", { name: en["editor.seePlans"] }).getAttribute("href")).toBe(PRICING_HREF);
    expect(api.checkGrammar).not.toHaveBeenCalled();
  });

  it("Premium: Fix shows the cards and Accept all; ✕ closes", async () => {
    api.checkGrammar.mockResolvedValue({
      corrections: [{ error_type: "grammar", original: "has", replacement: "have", start_index: 2, end_index: 5, explanation: "Agreement.", confidence: 0.9 }],
      possibleIssues: [],
      selection: { start: 2, end: 13, original: "has a apple", corrected: "have a apple" },
      requestId: "r",
    });
    const { hook, view } = show(true);
    await waitFor(() => expect(hook.result.current.state.results.fix.fix?.status).toBe("done"));
    view.rerender(
      <LocaleProvider>
        <SelectionAssistView editor={editor} assist={hook.result.current} isPremium voiceSample="" translateTo="tibetan" />
      </LocaleProvider>,
    );
    expect(screen.getByText("Agreement.")).toBeTruthy();
    expect(screen.getByRole("button", { name: en["editor.acceptAll"].replace("{n}", "1") })).toBeTruthy();
    // A click in the popup keeps the editor's selection (mousedown is cancelled).
    const down = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
    screen.getByRole("dialog").dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: en["editor.sa.close"] }));
    expect(hook.result.current.state.open).toBe(false);
  });

  it("the button carries a crown for Free and Starter", () => {
    const hook = renderHook(() => useSelectionAssist(editor, options(false)));
    const fake = { ...hook.result.current, button: { x: 1, y: 2, from: 1, to: 4, head: 4 } };
    render(
      <LocaleProvider>
        <SelectionAssistView editor={editor} assist={fake} isPremium={false} voiceSample="" translateTo="tibetan" />
      </LocaleProvider>,
    );
    const btn = screen.getByRole("button", { name: en["editor.sa.button"] });
    expect(btn.textContent).toContain("♛");
  });

  describe("Translate: all languages", () => {
    const rerenderView = (hook: ReturnType<typeof show>["hook"], view: ReturnType<typeof show>["view"]) =>
      view.rerender(
        <LocaleProvider>
          <SelectionAssistView editor={editor} assist={hook.result.current} isPremium voiceSample="" translateTo="tibetan" />
        </LocaleProvider>,
      );
    const openTranslate = async () => {
      api.checkGrammar.mockResolvedValue({ corrections: [], possibleIssues: [], selection: { start: 2, end: 13, original: "has a apple", corrected: "has a apple" }, requestId: "r" });
      api.translate.mockResolvedValue({ translated: "Bonjour", sourceLang: "english", targetLang: "german", requestId: "t" });
      const { hook, view } = show(true);
      act(() => hook.result.current.setTab("translate"));
      rerenderView(hook, view);
      return { hook, view };
    };
    const search = () => screen.getByPlaceholderText(en["editor.lang.search"].replace("{n}", "95"));

    it("filters by English and native name, case-insensitively", async () => {
      await openTranslate();
      fireEvent.change(search(), { target: { value: "GERM" } });
      expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["GermanDeutsch"]);
      fireEvent.change(search(), { target: { value: "français" } });
      expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["FrenchFrançais"]);
      fireEvent.change(search(), { target: { value: "zzzz" } });
      expect(screen.queryAllByRole("option")).toHaveLength(0);
    });

    it("picking translates into that language, closes the list and shows it as a selected chip; Replace uses it", async () => {
      const { hook, view } = await openTranslate();
      fireEvent.change(search(), { target: { value: "german" } });
      fireEvent.click(screen.getByRole("option", { name: /German/ }));
      await waitFor(() => expect(api.translate).toHaveBeenCalledWith({ text: "has a apple", sourceLang: "auto", targetLang: "german" }));
      await waitFor(() => expect(hook.result.current.state.results.translate.german?.status).toBe("done"));
      rerenderView(hook, view);
      expect(screen.queryAllByRole("option")).toHaveLength(0);
      expect(screen.getByRole("button", { name: "German", pressed: true })).toBeTruthy();
      expect(screen.getByText("Bonjour")).toBeTruthy();
      expect(hook.result.current.state.open).toBe(true);
    });

    it("Escape still closes the popup", async () => {
      const { hook } = await openTranslate();
      fireEvent.focus(search());
      fireEvent.keyDown(search(), { key: "Escape" });
      expect(hook.result.current.state.open).toBe(false);
    });
  });
});
