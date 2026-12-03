import { Dialect, LocalLinter } from "harper.js";
import { binaryInlined } from "harper.js/binaryInlined";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { basicCheck, lazyLinter } from "../../../shared/basic-check/basic";
import { createRulesUploader, RULES_UPLOAD_IDLE_MS, type RulesUploadBatch } from "../../../shared/basic-check/rules-upload";
import { createRulesRunner, createUploadWatcher, createWordList, RULES_PAUSE_MS } from "./rules";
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

describe("uploading the final text the rules read (rules results upload)", () => {
  type Status = "idle" | "checking" | "ready";
  const fview = (
    text: string,
    o: { fieldId?: string | null; signedIn?: boolean; cardOpen?: boolean; status?: Status; undoText?: string | null } = {},
  ) =>
    ({
      signedIn: o.signedIn ?? true,
      cardOpen: o.cardOpen ?? false,
      fieldId: o.fieldId === undefined ? "f1" : o.fieldId,
      session: { text, status: o.status ?? "idle", checkedText: null, undoText: o.undoText ?? null },
    }) as unknown as View;

  const setup = (o: { online?: boolean } = {}) => {
    const sent: RulesUploadBatch[] = [];
    let online = o.online ?? true;
    const holder: { w?: ReturnType<typeof createUploadWatcher> } = {};
    const uploader = createRulesUploader({
      platform: "desktop",
      send: async (b) => void sent.push(b),
      isOnline: () => online,
      isSignedIn: () => holder.w!.signedIn(),
    });
    const w = createUploadWatcher(uploader);
    holder.w = w;
    /** The user typed `text` and the rules read it (the core took the answer). */
    const type = (text: string, extra: Parameters<typeof fview>[1] = {}) => {
      w.onView(fview(text, extra));
      w.read(text, answer(text));
    };
    return { sent, w, type, setOnline: (v: boolean) => (online = v), texts: () => sent.flatMap((b) => b.items.map((i) => [i.text, i.trigger])) };
  };

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("sends only the final text once, after the field is quiet, not each pause while typing", async () => {
    const t = setup();
    for (const s of ["i", "i wnat", "i wnat to", "i wnat to go"]) {
      t.type(s);
      await vi.advanceTimersByTimeAsync(2_000);
    }
    expect(t.sent).toEqual([]);
    await vi.advanceTimersByTimeAsync(RULES_UPLOAD_IDLE_MS);
    expect(t.texts()).toEqual([["i wnat to go", "idle"]]);
    expect(t.sent[0].platform).toBe("desktop");
    expect(t.sent[0].items[0].fieldId).toBe("f1");
    // Nothing more later: the text did not change.
    await vi.advanceTimersByTimeAsync(RULES_UPLOAD_IDLE_MS * 3);
    expect(t.sent).toHaveLength(1);
  });

  it("sends the rules' fixes with the text, on the paragraph's offsets", async () => {
    const t = setup();
    t.w.onView(fview("i wnat to go"));
    t.w.read("i wnat to go", {
      original: "i wnat to go",
      corrections: [{ start_index: 2, end_index: 6, original: "wnat", replacement: "want", error_type: "spelling" }],
    } as unknown as Parameters<typeof t.w.read>[1]);
    await vi.advanceTimersByTimeAsync(RULES_UPLOAD_IDLE_MS + 10);
    expect(t.sent[0].items[0].fixes).toEqual([
      { start: 2, end: 6, original: "wnat", replacement: "want", ruleId: null, errorType: "spelling", kind: "fix" },
    ]);
  });

  it("sends at once when an AI check of the same text starts, and not again when idle", async () => {
    const t = setup();
    t.type("She go to school.");
    t.w.onView(fview("She go to school.", { status: "checking" }));
    await vi.advanceTimersByTimeAsync(0);
    expect(t.texts()).toEqual([["She go to school.", "ai_check"]]);
    await vi.advanceTimersByTimeAsync(RULES_UPLOAD_IDLE_MS * 2);
    expect(t.sent).toHaveLength(1);
  });

  it("does not settle on an AI check of a newer text than the rules read", async () => {
    const t = setup();
    t.type("She go");
    t.w.onView(fview("She go to school.", { status: "checking" }));
    await vi.advanceTimersByTimeAsync(0);
    expect(t.sent).toEqual([]);
  });

  it("sends when the user leaves the field or the app (blur), naming the field left", async () => {
    const t = setup();
    t.type("First field text.");
    t.w.onView(fview("Other field.", { fieldId: "f2" }));
    await vi.advanceTimersByTimeAsync(0);
    expect(t.sent.flatMap((b) => b.items.map((i) => [i.text, i.trigger, i.fieldId]))).toEqual([["First field text.", "blur", "f1"]]);
    t.type("Other field.", { fieldId: "f2" });
    t.w.onView(fview("", { fieldId: null })); // focus left for another app
    await vi.advanceTimersByTimeAsync(0);
    expect(t.texts()).toEqual([
      ["First field text.", "blur"],
      ["Other field.", "blur"],
    ]);
  });

  it("sends when the card closes and when a fix is accepted", async () => {
    const t = setup();
    t.type("i wnat to go", { cardOpen: true });
    t.w.onView(fview("i want to go", { cardOpen: true, undoText: "i wnat to go" }));
    await vi.advanceTimersByTimeAsync(0);
    expect(t.texts()).toEqual([["i wnat to go", "accept"]]);
    t.type("i want to go. Me too", { cardOpen: true, undoText: "i wnat to go" });
    t.w.onView(fview("i want to go. Me too", { cardOpen: false, undoText: "i wnat to go" }));
    await vi.advanceTimersByTimeAsync(0);
    expect(t.texts()).toEqual([
      ["i wnat to go", "accept"],
      ["i want to go. Me too", "close"],
    ]);
  });

  it("offline sends nothing, and nothing later when back online (never queued)", async () => {
    const t = setup({ online: false });
    t.type("Written offline.");
    await vi.advanceTimersByTimeAsync(RULES_UPLOAD_IDLE_MS + 10);
    t.w.onView(fview("", { fieldId: null }));
    t.setOnline(true);
    await vi.advanceTimersByTimeAsync(RULES_UPLOAD_IDLE_MS * 3);
    t.w.onView(fview("Written offline."));
    t.w.onView(fview("", { fieldId: null }));
    await vi.advanceTimersByTimeAsync(RULES_UPLOAD_IDLE_MS * 3);
    expect(t.sent).toEqual([]);
  });

  it("signed out sends nothing, and drops what was pending when the user signs out", async () => {
    const t = setup();
    t.type("Typed while signed out.", { signedIn: false });
    await vi.advanceTimersByTimeAsync(RULES_UPLOAD_IDLE_MS + 10);
    expect(t.sent).toEqual([]);
    t.type("Typed while signed in.");
    t.w.onView(fview("Typed while signed in.", { signedIn: false }));
    await vi.advanceTimersByTimeAsync(RULES_UPLOAD_IDLE_MS * 2);
    expect(t.sent).toEqual([]);
  });

  it("sends nothing for a field the core does not read (no field id)", async () => {
    // Password fields, denied apps, paused or switched-off apps: the core reads no field, so the
    // view has no field id (and the core refuses ids of apps that are off, rules_upload.rs).
    const t = setup();
    t.type("secret", { fieldId: null });
    await vi.advanceTimersByTimeAsync(RULES_UPLOAD_IDLE_MS * 2);
    expect(t.sent).toEqual([]);
  });

  it("ignores a rules answer for a text the field no longer holds", async () => {
    const t = setup();
    t.w.onView(fview("Field B text."));
    t.w.read("Field A text.", answer("Field A text."));
    await vi.advanceTimersByTimeAsync(RULES_UPLOAD_IDLE_MS * 2);
    expect(t.sent).toEqual([]);
  });
});
