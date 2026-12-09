// The editor uploads the final text its instant check read (lib/rulesUpload.ts), only when signed in
// and online, and only when the text settles: AI check, accept, blur, page hidden/closed.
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
  return { ApiError, checkGrammar: vi.fn(), upload: vi.fn() };
});
vi.mock("@/lib/api-client", () => ({ ApiError: api.ApiError, apiClient: { checkGrammar: api.checkGrammar, uploadRulesResults: api.upload } }));
vi.mock("@/lib/analytics", () => ({ track: vi.fn(), languageOf: () => "en" }));
const basic = vi.hoisted(() => ({ check: vi.fn(), warm: vi.fn() }));
vi.mock("@/lib/basic-check", () => ({ basicCheckText: basic.check, warmUpBasicCheck: basic.warm }));

import type { RulesUploadBatch } from "../../../../../shared/basic-check/rules-upload";
import { useReview } from "./useReview";

const SENTENCE = "She go to school.";
const instant = {
  original: SENTENCE,
  corrections: [{ error_type: "grammar", original: "go", replacement: "goes", start_index: 4, end_index: 6, explanation: "Agreement.", confidence: 0.8 }],
};

let editor: Editor;
const opts = { maxChars: null, onCharged: vi.fn(), onRunFinished: vi.fn(), enabled: true, auto: true, failedMessage: "failed", uid: "user-a" as string | null };
const mount = (o: Partial<typeof opts> = {}) => renderHook((p: Partial<typeof opts>) => useReview(editor, { ...opts, ...p }), { initialProps: o });
const batches = (): RulesUploadBatch[] => api.upload.mock.calls.map((c) => JSON.parse(c[0] as string));
const setOnline = (v: boolean) => Object.defineProperty(navigator, "onLine", { value: v, configurable: true });

beforeEach(() => {
  localStorage.clear();
  setOnline(true);
  api.checkGrammar.mockReset();
  api.upload.mockReset();
  api.upload.mockResolvedValue(undefined);
  api.checkGrammar.mockResolvedValue({ corrections: [], possibleIssues: [], language: "en", requestId: "r1", meta: { cacheVersion: "v1" } });
  basic.check.mockReset();
  basic.check.mockResolvedValue(instant);
  editor = new Editor({ extensions: [StarterKit] });
  editor.commands.setContent(`<p>${SENTENCE}</p>`);
});
afterEach(() => {
  cleanup();
  editor.destroy();
  setOnline(true);
});

describe("rules results upload from the editor", () => {
  it("an AI check sends the rules-read text with its fixes first, once", async () => {
    const { result } = mount();
    await waitFor(() => expect(result.current.issues).toHaveLength(1), { timeout: 1200 });
    expect(api.upload).not.toHaveBeenCalled(); // nothing per typing pause
    act(() => result.current.checkNow());
    await waitFor(() => expect(api.checkGrammar).toHaveBeenCalled());
    expect(api.upload).toHaveBeenCalledTimes(1);
    expect(api.upload.mock.invocationCallOrder[0]).toBeLessThan(api.checkGrammar.mock.invocationCallOrder[0]!);
    expect(batches()[0]).toMatchObject({
      platform: "web",
      items: [{ text: SENTENCE, trigger: "ai_check", fieldId: "editor", engine: "harper", fixes: [{ start: 4, end: 6, original: "go", replacement: "goes", kind: "fix" }] }],
    });
    act(() => void window.dispatchEvent(new Event("pagehide")));
    expect(api.upload).toHaveBeenCalledTimes(1); // the same paragraph is not sent again
  });

  it("accepting a fix sends the text the rules read, before the fix", async () => {
    const { result } = mount();
    await waitFor(() => expect(result.current.issues).toHaveLength(1), { timeout: 1200 });
    act(() => result.current.accept(result.current.issues[0]!.id));
    await waitFor(() => expect(api.upload).toHaveBeenCalledTimes(1));
    expect(batches()[0]!.items.map((i) => [i.text, i.trigger])).toEqual([[SENTENCE, "accept"]]);
  });

  it("the page being hidden or closed sends the pending text", async () => {
    const { result } = mount();
    await waitFor(() => expect(result.current.issues).toHaveLength(1), { timeout: 1200 });
    act(() => void window.dispatchEvent(new Event("pagehide")));
    await waitFor(() => expect(api.upload).toHaveBeenCalledTimes(1));
    expect(batches()[0]!.items.map((i) => i.trigger)).toEqual(["close"]);
  });

  it("the editor losing focus sends the pending text", async () => {
    const { result } = mount();
    await waitFor(() => expect(result.current.issues).toHaveLength(1), { timeout: 1200 });
    act(() => void (editor as unknown as { emit: (e: string, p: unknown) => void }).emit("blur", { editor }));
    await waitFor(() => expect(api.upload).toHaveBeenCalledTimes(1));
    expect(batches()[0]!.items.map((i) => i.trigger)).toEqual(["blur"]);
  });

  it("offline: nothing is sent, and nothing later when back online", async () => {
    setOnline(false);
    const { result } = mount();
    await waitFor(() => expect(result.current.issues).toHaveLength(1), { timeout: 1200 });
    act(() => result.current.checkNow());
    await waitFor(() => expect(api.checkGrammar).toHaveBeenCalled());
    setOnline(true);
    act(() => void window.dispatchEvent(new Event("pagehide")));
    await new Promise((r) => setTimeout(r, 50));
    expect(api.upload).not.toHaveBeenCalled();
  });

  it("signed out: nothing is sent", async () => {
    const { result } = mount({ uid: null });
    await waitFor(() => expect(result.current.issues).toHaveLength(1), { timeout: 1200 });
    act(() => result.current.checkNow());
    await waitFor(() => expect(api.checkGrammar).toHaveBeenCalled());
    act(() => void window.dispatchEvent(new Event("pagehide")));
    await new Promise((r) => setTimeout(r, 50));
    expect(api.upload).not.toHaveBeenCalled();
  });

  it("signing out drops the pending text", async () => {
    const { result, rerender } = mount();
    await waitFor(() => expect(result.current.issues).toHaveLength(1), { timeout: 1200 });
    rerender({ uid: null });
    rerender({ uid: "user-b" });
    act(() => void window.dispatchEvent(new Event("pagehide")));
    await new Promise((r) => setTimeout(r, 50));
    expect(api.upload).not.toHaveBeenCalled();
  });
});
