import { act, cleanup, renderHook } from "@testing-library/react";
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
vi.mock("@/lib/analytics", () => ({ track: vi.fn(), languageOf: (t: string) => (/[ༀ-࿿]/.test(t) ? "bo" : "en"), uuid: () => "device-id" }));
vi.mock("@/lib/basic-check", () => ({ basicCheckText: vi.fn(async () => ({ corrections: [] })), warmUpBasicCheck: vi.fn() }));

import { PAUSE_MS, useReview } from "./useReview";
import type { DeviceAi, DeviceAnswer } from "@/lib/device-ai";

const EN = "She go to school.";
const BO = "ང་ལྷ་སར་འགྲོ་གི་ཡོད།";
const answer: DeviceAnswer = {
  fixedText: "She goes to school.",
  corrections: [{ error_type: "grammar", original: "go", replacement: "goes", start_index: 4, end_index: 6, explanation: "", confidence: 0.7 }],
  latencyMs: 1200,
};
const serverAnswer = { corrections: [], possibleIssues: [], language: "en", requestId: "r1", meta: { cacheVersion: "v1" } };

let editor: Editor;
let device: { check: ReturnType<typeof vi.fn>; record: ReturnType<typeof vi.fn>; forget: ReturnType<typeof vi.fn> };
const onCharged = vi.fn();
const mount = (deviceAi: DeviceAi | null = device as unknown as DeviceAi) =>
  renderHook(() => useReview(editor, { maxChars: null, onCharged, onRunFinished: vi.fn(), enabled: true, auto: true, failedMessage: "failed", uid: "user-a", deviceAi }));
const advance = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  api.checkGrammar.mockReset();
  api.checkGrammar.mockResolvedValue(serverAnswer);
  onCharged.mockReset();
  device = { check: vi.fn(async () => answer), record: vi.fn(), forget: vi.fn() };
  editor = new Editor({ extensions: [StarterKit] });
});
afterEach(() => {
  cleanup();
  editor.destroy();
  vi.useRealTimers();
});

const typeParagraph = (text: string) =>
  act(() => {
    editor.commands.setContent(`<p>${text}</p>`, { emitUpdate: true });
  });

describe("the AI check on Chrome's built-in model (NEXT_PUBLIC_DEVICE_AI)", () => {
  it("English: the device answers, the server is not asked, no words are charged, and the check is recorded", async () => {
    const { result } = mount();
    typeParagraph(EN);
    await advance(PAUSE_MS + 500);
    expect(device.check).toHaveBeenCalledWith(EN);
    expect(api.checkGrammar).not.toHaveBeenCalled();
    expect(onCharged).not.toHaveBeenCalled();
    const ai = result.current.issues.filter((i) => !i.basic);
    expect(ai).toEqual([expect.objectContaining({ original: "go", suggestion: "goes", check: expect.objectContaining({ provider: "device", model: "gemini-nano" }) })]);
    expect(device.record).toHaveBeenCalledWith(EN, answer, "pause");
    expect(result.current.checkedAt).not.toBeNull();
  });

  it("the same text is not checked again after another pause", async () => {
    mount();
    typeParagraph(EN);
    await advance(PAUSE_MS + 500);
    // Typed and deleted: a change, but the same text.
    const end = editor.state.doc.content.size - 1;
    act(() => void editor.commands.insertContentAt(end, "x"));
    act(() => void editor.commands.deleteRange({ from: end, to: end + 1 }));
    expect(editor.getText()).toBe(EN);
    await advance(PAUSE_MS + 500);
    expect(device.check).toHaveBeenCalledTimes(1);
  });

  it("the model cannot answer (null): the server checks it, as before", async () => {
    device.check.mockResolvedValue(null);
    mount();
    typeParagraph(EN);
    await advance(PAUSE_MS + 500);
    expect(api.checkGrammar).toHaveBeenCalledTimes(1);
    expect(device.record).not.toHaveBeenCalled();
  });

  it("Tibetan goes to the server; the device model is not asked", async () => {
    mount();
    typeParagraph(BO);
    await advance(PAUSE_MS + 500);
    expect(device.check).not.toHaveBeenCalled();
    expect(api.checkGrammar).toHaveBeenCalledTimes(1);
  });

  it("out of words (enabled false): no automatic AI check at all, device or server", async () => {
    renderHook(() => useReview(editor, { maxChars: null, onCharged, onRunFinished: vi.fn(), enabled: false, auto: true, failedMessage: "failed", uid: "user-a", deviceAi: device as unknown as DeviceAi }));
    typeParagraph(EN);
    await advance(PAUSE_MS + 500);
    expect(device.check).not.toHaveBeenCalled();
    expect(api.checkGrammar).not.toHaveBeenCalled();
  });

  it("a paragraph starting with spaces: the device's offsets land on the right words", async () => {
    const text = "  teh cat and teh dog";
    device.check.mockResolvedValue({
      fixedText: "  the cat and the dog",
      corrections: [
        { error_type: "spelling", original: "teh", replacement: "the", start_index: 2, end_index: 5, explanation: "", confidence: 0.7 },
        { error_type: "spelling", original: "teh", replacement: "the", start_index: 14, end_index: 17, explanation: "", confidence: 0.7 },
      ],
      latencyMs: 900,
    });
    const { result } = mount();
    act(() => {
      editor.commands.setContent({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] }, { emitUpdate: true });
    });
    await advance(PAUSE_MS + 500);
    const ai = result.current.issues.filter((i) => !i.basic);
    expect(ai).toHaveLength(2);
    const firstPos = ai[0]!.from;
    expect(ai[1]!.from - firstPos).toBe(12);
  });

  it("the first sign-in of the page does not drop the offline queue; a change of account does", () => {
    const { rerender } = renderHook((p: { uid: string | null }) => useReview(editor, { maxChars: null, onCharged, onRunFinished: vi.fn(), enabled: true, auto: true, failedMessage: "failed", uid: p.uid, deviceAi: device as unknown as DeviceAi }), { initialProps: { uid: null as string | null } });
    rerender({ uid: "user-a" });
    expect(device.forget).not.toHaveBeenCalled();
    rerender({ uid: "user-b" });
    expect(device.forget).toHaveBeenCalledTimes(1);
  });

  it("without the flag (no deviceAi) the server answers", async () => {
    mount(null);
    typeParagraph(EN);
    await advance(PAUSE_MS + 500);
    expect(api.checkGrammar).toHaveBeenCalledTimes(1);
  });
});
