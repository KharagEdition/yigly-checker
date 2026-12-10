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
  return { ApiError, checkGrammar: vi.fn() };
});
vi.mock("@/lib/api-client", () => ({ ApiError: api.ApiError, apiClient: { checkGrammar: api.checkGrammar } }));
const analytics = vi.hoisted(() => ({ track: vi.fn() }));
vi.mock("@/lib/analytics", () => ({ track: analytics.track, languageOf: () => "en" }));
const basic = vi.hoisted(() => ({ check: vi.fn(), warm: vi.fn() }));
vi.mock("@/lib/basic-check", () => ({ basicCheckText: basic.check, warmUpBasicCheck: basic.warm }));

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { BASIC_MAX_PER_RUN, OPEN_MS, PAUSE_MS, pendingOutputText, useReview, type ReviewIssue } from "./useReview";

const SENTENCE = "She go to school.";
/** What the instant check answers for SENTENCE: "go" → "goes". */
const instant = {
  original: SENTENCE,
  corrections: [{ error_type: "grammar", original: "go", replacement: "goes", start_index: 4, end_index: 6, explanation: "Subject-verb agreement.", confidence: 0.8 }],
};

let editor: Editor;
const opts = { maxChars: null, onCharged: vi.fn(), onRunFinished: vi.fn(), enabled: true, auto: true, failedMessage: "failed", uid: "user-a" };
const mount = (o: Partial<typeof opts> = {}) => renderHook(() => useReview(editor, { ...opts, ...o }));
const aiAnswer = (corrections: unknown[]) => ({ corrections, possibleIssues: [], language: "en", requestId: "r1", meta: { cacheVersion: "v1" } });

beforeEach(() => {
  localStorage.clear();
  analytics.track.mockReset();
  api.checkGrammar.mockReset();
  basic.check.mockReset();
  basic.warm.mockReset();
  basic.check.mockResolvedValue(instant);
  editor = new Editor({ extensions: [StarterKit] });
  editor.commands.setContent(`<p>${SENTENCE}</p>`);
});
afterEach(() => {
  cleanup(); // unmount the hook, so its timers do not run in the next test
  editor.destroy();
});

describe("the instant check in the editor", () => {
  it("shows a suggestion from the rules shortly after a pause, with no request to the server", async () => {
    const { result } = mount();
    await waitFor(() => expect(result.current.issues).toHaveLength(1), { timeout: 1200 });
    const [issue] = result.current.issues;
    expect(issue).toMatchObject({ basic: true, original: "go", suggestion: "goes", type: "grammar" });
    expect(editor.state.doc.textBetween(issue!.from, issue!.to)).toBe("go");
    expect(api.checkGrammar).not.toHaveBeenCalled();
  });

  it("reads each paragraph text once", async () => {
    const { result } = mount();
    await waitFor(() => expect(result.current.issues).toHaveLength(1), { timeout: 1200 });
    act(() => editor.commands.insertContentAt(editor.state.doc.content.size, " "));
    await new Promise((r) => setTimeout(r, 700));
    expect(basic.check.mock.calls.filter((c) => c[0] === SENTENCE)).toHaveLength(1);
  });

  it("does nothing when 'Check while I type' is off", async () => {
    const { result } = mount({ auto: false });
    await new Promise((r) => setTimeout(r, 700));
    expect(basic.check).not.toHaveBeenCalled();
    expect(result.current.issues).toEqual([]);
  });

  it("stays quiet when the rules cannot load (offline on a first visit)", async () => {
    basic.check.mockRejectedValue(new Error("wasm failed"));
    const { result } = mount();
    await new Promise((r) => setTimeout(r, 700));
    expect(result.current.issues).toEqual([]);
    expect(result.current.error).toBeNull();
  });

  it("the AI check replaces the instant suggestions of the paragraph", async () => {
    const { result } = mount({ auto: true });
    await waitFor(() => expect(result.current.issues).toHaveLength(1), { timeout: 1200 });
    api.checkGrammar.mockResolvedValue(aiAnswer([{ error_type: "grammar", original: "She go", replacement: "She goes", start_index: 0, end_index: 6, explanation: "Agreement.", confidence: 0.9 }]));
    act(() => result.current.checkNow());
    await waitFor(() => expect(result.current.issues.some((i) => !i.basic)).toBe(true));
    expect(result.current.issues).toHaveLength(1);
    expect(result.current.issues[0]).toMatchObject({ original: "She go", suggestion: "She goes" });
    expect(result.current.issues[0]!.basic).toBeUndefined();
  });

  // Owner report: obvious misspellings lost their underline once the AI answered without them.
  it("keeps the instant check's misspelt words that the AI answer says nothing about", async () => {
    const text = "She go speeling chekcing.";
    const spelt = (original: string, option: string) => ({ error_type: "spelling", original, options: [option], start_index: text.indexOf(original), end_index: text.indexOf(original) + original.length, explanation: "x" });
    basic.check.mockResolvedValue({ original: text, corrections: [], possibleIssues: [spelt("speeling", "spelling"), spelt("chekcing", "checking")] });
    editor.commands.setContent(`<p>${text}</p>`);
    const { result } = mount();
    await waitFor(() => expect(result.current.issues).toHaveLength(2), { timeout: 1200 });
    const fix = (original: string, replacement: string) => ({ error_type: "grammar", original, replacement, start_index: text.indexOf(original), end_index: text.indexOf(original) + original.length, explanation: "x", confidence: 0.9 });
    api.checkGrammar.mockResolvedValue(aiAnswer([fix("go", "goes"), fix("chekcing", "checking")]));
    act(() => result.current.checkNow());
    await waitFor(() => expect(result.current.issues.some((i) => !i.basic)).toBe(true));
    expect(result.current.issues.map((i) => [i.original, i.basic ?? false, i.possible ?? false])).toEqual([
      ["go", false, false],
      ["speeling", true, true],
      ["chekcing", false, false],
    ]);
  });

  it("accepting an instant fix still leaves the paragraph for the AI check", async () => {
    const { result } = mount();
    await waitFor(() => expect(result.current.issues).toHaveLength(1), { timeout: 1200 });
    api.checkGrammar.mockResolvedValue(aiAnswer([]));
    act(() => result.current.accept(result.current.issues[0]!.id));
    expect(editor.getText()).toBe("She goes to school.");
    act(() => result.current.checkNow());
    const sent = () => api.checkGrammar.mock.calls.map((c) => c[0].text as string);
    await waitFor(() => expect(sent()).toContain("She goes to school."));
  });

  describe("when the AI check runs (fake timers)", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());
    const advance = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

    it("opening a document checks it after about 1 s, not after the 5 s typing pause", async () => {
      api.checkGrammar.mockResolvedValue(aiAnswer([]));
      mount();
      await advance(OPEN_MS - 100);
      expect(api.checkGrammar).not.toHaveBeenCalled();
      await advance(200);
      expect(api.checkGrammar).toHaveBeenCalledTimes(1);
      expect(api.checkGrammar.mock.calls[0]![0].text).toBe(SENTENCE);
    });

    it("typing still waits the full pause (PAUSE_MS) after the last keystroke", async () => {
      api.checkGrammar.mockResolvedValue(aiAnswer([]));
      mount();
      await advance(OPEN_MS + 100);
      expect(api.checkGrammar).toHaveBeenCalledTimes(1);
      act(() => {
        editor.commands.insertContentAt(editor.state.doc.content.size, "<p>He run fast.</p>");
      });
      await advance(PAUSE_MS - 500);
      expect(api.checkGrammar).toHaveBeenCalledTimes(1);
      await advance(1000);
      expect(api.checkGrammar).toHaveBeenCalledTimes(2);
    });

    // Root cause of "the web editor does not check while I type" (2026-12-09): the pause check left out
    // the paragraph with the caret unless it ended a sentence, so one paragraph typed without a final
    // full stop (or Tibetan shad) never got its AI check. The desktop app checks it after the pause.
    it("checks the paragraph being typed in after the pause, even without a final full stop", async () => {
      editor.commands.setContent("<p>She go to school</p>");
      editor.commands.setTextSelection(editor.state.doc.content.size - 1);
      api.checkGrammar.mockResolvedValue(aiAnswer([]));
      mount();
      await advance(OPEN_MS + 100);
      // Opening: the half-typed paragraph with the caret waits (no sentence finished yet).
      expect(api.checkGrammar).not.toHaveBeenCalled();
      act(() => {
        editor.commands.insertContent(" every day");
      });
      await advance(PAUSE_MS - 500);
      expect(api.checkGrammar).not.toHaveBeenCalled();
      await advance(1000);
      expect(api.checkGrammar).toHaveBeenCalledTimes(1);
      expect(api.checkGrammar.mock.calls[0]![0].text).toBe("She go to school every day");
    });

    it("does not send the same text again after another pause", async () => {
      editor.commands.setContent("<p>She go to school</p>");
      editor.commands.setTextSelection(editor.state.doc.content.size - 1);
      api.checkGrammar.mockResolvedValue(aiAnswer([]));
      mount();
      act(() => {
        editor.commands.insertContent(" now");
      });
      await advance(PAUSE_MS + 500);
      expect(api.checkGrammar).toHaveBeenCalledTimes(1);
      // A change that leaves the text as it was (type, then delete) is not a new check.
      act(() => {
        editor.commands.insertContent("x");
      });
      act(() => {
        const end = editor.state.selection.from;
        editor.commands.deleteRange({ from: end - 1, to: end });
      });
      await advance(PAUSE_MS + 500);
      expect(api.checkGrammar).toHaveBeenCalledTimes(1);
    });

    it("opening a document checks the other paragraphs soon; the half-typed one with the caret waits for the pause", async () => {
      editor.commands.setContent("<p>She go to school</p><p>He run</p>");
      editor.commands.setTextSelection(editor.state.doc.content.size - 1);
      api.checkGrammar.mockResolvedValue(aiAnswer([]));
      mount();
      await advance(OPEN_MS + 100);
      expect(api.checkGrammar).toHaveBeenCalledTimes(1);
      expect(api.checkGrammar.mock.calls[0]![0].text).toBe("She go to school");
      act(() => {
        editor.commands.insertContent(" fast");
      });
      await advance(PAUSE_MS + 500);
      expect(api.checkGrammar).toHaveBeenCalledTimes(2);
      expect(api.checkGrammar.mock.calls[1]![0].text).toBe("He run fast");
    });
  });

  it("keeps the instant rules running when the plan's words are used up (only the AI check stops)", async () => {
    const { result } = mount({ enabled: false });
    await waitFor(() => expect(result.current.issues).toHaveLength(1), { timeout: 1200 });
    expect(result.current.issues[0]).toMatchObject({ basic: true, suggestion: "goes" });
    await new Promise((r) => setTimeout(r, 300));
    expect(api.checkGrammar).not.toHaveBeenCalled();
  });

  it("warms Harper up when the editor is focused", async () => {
    mount();
    act(() => {
      editor.emit("focus", { editor, event: new FocusEvent("focus"), transaction: editor.state.tr });
    });
    await waitFor(() => expect(basic.warm).toHaveBeenCalled());
  });
});

const CACHE = "yigly.reviewCache.v2";
const sent = () => api.checkGrammar.mock.calls.map((c) => c[0].text as string);
const aiFix = (original: string, replacement: string, start: number) => ({ error_type: "grammar", original, replacement, start_index: start, end_index: start + original.length, explanation: "x", confidence: 0.9 });
const rule = (text: string, original: string, replacement: string) => ({
  original: text,
  corrections: [{ error_type: "grammar", original, replacement, start_index: text.indexOf(original), end_index: text.indexOf(original) + original.length, explanation: "x", confidence: 0.8 }],
});
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Types at the end of the first paragraph (inside it, before its closing token). */
const typeAtEndOfFirst = (text: string) => editor.commands.insertContentAt(editor.state.doc.firstChild!.nodeSize - 1, text);

describe("instant and AI suggestions together", () => {
  it("instant suggestions in an AI-checked paragraph are never saved as the AI's answer", async () => {
    basic.check.mockResolvedValue({ original: SENTENCE, corrections: [] });
    api.checkGrammar.mockResolvedValue(aiAnswer([]));
    const { result } = mount();
    act(() => result.current.checkNow());
    await waitFor(() => expect(sent()).toContain(SENTENCE));
    // The user types, the rules flag "go", the user deletes what they typed: the text is the checked one again.
    basic.check.mockImplementation(async (t: string) => rule(t, "go", "goesRULE"));
    act(() => {
      typeAtEndOfFirst(" x");
    });
    await waitFor(() => expect(result.current.issues.some((i) => i.basic)).toBe(true), { timeout: 1500 });
    act(() => {
      const end = editor.state.doc.firstChild!.nodeSize - 1;
      editor.commands.deleteRange({ from: end - 2, to: end });
    });
    expect(editor.getText()).toBe(SENTENCE);
    await pause(700);
    expect(localStorage.getItem(CACHE) ?? "").toContain("user-a");
    expect(localStorage.getItem(CACHE) ?? "").not.toContain("goesRULE");
  });

  it("a saved AI answer with no suggestions removes the instant ones too", async () => {
    // First visit: the AI checks the paragraph and finds nothing; that answer is kept on this device.
    basic.check.mockResolvedValue({ original: SENTENCE, corrections: [] });
    api.checkGrammar.mockResolvedValue(aiAnswer([]));
    const first = mount();
    act(() => first.result.current.checkNow());
    await waitFor(() => expect(localStorage.getItem(CACHE) ?? "").toContain("user-a"));
    first.unmount();
    // Next visit: the rules flag "go" before the AI pass restores the saved (empty) answer.
    basic.check.mockResolvedValue(instant);
    api.checkGrammar.mockClear();
    const { result } = mount();
    await waitFor(() => expect(result.current.issues).toHaveLength(1), { timeout: 1200 });
    await waitFor(() => expect(result.current.issues).toEqual([]), { timeout: 2500 });
    expect(api.checkGrammar).not.toHaveBeenCalled();
  });

  it("an instant fix on words an AI suggestion already covers is not shown twice", async () => {
    basic.check.mockResolvedValue({ original: SENTENCE, corrections: [] });
    api.checkGrammar.mockResolvedValue(aiAnswer([aiFix("go", "goes", 4)]));
    const { result } = mount();
    act(() => result.current.checkNow());
    await waitFor(() => expect(result.current.issues).toHaveLength(1));
    basic.check.mockImplementation(async (t: string) => rule(t, "go", "goes"));
    act(() => {
      typeAtEndOfFirst(" Yes");
    });
    await waitFor(() => expect(basic.check.mock.calls.map((c) => c[0])).toContain(`${SENTENCE} Yes`), { timeout: 1500 });
    await pause(50);
    expect(result.current.issues).toHaveLength(1);
    expect(result.current.issues[0]!.basic).toBeUndefined();
  });

  it("two paragraphs with the same text both get the instant suggestions", async () => {
    editor.commands.setContent(`<p>${SENTENCE}</p><p>${SENTENCE}</p>`);
    const { result } = mount();
    await waitFor(() => expect(result.current.issues).toHaveLength(2), { timeout: 1500 });
    expect(new Set(result.current.issues.map((i) => i.from)).size).toBe(2);
  });

  it("accepting an AI fix in a paragraph that also shows instant fixes leaves it for the AI", async () => {
    const text = "She go to school and the cat sit.";
    editor.commands.setContent(`<p>${text}</p>`);
    basic.check.mockResolvedValue({ original: text, corrections: [] });
    api.checkGrammar.mockResolvedValue(aiAnswer([aiFix("She go", "She goes", 0)]));
    const { result } = mount();
    act(() => result.current.checkNow());
    await waitFor(() => expect(result.current.issues).toHaveLength(1));
    // The user types at the end: the AI fix on untouched words stays, the rules find a new one.
    basic.check.mockImplementation(async (t: string) => rule(t, "sit", "sits"));
    act(() => {
      typeAtEndOfFirst(" today");
    });
    await waitFor(() => expect(result.current.issues.some((i) => i.basic)).toBe(true), { timeout: 1500 });
    api.checkGrammar.mockClear();
    api.checkGrammar.mockResolvedValue(aiAnswer([]));
    act(() => result.current.accept(result.current.issues.find((i) => !i.basic)!.id));
    const after = editor.getText();
    expect(after.startsWith("She goes")).toBe(true);
    act(() => result.current.checkNow());
    await waitFor(() => expect(sent()).toContain(after));
  });

  // Review M1: the condition is "the text was not fully AI-checked before the accept", not "an
  // instant fix is left". Here the rules find nothing in the new words.
  it("accepting a kept AI fix after typing more leaves the new words for the AI, with no instant fix", async () => {
    const text = "She go to school.";
    basic.check.mockImplementation(async (t: string) => ({ original: t, corrections: [] }));
    api.checkGrammar.mockResolvedValue(aiAnswer([aiFix("She go", "She goes", 0)]));
    const { result } = mount();
    act(() => result.current.checkNow());
    await waitFor(() => expect(result.current.issues).toHaveLength(1));
    act(() => {
      typeAtEndOfFirst(" Its fine");
    });
    expect(editor.getText()).toBe(`${text} Its fine`);
    api.checkGrammar.mockClear();
    api.checkGrammar.mockResolvedValue(aiAnswer([]));
    act(() => result.current.accept(result.current.issues[0]!.id));
    act(() => result.current.checkNow());
    await waitFor(() => expect(sent()).toEqual(["She goes to school. Its fine"]));
  });

  it("Accept all decides per paragraph: the AI-checked one stays checked, the other gets its AI check", async () => {
    const p1 = "She go to school.";
    const p2 = "The cat sit here.";
    editor.commands.setContent(`<p>${p1}</p><p>${p2}</p>`);
    basic.check.mockImplementation(async (t: string) => ({ original: t, corrections: [] }));
    api.checkGrammar.mockResolvedValue(aiAnswer([aiFix("go", "goes", 4)]));
    const { result } = mount();
    act(() => result.current.checkNow());
    await waitFor(() => expect(result.current.issues).toHaveLength(1));
    // The second paragraph is edited (no longer AI-checked) and the rules flag it.
    basic.check.mockImplementation(async (t: string) => (t.startsWith("The cat") ? rule(t, "sit", "sits") : { original: t, corrections: [] }));
    act(() => {
      editor.commands.insertContentAt(editor.state.doc.content.size - 1, " now");
    });
    await waitFor(() => expect(result.current.issues.some((i) => i.basic)).toBe(true), { timeout: 1500 });
    api.checkGrammar.mockClear();
    api.checkGrammar.mockResolvedValue(aiAnswer([]));
    act(() => result.current.acceptAll(result.current.issues.map((i) => i.id)));
    expect(editor.getText()).toBe("She goes to school.\n\nThe cat sits here. now");
    act(() => result.current.checkNow());
    await waitFor(() => expect(api.checkGrammar).toHaveBeenCalled());
    expect(sent()).toEqual(["The cat sits here. now"]);
  });
});

describe("the instant check keeps going", () => {
  it("one failure of the rules does not stop the other paragraphs", async () => {
    editor.commands.setContent(`<p>${SENTENCE}</p><p>Another line here.</p>`);
    basic.check.mockImplementation(async (t: string) => {
      if (t === SENTENCE) throw new Error("wasm");
      return rule(t, "line", "lines");
    });
    const { result } = mount();
    await waitFor(() => expect(result.current.issues.map((i) => i.original)).toEqual(["line"]), { timeout: 1500 });
  });

  it("mixed text whose English could not be read shows its Tibetan results and is read again later", async () => {
    basic.check.mockResolvedValue({ ...instant, englishSkipped: true });
    const { result } = mount();
    await waitFor(() => expect(result.current.issues).toHaveLength(1), { timeout: 1200 });
    act(() => {
      editor.commands.insertContentAt(editor.state.doc.content.size, "<p>Next.</p>");
    });
    await waitFor(() => expect(basic.check.mock.calls.filter((c) => c[0] === SENTENCE).length).toBeGreaterThan(1), { timeout: 1500 });
  });

  it("reads every paragraph of a long document, more than one run's worth, with no further typing", async () => {
    const n = BASIC_MAX_PER_RUN + 5;
    editor.commands.setContent(Array.from({ length: n }, (_, i) => `<p>Line number ${i}.</p>`).join(""));
    basic.check.mockImplementation(async (t: string) => ({ original: t, corrections: [] }));
    mount();
    await waitFor(() => expect(new Set(basic.check.mock.calls.map((c) => c[0])).size).toBe(n), { timeout: 2500 });
  });

  it("loads the rules only when they run (not in the first download of the page)", () => {
    const src = readFileSync(resolve(__dirname, "useReview.ts"), "utf8");
    expect(src).not.toMatch(/^import\s+(?!type\b)[^;]*from\s+["']@\/lib\/basic-check["']/m);
    expect(src).toContain('import("@/lib/basic-check")');
  });
});

describe("instant suggestions are not reported as the AI's", () => {
  it("leaves them out of the feedback text and the report, and tags their analytics as rules", async () => {
    const { result } = mount();
    await waitFor(() => expect(result.current.issues).toHaveLength(1), { timeout: 1200 });
    expect(pendingOutputText(result.current.issues)).toBe("(no suggestions)");
    expect(result.current.reportedSuggestions()).toEqual([]);
    act(() => result.current.accept(result.current.issues[0]!.id));
    expect(analytics.track).toHaveBeenCalledWith("suggestion_accepted", expect.objectContaining({ source: "rules" }));
    expect(result.current.reportedSuggestions()).toEqual([]);
  });

  it("keeps the AI's own suggestions in the feedback text", () => {
    const ai = { type: "grammar", original: "go", suggestion: "goes" } as ReviewIssue;
    expect(pendingOutputText([ai, { ...ai, original: "sit", suggestion: "sits", basic: true }])).toBe('grammar: "go" → "goes"');
  });

  it("an 'AI is down' rules answer is shown like the instant check: not charged, not saved, asked again next time", async () => {
    basic.check.mockResolvedValue({ original: SENTENCE, corrections: [] });
    const onCharged = vi.fn();
    const { result } = mount({ onCharged });
    api.checkGrammar.mockResolvedValue({ ...aiAnswer(instant.corrections), fallback: "rules", engine: "rules" });
    act(() => result.current.checkNow());
    await waitFor(() => expect(result.current.issues).toHaveLength(1));
    expect(result.current.issues[0]!.basic).toBe(true);
    expect(onCharged).not.toHaveBeenCalled();
    expect(localStorage.getItem("yigly.reviewCache.v2") ?? "").not.toContain("goes");
    // The AI is back: Check now asks it again for the same paragraph.
    api.checkGrammar.mockResolvedValue(aiAnswer([{ error_type: "grammar", original: "She go", replacement: "She goes", start_index: 0, end_index: 6, explanation: "x", confidence: 0.9 }]));
    act(() => result.current.checkNow());
    await waitFor(() => expect(result.current.issues.some((i) => !i.basic)).toBe(true));
    expect(api.checkGrammar).toHaveBeenCalledTimes(2);
  });

  // Review H1: the rules answer replaced the instant fixes (an English text with QUICK_ENGLISH_ENABLED
  // off comes back empty) and checkedAt made the panel say "No suggestions".
  it("an empty 'AI is down' answer keeps the instant fixes, is not 'checked', and says the AI is unavailable", async () => {
    const { result } = mount();
    await waitFor(() => expect(result.current.issues).toHaveLength(1), { timeout: 1200 });
    api.checkGrammar.mockResolvedValue({ ...aiAnswer([]), fallback: "rules", engine: "rules" });
    act(() => result.current.checkNow());
    await waitFor(() => expect(result.current.aiUnavailable).toBe(true));
    expect(result.current.issues).toHaveLength(1);
    expect(result.current.issues[0]).toMatchObject({ basic: true, original: "go", suggestion: "goes" });
    expect(result.current.checkedAt).toBeNull();
    // A whole-paragraph check opts in to the rules answer.
    expect(api.checkGrammar.mock.calls[0]![0]).toEqual({ text: SENTENCE, language: "auto", allowRulesFallback: true });
    // The AI is back: the soft note goes and the text counts as checked.
    api.checkGrammar.mockResolvedValue(aiAnswer([]));
    act(() => result.current.checkNow());
    await waitFor(() => expect(result.current.checkedAt).not.toBeNull());
    expect(result.current.aiUnavailable).toBe(false);
  });

  // Owner's request 2026-11-26: past Premium's fair-use limit the rules answer says when AI is back,
  // not "AI unavailable".
  it("a rules answer for the fair-use limit keeps the time AI is back; an 'AI is down' answer does not", async () => {
    const { result } = mount();
    await waitFor(() => expect(result.current.issues).toHaveLength(1), { timeout: 1200 });
    const resetAt = "2026-11-30T18:40:00.000Z";
    api.checkGrammar.mockResolvedValue({
      ...aiAnswer([]),
      fallback: "rules",
      engine: "rules",
      fairUse: { limited: true, windowHours: 5, resetAt, message: "You have reached the 5-hour fair-use limit for AI." },
    });
    act(() => result.current.checkNow());
    await waitFor(() => expect(result.current.aiBackAt).toBe(resetAt));
    expect(result.current.aiUnavailable).toBe(true);
    expect(result.current.checkedAt).toBeNull();
    // The AI went down instead: no time to show.
    api.checkGrammar.mockResolvedValue({ ...aiAnswer([]), fallback: "rules", engine: "rules" });
    act(() => result.current.checkNow());
    await waitFor(() => expect(result.current.aiBackAt).toBeNull());
    expect(result.current.aiUnavailable).toBe(true);
    // AI is back: both notes go.
    api.checkGrammar.mockResolvedValue(aiAnswer([]));
    act(() => result.current.checkNow());
    await waitFor(() => expect(result.current.checkedAt).not.toBeNull());
    expect(result.current.aiUnavailable).toBe(false);
    expect(result.current.aiBackAt).toBeNull();
  });

  it("an 'AI is down' answer adds only the server's fixes that do not overlap the shown ones", async () => {
    const text = "She go to school and the cat sit.";
    editor.commands.setContent(`<p>${text}</p>`);
    basic.check.mockResolvedValue(rule(text, "go", "goes"));
    const { result } = mount();
    await waitFor(() => expect(result.current.issues).toHaveLength(1), { timeout: 1200 });
    api.checkGrammar.mockResolvedValue({ ...aiAnswer([aiFix("She go", "She goes", 0), aiFix("sit", "sits", text.indexOf("sit"))]), fallback: "rules", engine: "rules" });
    act(() => result.current.checkNow());
    await waitFor(() => expect(result.current.issues).toHaveLength(2));
    expect(result.current.issues.map((i) => i.original)).toEqual(["go", "sit"]);
    expect(result.current.issues.every((i) => i.basic)).toBe(true);
  });

  it("instant suggestions in an AI-checked paragraph are never saved as AI results", async () => {
    const text = "She go to school and the cat sit.";
    editor.commands.setContent(`<p>${text}</p>`);
    basic.check.mockResolvedValue({ original: text, corrections: [] });
    api.checkGrammar.mockResolvedValue(aiAnswer([{ error_type: "grammar", original: "She go", replacement: "She goes", start_index: 0, end_index: 6, explanation: "x", confidence: 0.9 }]));
    const { result } = mount();
    act(() => result.current.checkNow());
    await waitFor(() => expect(result.current.issues).toHaveLength(1));
    act(() => {
      editor.commands.insertContentAt(editor.state.doc.content.size - 1, " today");
    });
    const now = editor.getText();
    basic.check.mockResolvedValue({ original: now, corrections: [{ error_type: "grammar", original: "sit", replacement: "sitsRULE", start_index: now.indexOf("sit"), end_index: now.indexOf("sit") + 3, explanation: "x", confidence: 0.8 }] });
    await waitFor(() => expect(result.current.issues.some((i) => i.basic)).toBe(true), { timeout: 1500 });
    act(() => result.current.accept(result.current.issues.find((i) => !i.basic)!.id));
    await new Promise((r) => setTimeout(r, 700));
    expect(localStorage.getItem("yigly.reviewCache.v2") ?? "").not.toContain("sitsRULE");
  });

  it("two paragraphs with the same text both get the instant suggestions", async () => {
    editor.commands.setContent(`<p>${SENTENCE}</p><p>${SENTENCE}</p>`);
    const { result } = mount();
    await waitFor(() => expect(result.current.issues).toHaveLength(2), { timeout: 1500 });
    expect(new Set(result.current.issues.map((i) => i.from)).size).toBe(2);
  });

  it("one failure of the rules does not stop the other paragraphs", async () => {
    editor.commands.setContent(`<p>${SENTENCE}</p><p>Another line here.</p>`);
    basic.check.mockImplementation(async (t: string) => {
      if (t === SENTENCE) throw new Error("wasm");
      return { original: t, corrections: [{ error_type: "grammar", original: "line", replacement: "lines", start_index: 8, end_index: 12, explanation: "x", confidence: 0.8 }] };
    });
    const { result } = mount();
    await waitFor(() => expect(result.current.issues.map((i) => i.original)).toEqual(["line"]), { timeout: 1500 });
  });

  it("accepting an AI fix in a paragraph that still shows instant fixes keeps it for the AI", async () => {
    editor.commands.setContent(`<p>She go to school and the cat sit.</p>`);
    const text = "She go to school and the cat sit.";
    api.checkGrammar.mockResolvedValue(aiAnswer([{ error_type: "grammar", original: "She go", replacement: "She goes", start_index: 0, end_index: 6, explanation: "x", confidence: 0.9 }]));
    basic.check.mockResolvedValue({ original: text, corrections: [] });
    const { result } = mount();
    act(() => result.current.checkNow());
    await waitFor(() => expect(result.current.issues).toHaveLength(1));
    // The user edits the end; the AI fix on untouched words stays, the rules find a new one.
    act(() => {
      editor.commands.insertContentAt(editor.state.doc.content.size - 1, " today");
    });
    const now = editor.getText();
    basic.check.mockResolvedValue({ original: now, corrections: [{ error_type: "grammar", original: "sit", replacement: "sits", start_index: now.indexOf("sit"), end_index: now.indexOf("sit") + 3, explanation: "x", confidence: 0.8 }] });
    await waitFor(() => expect(result.current.issues.some((i) => i.basic)).toBe(true), { timeout: 1500 });
    const ai = result.current.issues.find((i) => !i.basic)!;
    api.checkGrammar.mockClear();
    api.checkGrammar.mockResolvedValue(aiAnswer([]));
    act(() => result.current.accept(ai.id));
    const after = editor.getText();
    expect(after.startsWith("She goes")).toBe(true);
    act(() => result.current.checkNow());
    await waitFor(() => expect(api.checkGrammar.mock.calls.map((c) => c[0].text)).toContain(after));
  });
});
