import { Dialect, LocalLinter } from "harper.js";
import { binaryInlined } from "harper.js/binaryInlined";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { basicCheck, lazyLinter } from "../../../shared/basic-check/basic";
import { createRulesRunner, createWordList, RULES_PAUSE_MS } from "./rules";
import type { View } from "./types";
import { DEV_FS_ALLOW } from "../../vite.config";

const view = (text: string, o: { autoCheck?: boolean; signedIn?: boolean; checkedText?: string | null } = {}) =>
  ({ autoCheck: o.autoCheck ?? false, signedIn: o.signedIn ?? true, session: { text, checkedText: o.checkedText ?? null } }) as unknown as View;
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

  it("runs as the user types with auto-check off too (the rules are free and local)", async () => {
    // The owner's report: with auto-check off (the default) no rule fix ever showed until the pill
    // was clicked, because the runner waited for auto-check.
    const check = vi.fn(async (t: string) => answer(t));
    const send = vi.fn(async () => true);
    const r = createRulesRunner({ check, send });
    r.onView(view("She go to school.", { autoCheck: false }));
    await vi.advanceTimersByTimeAsync(RULES_PAUSE_MS + 10);
    expect(send).toHaveBeenCalledWith("She go to school.", answer("She go to school."));
    r.onView(view("She go to school today.", { autoCheck: true }));
    await vi.advanceTimersByTimeAsync(RULES_PAUSE_MS + 10);
    expect(send).toHaveBeenCalledWith("She go to school today.", answer("She go to school today."));
  });

  it("reads the new text after the AI checked the old one and the user edited it", async () => {
    const check = vi.fn(async (t: string) => answer(t));
    const send = vi.fn(async () => true);
    const r = createRulesRunner({ check, send });
    r.onView(view("She go to school.", { checkedText: "She go to school." }));
    await vi.advanceTimersByTimeAsync(RULES_PAUSE_MS + 10);
    expect(check).not.toHaveBeenCalled();
    r.onView(view("She go to school. He go too.", { checkedText: null }));
    await vi.advanceTimersByTimeAsync(RULES_PAUSE_MS + 10);
    expect(send).toHaveBeenCalledWith("She go to school. He go too.", answer("She go to school. He go too."));
  });

  it("reads a text again when it comes back after another (A, B, A), as its fixes went meanwhile", async () => {
    // The core drops fixes on edited words; without a new read, going back to A left it bare.
    const check = vi.fn(async (t: string) => answer(t));
    const send = vi.fn(async () => true);
    const r = createRulesRunner({ check, send });
    r.onView(view("Text A here."));
    await vi.advanceTimersByTimeAsync(RULES_PAUSE_MS + 10);
    r.onView(view("Text B here."));
    await vi.advanceTimersByTimeAsync(RULES_PAUSE_MS + 10);
    // Another field and back: the core's views go through an empty field in between.
    r.onView(view(""));
    r.onView(view("Text A here."));
    await vi.advanceTimersByTimeAsync(RULES_PAUSE_MS + 10);
    expect(send.mock.calls.map((c) => (c as unknown[])[0])).toEqual(["Text A here.", "Text B here.", "Text A here."]);
  });

  it("does nothing signed out, for an empty field, or for text the AI has checked", async () => {
    const check = vi.fn(async (t: string) => answer(t));
    const r = createRulesRunner({ check, send: vi.fn() });
    r.onView(view("Some text here.", { signedIn: false }));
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

  it("a text whose answer was not sent is checked again later (signed out, then in)", async () => {
    let release: () => void = () => {};
    const check = vi.fn((t: string) => new Promise<ReturnType<typeof answer>>((res) => (release = () => res(answer(t)))));
    const send = vi.fn(async () => true);
    const r = createRulesRunner({ check, send });
    r.onView(view("Some text here."));
    await vi.advanceTimersByTimeAsync(RULES_PAUSE_MS + 10);
    r.onView(view("Some text here.", { signedIn: false }));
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

  it("going back to the text being checked (A, B, A) hands over A's answer and drops B's run", async () => {
    // L1: the early return for the running text left B pending and its timer set, so A's answer
    // was thrown away and B (no longer in the field) was checked.
    let release: () => void = () => {};
    const check = vi.fn((t: string) => new Promise<ReturnType<typeof answer>>((res) => (release = () => res(answer(t)))));
    const send = vi.fn(async () => true);
    const r = createRulesRunner({ check, send });
    r.onView(view("Text A here."));
    await vi.advanceTimersByTimeAsync(RULES_PAUSE_MS + 10);
    expect(check).toHaveBeenCalledWith("Text A here.");
    r.onView(view("Text B here."));
    r.onView(view("Text A here."));
    release();
    await vi.advanceTimersByTimeAsync(1);
    expect(send).toHaveBeenCalledWith("Text A here.", answer("Text A here."));
    await vi.advanceTimersByTimeAsync(RULES_PAUSE_MS * 3);
    expect(check).not.toHaveBeenCalledWith("Text B here.");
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

describe("the dev server's file access (R6)", () => {
  // Source files as text, by path relative to this file (Vite reads them; no Node APIs in src/).
  const files: Record<string, string> = {
    ...import.meta.glob("../../../shared/basic-check/*.{ts,js}", { query: "?raw", import: "default", eager: true }),
    ...import.meta.glob(["../../../backend/src/utils/**/*.ts", "!**/*.test.ts", "!**/__tests__/**"], { query: "?raw", import: "default", eager: true }),
  };
  /** `spec` imported from `from` (both relative to Desktop/src/lib), as a path relative to Desktop/. */
  const resolveFrom = (from: string, spec: string) => {
    const parts = `src/lib/${from}`.split("/").slice(0, -1);
    for (const p of spec.split("/")) {
      if (p === "..") parts.pop();
      else if (p !== ".") parts.push(p);
    }
    return parts.join("/");
  };
  // Imports that are loaded (a type-only import is erased).
  const loaded = (code: string) => [...code.matchAll(/^(?:import|export)\s+(?!type\s)[^;]*?from\s+["'](\.[^"']+)["']/gm)].map((m) => m[1]);
  const inAllowed = (path: string) => DEV_FS_ALLOW.some((dir) => (dir === "." ? !path.startsWith("../") : path === dir || path.startsWith(`${dir}/`)));

  it("is limited to this folder and the shared rules, not the whole repo", () => {
    expect(DEV_FS_ALLOW).toEqual([".", "../shared", "../backend/src/utils"]);
  });

  it("covers every file the instant check loads from outside this folder", () => {
    const names = Object.keys(files);
    expect(names.some((n) => n.includes("/shared/basic-check/basic.ts"))).toBe(true);
    expect(names.some((n) => n.includes("/backend/src/utils/basic-check/harper-lints.ts"))).toBe(true);
    for (const [name, code] of Object.entries(files)) {
      for (const spec of loaded(code)) {
        const target = resolveFrom(name, spec);
        if (target.endsWith(".json")) continue;
        expect(inAllowed(target), `${name} loads ${spec}`).toBe(true);
      }
    }
  });
});

describe("the personal dictionary in the rules window", () => {
  const harper = () => ({ importWords: vi.fn(async () => {}), clearWords: vi.fn(async () => {}) });

  it("holds the latest list for the next check, as a copy", async () => {
    const list = createWordList(async () => {});
    expect(list.words()).toEqual([]);
    const words = ["Samye"];
    await list.set(words);
    words.push("changed later");
    expect(list.words()).toEqual(["Samye"]);
  });

  it("gives Harper the words once it is ready, then each change, one import at a time", async () => {
    const calls: [string[], string[]][] = [];
    const list = createWordList(async (_h, words, previous) => {
      calls.push([[...words], [...previous]]);
    });
    await list.set(["Samye"]);
    // No Harper yet (it loads only when English is checked).
    expect(calls).toEqual([]);
    await list.attach(harper());
    await list.set(["Samye", "Tenzin"]);
    await list.set(["Tenzin"]);
    await list.set(["Tenzin"]);
    expect(calls).toEqual([
      [["Samye"], []],
      [["Samye", "Tenzin"], ["Samye"]],
      [["Tenzin"], ["Samye", "Tenzin"]],
    ]);
  });

  it("tries again on the next change when Harper failed to take the words", async () => {
    let fail = true;
    const seen: string[][] = [];
    const list = createWordList(async (_h, words) => {
      if (fail) throw new Error("wasm");
      seen.push([...words]);
    });
    await list.attach(harper());
    await list.set(["Samye"]);
    fail = false;
    await list.set(["Samye", "momo"]);
    expect(seen).toEqual([["Samye", "momo"]]);
  });
});
