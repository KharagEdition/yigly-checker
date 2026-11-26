import { act, renderHook, waitFor } from "@testing-library/react";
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
vi.mock("@/lib/analytics", () => ({ track: vi.fn(), languageOf: () => "en" }));
const basic = vi.hoisted(() => ({ check: vi.fn(), warm: vi.fn() }));
vi.mock("@/lib/basic-check", () => ({ basicCheckText: basic.check, warmUpBasicCheck: basic.warm }));

import { OPEN_MS, PAUSE_MS, useReview } from "./useReview";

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
  api.checkGrammar.mockReset();
  basic.check.mockReset();
  basic.warm.mockReset();
  basic.check.mockResolvedValue(instant);
  editor = new Editor({ extensions: [StarterKit] });
  editor.commands.setContent(`<p>${SENTENCE}</p>`);
});
afterEach(() => editor.destroy());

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
  });

  it("warms Harper up when the editor is focused", async () => {
    mount();
    act(() => {
      editor.emit("focus", { editor, event: new FocusEvent("focus"), transaction: editor.state.tr });
    });
    expect(basic.warm).toHaveBeenCalled();
  });
});
