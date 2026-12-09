import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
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
vi.mock("@/lib/api-client", () => ({
  ApiError: api.ApiError,
  apiClient: { checkGrammar: api.checkGrammar, adjustTone: api.adjustTone, translate: api.translate, humanize: api.humanize },
}));
vi.mock("@/lib/analytics", () => ({ track: vi.fn(), languageOf: () => "en" }));

import { docFor, loadFixtures, type FilterCase } from "./fixtures";
import { SelectionHighlight, selectionHighlightKey } from "./highlight";
import { FIX_KEY, type FixData } from "./state";
import { buildTextMap, rangeOf, textOfRange } from "./text-map";
import { BUTTON_DELAY_MS, fixWords, useSelectionAssist, type SelectionAssistOptions } from "./useSelectionAssist";

let editor: Editor;
const opts = (): SelectionAssistOptions => ({
  isPremium: true,
  onCharged: vi.fn(),
  onRunFinished: vi.fn(),
  refreshPlan: vi.fn(),
  closeOnOutsideClick: false,
  failedMessage: "failed",
  voiceSample: "",
  choice: { rewrite: "simple", translate: "tibetan", humanize: "natural" },
});
let options: SelectionAssistOptions;
const mount = (o: Partial<SelectionAssistOptions> = {}) => {
  options = { ...opts(), ...o };
  return renderHook((p: SelectionAssistOptions) => useSelectionAssist(editor, p), { initialProps: options });
};
type Hook = ReturnType<typeof mount>["result"];

const text = () => editor.getText({ blockSeparator: "\n\n" });
const range = (start: number, end: number) => rangeOf(buildTextMap(editor.state.doc), start, end);
const word = (w: string) => {
  const at = text().indexOf(w);
  return range(at, at + w.length);
};
const popupText = (hook: Hook) => textOfRange(editor.state.doc, hook.current.state.range.from, hook.current.state.range.to);
const fixItems = (hook: Hook) => {
  const slot = hook.current.state.results.fix[FIX_KEY];
  return slot?.status === "done" ? (slot.data as FixData).items : null;
};

/** What the server answers for a ranged check whose kept fixes are `kept`. */
function ranged(selection: { start: number; end: number; original: string; corrected: string }, kept: { start_index: number; end_index: number; original: string; replacement: string }[]) {
  return {
    original: "",
    corrected: "",
    isCorrect: kept.length === 0,
    language: "en",
    corrections: kept.map((c) => ({ ...c, error_type: "spelling", explanation: "Spelling.", confidence: 0.9 })),
    possibleIssues: [],
    suggestions: [],
    selection,
    requestId: "r",
    meta: {},
  };
}

/** "i has a apple and she dont know" with "has a apple" fixed. */
const APPLE = "i has a apple and she dont know";
const appleAnswer = () =>
  ranged({ start: 2, end: 13, original: "has a apple", corrected: "have an apple" }, [
    { start_index: 2, end_index: 5, original: "has", replacement: "have" },
    { start_index: 6, end_index: 7, original: "a", replacement: "an" },
  ]);

beforeEach(() => {
  Object.values(api).forEach((f) => typeof f === "function" && "mockReset" in f && (f as ReturnType<typeof vi.fn>).mockReset());
  editor = new Editor({ extensions: [StarterKit, SelectionHighlight] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  editor.destroy();
});

describe("Fix: applying ranged answers (shared/selection-fixtures/filter.json)", () => {
  const cases = loadFixtures<FilterCase>("filter");
  it.each(cases.map((c) => [c.name, c] as const))("%s", async (_n, c) => {
    editor.commands.setContent(docFor(c.input.text));
    api.checkGrammar.mockResolvedValue(ranged(c.expected.selection, c.expected.kept.map((k) => c.input.corrections[k])));
    const { result } = mount();
    const r = range(c.input.selection.start, c.input.selection.end);
    act(() => result.current.openFor(r.from, r.to));

    await waitFor(() => expect(fixItems(result)).not.toBeNull());
    // Sent: the whole text, and the selection grown to whole words as the server grows it.
    const sent = api.checkGrammar.mock.calls[0][0];
    expect(sent).toEqual({ text: c.input.text, language: "auto", selection: { start: c.expected.selection.start, end: c.expected.selection.end } });
    // The popup sits on the range the server used.
    expect(popupText(result)).toBe(c.expected.selection.original);
    expect(fixItems(result)!.map((i) => i.original)).toEqual(c.expected.kept.map((k) => c.input.corrections[k].original));

    if (c.expected.kept.length) {
      act(() => {
        expect(result.current.acceptFixes(fixItems(result)!.map((i) => i.id))).toBe(true);
      });
    }
    expect(text()).toBe(c.expected.corrected);
    expect(popupText(result)).toBe(c.expected.selection.corrected);
    expect(result.current.state.text).toBe(c.expected.selection.corrected);
  });
});

describe("Free, Starter, Premium and 403", () => {
  it("Free/Starter: the popup opens on the upgrade view and nothing is sent", async () => {
    editor.commands.setContent(docFor(APPLE));
    const { result } = mount({ isPremium: false });
    const r = word("has a apple");
    act(() => result.current.openFor(r.from, r.to));
    expect(result.current.state.open).toBe(true);
    await act(async () => {
      await result.current.run("translate", "tibetan");
      await result.current.run("humanize", "natural");
    });
    expect(api.checkGrammar).not.toHaveBeenCalled();
    expect(api.translate).not.toHaveBeenCalled();
    expect(api.humanize).not.toHaveBeenCalled();
    expect(result.current.replaceWith("rewrite", "x")).toBe(false);
  });

  it("Premium: Fix runs as soon as the popup opens, and is charged like the server charges", async () => {
    editor.commands.setContent(docFor(APPLE));
    api.checkGrammar.mockResolvedValue(appleAnswer());
    const { result } = mount();
    const r = word("has a apple");
    act(() => result.current.openFor(r.from, r.to));
    await waitFor(() => expect(fixItems(result)).toHaveLength(2));
    expect(api.checkGrammar).toHaveBeenCalledTimes(1);
    expect(options.onCharged).toHaveBeenCalledWith(fixWords(APPLE, "has a apple"));
    expect(fixWords(APPLE, "has a apple")).toBe(3);
  });

  it("personal dictionary: Fix sends only the words in its text and never shows a fix that changes one", async () => {
    editor.commands.setContent(docFor(APPLE));
    // The server answers with a fix on "apple" anyway (an old kept answer, or the prompt not obeyed).
    api.checkGrammar.mockResolvedValue(
      ranged({ start: 2, end: 13, original: "has a apple", corrected: "have an aple" }, [
        { start_index: 2, end_index: 5, original: "has", replacement: "have" },
        { start_index: 8, end_index: 13, original: "apple", replacement: "aple" },
      ]),
    );
    const { result } = mount({ words: ["apple", "Samye"] });
    const r = word("has a apple");
    act(() => result.current.openFor(r.from, r.to));
    await waitFor(() => expect(fixItems(result)).toHaveLength(1));
    expect(api.checkGrammar.mock.calls[0][0].dictionary).toEqual(["apple"]);
    expect(fixItems(result)![0].original).toBe("has");
  });

  it("a 403 PREMIUM_REQUIRED shows the upgrade view and refreshes the plan", async () => {
    editor.commands.setContent(docFor(APPLE));
    api.checkGrammar.mockRejectedValue(new api.ApiError("Selection assist is available on the Premium plan.", "PREMIUM_REQUIRED", 403));
    const { result } = mount();
    const r = word("has");
    act(() => result.current.openFor(r.from, r.to));
    await waitFor(() => expect(result.current.state.refused).toBe(true));
    expect(options.refreshPlan).toHaveBeenCalled();
    await act(async () => result.current.run("translate", "tibetan"));
    expect(api.translate).not.toHaveBeenCalled();
  });

  it("a 422 is kept as an error in the tab (shown as 'Select the text again')", async () => {
    editor.commands.setContent(docFor(APPLE));
    api.checkGrammar.mockRejectedValue(new api.ApiError("bad", "VALIDATION_ERROR", 422));
    const { result } = mount();
    const r = word("has");
    act(() => result.current.openFor(r.from, r.to));
    await waitFor(() => expect(result.current.state.results.fix[FIX_KEY]?.status).toBe("error"));
    expect(result.current.state.refused).toBe(false);
  });
});

describe("the tabs on the editor", () => {
  it("select → Fix → Accept all → Translate → Replace → Undo → Undo", async () => {
    editor.commands.setContent(docFor(APPLE));
    api.checkGrammar.mockResolvedValue(appleAnswer());
    api.translate.mockResolvedValue({ translated: "ཀུ་ཤུ།", sourceLang: "english", targetLang: "tibetan", requestId: "t" });
    const { result } = mount();
    const r = word("has a apple");
    act(() => result.current.openFor(r.from, r.to));
    await waitFor(() => expect(fixItems(result)).toHaveLength(2));

    act(() => {
      result.current.acceptFixes(fixItems(result)!.map((i) => i.id));
    });
    expect(text()).toBe("i have an apple and she dont know");
    expect(popupText(result)).toBe("have an apple");
    expect(result.current.state.applied).toBe("fix");
    // The highlight moved to the new text.
    const deco = selectionHighlightKey.getState(editor.state)!.find();
    expect(deco).toHaveLength(1);
    expect(editor.state.doc.textBetween(deco[0].from, deco[0].to)).toBe("have an apple");

    act(() => result.current.setTab("translate"));
    await act(async () => result.current.run("translate", "tibetan"));
    // Translate got the text just written.
    expect(api.translate).toHaveBeenCalledWith({ text: "have an apple", sourceLang: "auto", targetLang: "tibetan" });
    // Switching tabs keeps both results.
    act(() => result.current.setTab("fix"));
    act(() => result.current.setTab("translate"));
    expect(api.translate).toHaveBeenCalledTimes(1);
    expect(api.checkGrammar).toHaveBeenCalledTimes(1);

    act(() => {
      result.current.replaceWith("translate", "ཀུ་ཤུ།");
    });
    expect(text()).toBe("i ཀུ་ཤུ། and she dont know");
    expect(popupText(result)).toBe("ཀུ་ཤུ།");
    expect(result.current.state.results.fix).toEqual({}); // other tabs cleared

    act(() => {
      expect(result.current.undo()).toBe(true);
    });
    expect(text()).toBe("i have an apple and she dont know");
    expect(popupText(result)).toBe("have an apple");
    expect(result.current.state.results.translate.tibetan?.status).toBe("done"); // restored

    act(() => {
      expect(result.current.undo()).toBe(true);
    });
    expect(text()).toBe(APPLE);
    expect(popupText(result)).toBe("has a apple");
    expect(fixItems(result)).toHaveLength(2);
    expect(api.checkGrammar).toHaveBeenCalledTimes(1);
  });

  it("Accept one fix: the popup stays, the other fix stays and still applies", async () => {
    editor.commands.setContent(docFor(APPLE));
    api.checkGrammar.mockResolvedValue(appleAnswer());
    const { result } = mount();
    const r = word("has a apple");
    act(() => result.current.openFor(r.from, r.to));
    await waitFor(() => expect(fixItems(result)).toHaveLength(2));
    const [first, second] = fixItems(result)!;
    act(() => {
      result.current.acceptFixes([first.id]);
    });
    expect(text()).toBe("i have a apple and she dont know");
    expect(fixItems(result)!.map((i) => i.id)).toEqual([second.id]);
    act(() => {
      result.current.acceptFixes([second.id]);
    });
    expect(text()).toBe("i have an apple and she dont know");
  });

  it("Rewrite: '3 more' asks again with fresh, Replace splits paragraphs on \\n\\n", async () => {
    editor.commands.setContent(docFor(APPLE));
    api.checkGrammar.mockResolvedValue(appleAnswer());
    api.adjustTone.mockResolvedValueOnce({ variations: ["A.", "B.", "C."], requestId: "x" }).mockResolvedValueOnce({ variations: ["D.", "E.", "F."], requestId: "y" });
    const { result } = mount();
    const r = word("has a apple");
    act(() => result.current.openFor(r.from, r.to));
    act(() => result.current.setTab("rewrite"));
    await act(async () => result.current.run("rewrite", "formal"));
    await act(async () => result.current.run("rewrite", "formal")); // kept: not asked again
    expect(api.adjustTone).toHaveBeenCalledTimes(1);
    await act(async () => result.current.run("rewrite", "formal", true));
    expect(api.adjustTone).toHaveBeenLastCalledWith({ text: "has a apple", tone: "formal", language: "auto", variations: 3, fresh: true });
    expect(result.current.state.results.rewrite.formal).toEqual({ status: "done", data: ["D.", "E.", "F."] });
    act(() => {
      result.current.replaceWith("rewrite", "One.\n\nTwo.");
    });
    // The same insert as the side panels' Replace: each paragraph of the result is its own paragraph.
    const paragraphs: string[] = [];
    editor.state.doc.forEach((n) => {
      paragraphs.push(n.textContent);
    });
    expect(paragraphs).toEqual(["i ", "One.", "Two.", " and she dont know"]);
    expect(popupText(result)).toBe("One.\n\nTwo.");
  });

  it("an edit inside the range: out of date, nothing applies, Undo cleared; Check again runs Fix again", async () => {
    editor.commands.setContent(docFor(APPLE));
    api.checkGrammar.mockResolvedValue(appleAnswer());
    const { result } = mount();
    const r = word("has a apple");
    act(() => result.current.openFor(r.from, r.to));
    await waitFor(() => expect(fixItems(result)).toHaveLength(2));
    act(() => {
      editor.commands.insertContentAt(word("apple").from + 2, "X");
    });
    expect(result.current.state.stale).toBe(true);
    act(() => {
      expect(result.current.acceptFixes(fixItems(result)!.map((i) => i.id))).toBe(false);
      expect(result.current.replaceWith("translate", "x")).toBe(false);
      expect(result.current.undo()).toBe(false);
    });
    expect(text()).toBe("i has a apXple and she dont know");
    api.checkGrammar.mockResolvedValue(ranged({ start: 2, end: 14, original: "has a apXple", corrected: "has a apXple" }, []));
    act(() => result.current.checkAgain());
    await waitFor(() => expect(fixItems(result)).toEqual([]));
    expect(api.checkGrammar).toHaveBeenCalledTimes(2);
    expect(api.checkGrammar.mock.calls[1][0].selection).toEqual({ start: 2, end: 14 });
  });

  it("an edit outside the range moves it; the fixes still apply to the right words", async () => {
    editor.commands.setContent(docFor(APPLE));
    api.checkGrammar.mockResolvedValue(appleAnswer());
    const { result } = mount();
    const r = word("has a apple");
    act(() => result.current.openFor(r.from, r.to));
    await waitFor(() => expect(fixItems(result)).toHaveLength(2));
    act(() => {
      editor.commands.insertContentAt(1, "Well, ");
    });
    expect(result.current.state.stale).toBe(false);
    expect(popupText(result)).toBe("has a apple");
    act(() => {
      result.current.acceptFixes(fixItems(result)!.map((i) => i.id));
    });
    expect(text()).toBe("Well, i have an apple and she dont know");
  });

  it("Undo after an edit elsewhere writes the remembered text back over exactly what was written", async () => {
    editor.commands.setContent(docFor(APPLE));
    api.checkGrammar.mockResolvedValue(appleAnswer());
    const { result } = mount();
    const r = word("has a apple");
    act(() => result.current.openFor(r.from, r.to));
    await waitFor(() => expect(fixItems(result)).toHaveLength(2));
    act(() => {
      result.current.acceptFixes(fixItems(result)!.map((i) => i.id));
    });
    act(() => {
      editor.commands.insertContentAt(editor.state.doc.content.size - 1, "!");
    });
    act(() => {
      expect(result.current.undo()).toBe(true);
    });
    expect(text()).toBe("i has a apple and she dont know!");
  });

  it("an answer for a selection the user has left is dropped; Fix runs for the new one", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    editor.commands.setContent(docFor(APPLE));
    let resolveFirst: (v: unknown) => void = () => {};
    api.checkGrammar.mockReturnValueOnce(new Promise((res) => (resolveFirst = res))).mockResolvedValueOnce(ranged({ start: 22, end: 26, original: "dont", corrected: "doesn't" }, [{ start_index: 22, end_index: 26, original: "dont", replacement: "doesn't" }]));
    const { result } = mount();
    const r = word("has a apple");
    act(() => result.current.openFor(r.from, r.to));
    expect(api.checkGrammar).toHaveBeenCalledTimes(1);
    const next = word("dont");
    act(() => {
      editor.commands.setTextSelection(next);
    });
    await act(async () => {
      vi.advanceTimersByTime(BUTTON_DELAY_MS + 10);
    });
    expect(popupText(result)).toBe("dont");
    await act(async () => {
      resolveFirst(appleAnswer());
    });
    await waitFor(() => expect(fixItems(result)?.map((i) => i.original)).toEqual(["dont"]));
    expect(api.checkGrammar).toHaveBeenCalledTimes(2);
  });
});

describe("closing", () => {
  const open = () => {
    editor.commands.setContent(docFor(APPLE));
    api.checkGrammar.mockResolvedValue(appleAnswer());
  };

  it("Escape closes and removes the highlight", async () => {
    open();
    const { result } = mount();
    const r = word("has");
    act(() => result.current.openFor(r.from, r.to));
    expect(selectionHighlightKey.getState(editor.state)!.find()).toHaveLength(1);
    act(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    expect(result.current.state.open).toBe(false);
    expect(selectionHighlightKey.getState(editor.state)!.find()).toHaveLength(0);
  });

  it("✕ closes", () => {
    open();
    const { result } = mount();
    const r = word("has");
    act(() => result.current.openFor(r.from, r.to));
    act(() => result.current.close());
    expect(result.current.state.open).toBe(false);
  });

  it("a click outside does not close by default", () => {
    open();
    const { result } = mount();
    const r = word("has");
    act(() => result.current.openFor(r.from, r.to));
    act(() => {
      document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    });
    expect(result.current.state.open).toBe(true);
  });

  it("with 'Close when I click outside': outside closes, inside the popup does not", () => {
    open();
    const { result } = mount({ closeOnOutsideClick: true });
    const r = word("has");
    act(() => result.current.openFor(r.from, r.to));
    const pop = document.body.appendChild(document.createElement("div"));
    result.current.popupEl.current = pop;
    act(() => {
      pop.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    });
    expect(result.current.state.open).toBe(true);
    act(() => {
      document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    });
    expect(result.current.state.open).toBe(false);
    pop.remove();
  });
});

describe("the button", () => {
  const stubLayout = () => {
    editor.view.coordsAtPos = () => ({ left: 10, right: 20, top: 100, bottom: 118 });
    Object.defineProperty(editor, "isFocused", { get: () => true, configurable: true });
  };

  it("shows 300 ms after a selection, sends nothing, and goes away when the user types", async () => {
    vi.useFakeTimers();
    editor.commands.setContent(docFor(APPLE));
    stubLayout();
    const { result } = mount();
    act(() => {
      editor.commands.setTextSelection(word("has a"));
    });
    expect(result.current.button).toBeNull();
    act(() => {
      vi.advanceTimersByTime(BUTTON_DELAY_MS - 50);
    });
    expect(result.current.button).toBeNull();
    act(() => {
      vi.advanceTimersByTime(60);
    });
    expect(result.current.button).toMatchObject({ x: 24, y: 97 });
    expect(api.checkGrammar).not.toHaveBeenCalled();
    act(() => {
      editor.commands.insertContent("x");
    });
    expect(result.current.button).toBeNull();
  });

  it("not on a phone-sized window", () => {
    vi.useFakeTimers();
    const mm = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: q.includes("max-width"), media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
    try {
      editor.commands.setContent(docFor(APPLE));
      stubLayout();
      const { result } = mount();
      act(() => {
        editor.commands.setTextSelection(word("has a"));
        vi.advanceTimersByTime(BUTTON_DELAY_MS + 10);
      });
      expect(result.current.button).toBeNull();
    } finally {
      window.matchMedia = mm;
    }
  });

  it("clicking it opens the popup on the selection grown to whole words", () => {
    vi.useFakeTimers();
    editor.commands.setContent(docFor(APPLE));
    stubLayout();
    api.checkGrammar.mockResolvedValue(appleAnswer());
    const { result } = mount();
    act(() => {
      editor.commands.setTextSelection({ from: word("has").from + 1, to: word("apple").from + 2 });
      vi.advanceTimersByTime(BUTTON_DELAY_MS + 10);
    });
    act(() => result.current.openPopup());
    expect(result.current.button).toBeNull();
    expect(popupText(result)).toBe("has a apple");
  });
});

describe("review findings (regressions)", () => {
  it("a Replace that writes nothing adds no Undo step (popup Undo never undoes the user's own edit)", async () => {
    editor.commands.setContent(docFor(APPLE));
    api.checkGrammar.mockResolvedValue(appleAnswer());
    const { result } = mount();
    act(() => {
      editor.commands.insertContentAt(editor.state.doc.content.size - 1, " Yes");
    });
    const r = word("has a apple");
    act(() => result.current.openFor(r.from, r.to));
    act(() => {
      // The same text again: the document does not change.
      expect(result.current.replaceWith("rewrite", "has a apple")).toBe(false);
    });
    expect(result.current.state.undo).toHaveLength(0);
    expect(result.current.undo()).toBe(false);
    expect(text()).toBe(`${APPLE} Yes`);
  });

  it("Check again closes the popup when typing made the range longer than 3,000 characters", async () => {
    editor.commands.setContent(docFor(APPLE));
    api.checkGrammar.mockResolvedValue(appleAnswer());
    const { result } = mount();
    const r = word("has a apple");
    act(() => result.current.openFor(r.from, r.to));
    await waitFor(() => expect(fixItems(result)).toHaveLength(2));
    act(() => {
      editor.commands.insertContentAt(word("apple").from + 2, "x".repeat(3001));
    });
    expect(result.current.state.stale).toBe(true);
    act(() => result.current.checkAgain());
    expect(result.current.state.open).toBe(false);
    expect(api.checkGrammar).toHaveBeenCalledTimes(1);
  });

  it("Escape meant for another field on the page does not close the popup", () => {
    editor.commands.setContent(docFor(APPLE));
    api.checkGrammar.mockResolvedValue(appleAnswer());
    const { result } = mount();
    const r = word("has");
    act(() => result.current.openFor(r.from, r.to));
    const other = document.body.appendChild(document.createElement("input"));
    act(() => {
      other.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(result.current.state.open).toBe(true);
    other.remove();
  });
});

