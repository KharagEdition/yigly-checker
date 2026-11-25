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

import { useReview } from "./useReview";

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

  it("warms Harper up when the editor is focused", async () => {
    mount();
    act(() => {
      editor.emit("focus", { editor, event: new FocusEvent("focus"), transaction: editor.state.tr });
    });
    expect(basic.warm).toHaveBeenCalled();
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
