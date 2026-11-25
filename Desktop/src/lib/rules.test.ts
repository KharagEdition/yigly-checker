import { Dialect, LocalLinter } from "harper.js";
import { binaryInlined } from "harper.js/binaryInlined";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { basicCheck, lazyLinter } from "../../../shared/basic-check/basic";
import { createRulesRunner, RULES_PAUSE_MS } from "./rules";
import type { View } from "./types";

const view = (text: string, o: { autoCheck?: boolean; checkedText?: string | null } = {}) =>
  ({ autoCheck: o.autoCheck ?? true, session: { text, checkedText: o.checkedText ?? null } }) as unknown as View;
const answer = (text: string) => ({ original: text, corrections: [] });

describe("when the desktop rules run", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("checks the field's text once, after a short pause, and sends the answer", async () => {
    const check = vi.fn(async (t: string) => answer(t));
    const send = vi.fn(async () => true);
    const r = createRulesRunner({ check, send });
    r.onView(view("She go"));
    r.onView(view("She go to"));
    r.onView(view("She go to school."));
    await vi.advanceTimersByTimeAsync(RULES_PAUSE_MS + 10);
    expect(check).toHaveBeenCalledTimes(1);
    expect(check).toHaveBeenCalledWith("She go to school.");
    expect(send).toHaveBeenCalledWith("She go to school.", answer("She go to school."));
    // The same text again (the view is broadcast on every change): not read twice.
    r.onView(view("She go to school."));
    await vi.advanceTimersByTimeAsync(RULES_PAUSE_MS + 10);
    expect(check).toHaveBeenCalledTimes(1);
  });

  it("does nothing with auto-check off, an empty field, or text the AI has checked", async () => {
    const check = vi.fn(async (t: string) => answer(t));
    const r = createRulesRunner({ check, send: vi.fn() });
    r.onView(view("Some text here.", { autoCheck: false }));
    r.onView(view("   "));
    r.onView(view("Checked text.", { checkedText: "Checked text." }));
    r.onView(null);
    await vi.advanceTimersByTimeAsync(RULES_PAUSE_MS * 3);
    expect(check).not.toHaveBeenCalled();
  });

  it("does not send an answer for text the user has changed since", async () => {
    let release: () => void = () => {};
    const check = vi.fn((t: string) => new Promise<ReturnType<typeof answer>>((res) => (release = () => res(answer(t)))));
    const send = vi.fn(async () => true);
    const r = createRulesRunner({ check, send });
    r.onView(view("First text."));
    await vi.advanceTimersByTimeAsync(RULES_PAUSE_MS + 10);
    r.onView(view("First text. More"));
    release();
    await vi.advanceTimersByTimeAsync(1);
    expect(send).not.toHaveBeenCalledWith("First text.", expect.anything());
  });

  it("a text whose answer was not sent is checked again later (auto-check off, then on)", async () => {
    let release: () => void = () => {};
    const check = vi.fn((t: string) => new Promise<ReturnType<typeof answer>>((res) => (release = () => res(answer(t)))));
    const send = vi.fn(async () => true);
    const r = createRulesRunner({ check, send });
    r.onView(view("Some text here."));
    await vi.advanceTimersByTimeAsync(RULES_PAUSE_MS + 10);
    r.onView(view("Some text here.", { autoCheck: false }));
    release();
    await vi.advanceTimersByTimeAsync(1);
    expect(send).not.toHaveBeenCalled();
    check.mockImplementation(async (t: string) => answer(t));
    r.onView(view("Some text here."));
    await vi.advanceTimersByTimeAsync(RULES_PAUSE_MS + 10);
    expect(send).toHaveBeenCalledWith("Some text here.", answer("Some text here."));
  });

  it("a view broadcast while the answer is being handed over does not check the text again", async () => {
    const check = vi.fn(async (t: string) => answer(t));
    let r: ReturnType<typeof createRulesRunner>;
    // The core broadcasts a new view (with the fixes) before the send call returns.
    const send = vi.fn(async () => {
      r.onView(view("She go to school."));
      return true;
    });
    r = createRulesRunner({ check, send });
    r.onView(view("She go to school."));
    await vi.advanceTimersByTimeAsync(RULES_PAUSE_MS * 3);
    expect(check).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("stays quiet when the rules fail (Harper could not load)", async () => {
    const send = vi.fn();
    const r = createRulesRunner({ check: async () => Promise.reject(new Error("wasm")), send });
    r.onView(view("Some text here."));
    await vi.advanceTimersByTimeAsync(RULES_PAUSE_MS + 10);
    expect(send).not.toHaveBeenCalled();
  });
});

describe("the real rules on desktop text (real Harper, real Tibetan engine)", () => {
  const linter = lazyLinter(async () => {
    const harper = new LocalLinter({ binary: binaryInlined, dialect: Dialect.British });
    await harper.setup();
    return { lint: (t: string) => harper.lint(t, { language: "plaintext" }) };
  });

  it("English and Tibetan in one field: offsets fit the whole text, Harper never reads Tibetan", { timeout: 60_000 }, async () => {
    const text = "This is a example of it. བཀྲ་ཤིས་བདེ་ལེགས། I like it very much.";
    const a = await basicCheck(linter, text);
    expect(a.corrections.length).toBeGreaterThan(0);
    const bo = text.indexOf("བ");
    for (const c of a.corrections) {
      expect(text.slice(c.start_index!, c.end_index!)).toBe(c.original);
      expect(c.end_index!).toBeLessThanOrEqual(bo);
    }
  });
});
