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

import { blocks, loadCache, offsetAt, posAt, REVIEW_CACHE_MAX_AGE_MS, useReview } from "./useReview";

const result = (corrections: unknown[] = [], extra: Record<string, unknown> = {}) => ({
  corrections,
  possibleIssues: [],
  language: "en",
  requestId: "r1",
  meta: { cacheVersion: "v1" },
  ...extra,
});

let editor: Editor;
const opts = { maxChars: null, onCharged: vi.fn(), onRunFinished: vi.fn(), enabled: true, auto: false, failedMessage: "failed", uid: "user-a" };
const mount = (o: Partial<typeof opts> = {}) => renderHook(() => useReview(editor, { ...opts, ...o }));
const sentTexts = () => api.checkGrammar.mock.calls.map((c) => c[0].text as string);

beforeEach(() => {
  localStorage.clear();
  api.checkGrammar.mockReset();
  editor = new Editor({ extensions: [StarterKit] });
});
afterEach(() => editor.destroy());

describe("WEB-6: a line break inside a paragraph is a newline, also in offsets", () => {
  it("block text keeps the break and positions map both ways", () => {
    editor.commands.setContent({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "one" }, { type: "hardBreak" }, { type: "text", text: "two" }] }] });
    const [b] = blocks(editor.state.doc);
    expect(b.text).toBe("one\ntwo");
    const from = posAt(b, 4);
    const to = posAt(b, 7);
    expect(editor.state.doc.textBetween(from, to)).toBe("two");
    expect(offsetAt(b, from)).toBe(4);
    expect(offsetAt(b, to)).toBe(7);
  });

  it("an issue after a line break lands on the right word", async () => {
    editor.commands.setContent({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "one" }, { type: "hardBreak" }, { type: "text", text: "teh end." }] }] });
    api.checkGrammar.mockResolvedValue(result([{ error_type: "spelling", original: "teh", replacement: "the", start_index: 4, end_index: 7, explanation: "" }]));
    const { result: hook } = mount();
    await act(async () => hook.current.checkNow());

    expect(sentTexts()).toEqual(["one\nteh end."]);
    await waitFor(() => expect(hook.current.issues).toHaveLength(1));
    const i = hook.current.issues[0];
    expect(editor.state.doc.textBetween(i.from, i.to)).toBe("teh");
  });
});

describe("WEB-5: Accept all marks only the edited paragraphs as checked", () => {
  it("a paragraph added after the check is still checked later", async () => {
    editor.commands.setContent("<p>teh cat.</p>");
    api.checkGrammar.mockResolvedValueOnce(result([{ error_type: "spelling", original: "teh", replacement: "the", start_index: 0, end_index: 3, explanation: "" }]));
    const { result: hook } = mount();
    await act(async () => hook.current.checkNow());
    await waitFor(() => expect(hook.current.issues).toHaveLength(1));

    act(() => {
      editor.commands.insertContentAt(editor.state.doc.content.size, "<p>new unchecked text.</p>");
    });
    act(() => hook.current.acceptAll(hook.current.issues.map((i) => i.id)));
    expect(editor.getText({ blockSeparator: "\n\n" })).toBe("the cat.\n\nnew unchecked text.");

    api.checkGrammar.mockResolvedValueOnce(result());
    await act(async () => hook.current.checkNow());
    expect(sentTexts()).toEqual(["teh cat.", "new unchecked text."]);
  });
});

describe("WEB-4: possible issues keep their options after a reload", () => {
  it("the saved copy still marks it possible with its options", async () => {
    editor.commands.setContent("<p>ཁོ་ཚོས་ཟེར།</p>");
    api.checkGrammar.mockResolvedValue(
      result([], { possibleIssues: [{ rule_id: "R", error_type: "grammar", original: "ཁོ་ཚོས", options: ["ཁོ་ཚོ", "ཁོང་ཚོས"], start_index: 0, end_index: 6, explanation: "" }] }),
    );
    const first = mount();
    await act(async () => first.result.current.checkNow());
    await waitFor(() => expect(first.result.current.issues).toHaveLength(1));
    // Let the delayed save (500 ms) run, as it does while the user reads the result.
    await new Promise((r) => setTimeout(r, 600));
    first.unmount();

    const second = mount();
    await act(async () => second.result.current.checkNow());
    expect(api.checkGrammar).toHaveBeenCalledTimes(1); // restored from this device
    const [issue] = second.result.current.issues;
    expect(issue.possible).toBe(true);
    expect(issue.options).toEqual(["ཁོ་ཚོ", "ཁོང་ཚོས"]);
  });
});

describe("WEB-10: the review cache follows the browser rule", () => {
  const save = (u: string, at: number, v = "v1") =>
    localStorage.setItem("yigly.reviewCache.v2", JSON.stringify({ u, v, e: [["k", { at, items: [] }]] }));

  it("is never read for another user", () => {
    save("user-a", Date.now());
    expect(loadCache("user-b").entries.size).toBe(0);
    expect(loadCache("user-a").entries.size).toBe(1);
  });

  it("drops results older than 3 days", () => {
    save("user-a", Date.now() - REVIEW_CACHE_MAX_AGE_MS - 1);
    expect(loadCache("user-a").entries.size).toBe(0);
  });

  it("removes the old unowned format", () => {
    localStorage.setItem("yigly.reviewCache.v1", "[]");
    loadCache("user-a");
    expect(localStorage.getItem("yigly.reviewCache.v1")).toBeNull();
  });

  it("a new server cacheVersion makes kept results stale", async () => {
    editor.commands.setContent("<p>first one.</p>");
    api.checkGrammar.mockResolvedValue(result([], { meta: { cacheVersion: "v1" } }));
    const a = mount();
    await act(async () => a.result.current.checkNow());
    a.unmount();
    // Another paragraph is checked by a newer server: the first paragraph's copy is no longer used.
    editor.commands.setContent("<p>second one.</p>");
    api.checkGrammar.mockResolvedValue(result([], { meta: { cacheVersion: "v2" } }));
    const b = mount();
    await act(async () => b.result.current.checkNow());
    b.unmount();

    editor.commands.setContent("<p>first one.</p>");
    const c = mount();
    await act(async () => c.result.current.checkNow());
    expect(sentTexts()).toEqual(["first one.", "second one.", "first one."]);
  });

  it("keeps nothing without a signed-in user", async () => {
    editor.commands.setContent("<p>text.</p>");
    api.checkGrammar.mockResolvedValue(result());
    const { result: hook } = mount({ uid: null as unknown as string });
    await act(async () => hook.current.checkNow());
    expect(localStorage.getItem("yigly.reviewCache.v2")).toBeNull();
  });
});

describe("WEB-13: a check asked for during a check runs afterwards", () => {
  it("edits made while a request is in flight are checked", async () => {
    editor.commands.setContent("<p>first.</p>");
    let release!: (v: unknown) => void;
    api.checkGrammar.mockReturnValueOnce(new Promise((r) => (release = r))).mockResolvedValue(result());
    const { result: hook } = mount();
    act(() => hook.current.checkNow());
    act(() => {
      editor.commands.insertContentAt(editor.state.doc.content.size, "<p>typed meanwhile.</p>");
    });
    act(() => hook.current.checkNow()); // dropped before the fix
    await act(async () => release(result()));

    await waitFor(() => expect(sentTexts()).toEqual(["first.", "typed meanwhile."]));
  });
});

describe("WEB-14: a plan with fewer characters per request re-batches instead of stopping", () => {
  it("on 413 TEXT_TOO_LONG_FOR_PLAN it splits by details.maxChars and goes on", async () => {
    editor.commands.setContent("<p>aaaa aaaa.</p><p>bbbb bbbb.</p>");
    api.checkGrammar
      .mockRejectedValueOnce(new api.ApiError("too long", "TEXT_TOO_LONG_FOR_PLAN", 413, { maxChars: 12 }))
      .mockResolvedValue(result());
    const { result: hook } = mount();
    await act(async () => hook.current.checkNow());

    expect(sentTexts()).toEqual(["aaaa aaaa.\n\nbbbb bbbb.", "aaaa aaaa.", "bbbb bbbb."]);
    expect(hook.current.error).toBeNull();
  });
});
