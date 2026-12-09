import { act, renderHook, waitFor } from "@testing-library/react";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The personal dictionary in the editor's review (docs/engineering/PERSONAL-DICTIONARY-PLAN.md §3.3):
// the AI request carries only the dictionary words in its text, every answer shown is filtered (also one
// kept on this device from before the word was added), and adding a word drops the cards on it at once.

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

import { useReview, withoutDictionaryWords, type Stored } from "./useReview";

const result = (corrections: unknown[] = [], extra: Record<string, unknown> = {}) => ({
  corrections,
  possibleIssues: [],
  language: "en",
  requestId: "r1",
  meta: { cacheVersion: "v1" },
  ...extra,
});
const fix = (original: string, replacement: string, start: number) => ({ error_type: "spelling", original, replacement, start_index: start, end_index: start + original.length, explanation: "" });

let editor: Editor;
const opts = { maxChars: null, onCharged: vi.fn(), onRunFinished: vi.fn(), enabled: true, auto: false, failedMessage: "failed", uid: "user-a" };
type Opts = typeof opts & { words?: readonly string[] };

beforeEach(() => {
  localStorage.clear();
  api.checkGrammar.mockReset();
  editor = new Editor({ extensions: [StarterKit] });
});
afterEach(() => editor.destroy());

describe("withoutDictionaryWords", () => {
  const st = (s: number, e: number, o: string, r: string, alt?: string[]): Stored => ({ type: "spelling", s, e, o, r, x: "", ...(alt ? { alt } : {}) });

  it("drops a fix that changes a dictionary word and keeps the others", () => {
    const text = "We went to Samye and teh lake.";
    const items = [st(11, 16, "Samye", "same"), st(21, 24, "teh", "the")];
    expect(withoutDictionaryWords(text, items, ["Samye"]).map((i) => i.o)).toEqual(["teh"]);
  });

  it("keeps everything when the list is empty", () => {
    const items = [st(0, 5, "Samye", "same")];
    expect(withoutDictionaryWords("Samye", items, [])).toBe(items);
  });

  it("drops an advice-only possible issue on the word", () => {
    expect(withoutDictionaryWords("Samye is far.", [st(0, 5, "Samye", "Samye", [])], ["Samye"])).toEqual([]);
  });
});

describe("the AI check and the personal dictionary", () => {
  it("sends only the dictionary words that occur in the request's text", async () => {
    editor.commands.setContent("<p>We visited Samye with Tenzin.</p>");
    api.checkGrammar.mockResolvedValue(result());
    const { result: hook } = renderHook(() => useReview(editor, { ...opts, words: ["Samye", "momo", "Lhasa"] } as Opts));
    await act(async () => hook.current.checkNow());

    expect(api.checkGrammar).toHaveBeenCalledTimes(1);
    expect(api.checkGrammar.mock.calls[0][0].dictionary).toEqual(["Samye"]);
  });

  it("leaves the field out when no dictionary word is in the text (the request is as before)", async () => {
    editor.commands.setContent("<p>Nothing personal here.</p>");
    api.checkGrammar.mockResolvedValue(result());
    const { result: hook } = renderHook(() => useReview(editor, { ...opts, words: ["Samye"] } as Opts));
    await act(async () => hook.current.checkNow());

    expect(api.checkGrammar.mock.calls[0][0]).not.toHaveProperty("dictionary");
  });

  it("filters the answer before showing it, even if the server did not", async () => {
    editor.commands.setContent("<p>Samye has teh lake.</p>");
    api.checkGrammar.mockResolvedValue(result([fix("Samye", "same", 0), fix("teh", "the", 10)]));
    const { result: hook } = renderHook(() => useReview(editor, { ...opts, words: ["Samye"] } as Opts));
    await act(async () => hook.current.checkNow());

    await waitFor(() => expect(hook.current.issues.map((i) => i.original)).toEqual(["teh"]));
  });

  it("a kept answer from before the word was added does not show a card on it", async () => {
    editor.commands.setContent("<p>Samye has teh lake.</p>");
    api.checkGrammar.mockResolvedValue(result([fix("Samye", "same", 0), fix("teh", "the", 10)]));
    const first = renderHook(() => useReview(editor, opts));
    await act(async () => first.result.current.checkNow());
    await waitFor(() => expect(first.result.current.issues).toHaveLength(2));
    await new Promise((r) => setTimeout(r, 600)); // the delayed save of the kept copy
    first.unmount();

    // The user adds "Samye"; the paragraph's answer comes from this device (no request).
    const second = renderHook(() => useReview(editor, { ...opts, words: ["Samye"] } as Opts));
    await act(async () => second.result.current.checkNow());
    expect(api.checkGrammar).toHaveBeenCalledTimes(1);
    expect(second.result.current.issues.map((i) => i.original)).toEqual(["teh"]);
  });
});

describe("adding a word drops the cards on it", () => {
  it("removes every card that changes the word, keeps the rest, and Undo brings them back", async () => {
    editor.commands.setContent("<p>Samye has teh lake.</p><p>Back to Samye's gate.</p>");
    api.checkGrammar.mockResolvedValue(result([fix("Samye", "same", 0), fix("teh", "the", 10), fix("Samye's", "same", 29)]));
    const { result: hook } = renderHook(() => useReview(editor, opts));
    await act(async () => hook.current.checkNow());
    await waitFor(() => expect(hook.current.issues).toHaveLength(3));

    let dropped: ReturnType<typeof hook.current.dropTouching> = [];
    act(() => {
      dropped = hook.current.dropTouching(["Samye"]);
    });
    expect(dropped.map((i) => i.original).sort()).toEqual(["Samye", "Samye's"]);
    expect(hook.current.issues.map((i) => i.original)).toEqual(["teh"]);

    act(() => hook.current.restore(dropped));
    expect(hook.current.issues.map((i) => i.original)).toEqual(["Samye", "teh", "Samye's"]);
  });
});
