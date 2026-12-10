import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { correctionsFromFixedText, errorTypeOf, putBackFinalMark } from "./diff";
import { createChromeModel, DEVICE_BACKOFF_MS, DEVICE_MAX_CHARS, DEVICE_SYSTEM_PROMPT, findPromptApi } from "./chrome-model";
import { createResultsQueue, MAX_AGE_MS, QUEUE_KEY, type DeviceAiItem } from "./results-queue";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/** Applies corrections to the text, from the end (as the editor does). */
const apply = (text: string, cs: { start_index: number; end_index: number; replacement: string }[]) =>
  [...cs].sort((a, b) => b.start_index - a.start_index).reduce((t, c) => t.slice(0, c.start_index) + c.replacement + t.slice(c.end_index), text);

describe("corrections from the model's corrected text", () => {
  it.each([
    ["She go to school every day.", "She goes to school every day."],
    ["i wnat to go to delhi", "I want to go to Delhi"],
    ["We went their yesterday and it was fun", "We went there yesterday, and it was fun."],
    ["The the cat sat.", "The cat sat."],
    ["Hello world", "Hello world"],
  ])("turns %j into %j exactly", (original, fixed) => {
    const diff = correctionsFromFixedText(original, fixed)!;
    expect(apply(original, diff.corrections)).toBe(fixed);
    for (const c of diff.corrections) expect(original.slice(c.start_index, c.end_index)).toBe(c.original);
  });

  it("gives word-sized cards with a type", () => {
    const { corrections } = correctionsFromFixedText("She go to scool.", "She goes to school.")!;
    expect(corrections.map((c) => [c.original, c.replacement, c.error_type])).toEqual([
      ["go", "goes", "spelling"],
      ["scool", "school", "spelling"],
    ]);
  });

  it("ignores space-only changes (leading spaces the model dropped)", () => {
    const { corrections } = correctionsFromFixedText("  teh cat and teh dog", "The cat and the dog")!;
    expect(corrections.map((c) => [c.original, c.replacement])).toEqual([
      ["teh", "The"],
      ["teh", "the"],
    ]);
    expect(corrections.map((c) => c.start_index)).toEqual([2, 14]);
  });

  it("puts an added comma on the word before it", () => {
    const { corrections } = correctionsFromFixedText("Yes I can.", "Yes, I can.")!;
    expect(corrections).toEqual([expect.objectContaining({ original: "Yes", replacement: "Yes,", error_type: "punctuation" })]);
  });

  it("measures how much was rewritten", () => {
    expect(correctionsFromFixedText("She go to school.", "She goes to school.")!.changedShare).toBeLessThan(0.4);
    expect(correctionsFromFixedText("She go to school.", "Every morning the girl attends her lessons.")!.changedShare).toBeGreaterThan(0.4);
  });

  it("types changes", () => {
    expect(errorTypeOf("teh", "the")).toBe("spelling");
    expect(errorTypeOf("Yes", "Yes,")).toBe("punctuation");
    expect(errorTypeOf("go to", "went to")).toBe("grammar");
  });

  it("puts back a final full stop the model dropped (benchmark nano-endfix)", () => {
    expect(putBackFinalMark("She goes home.", "She goes home")).toBe("She goes home.");
    expect(putBackFinalMark("She goes home", "She goes home")).toBe("She goes home");
    expect(putBackFinalMark("Is it?", "Is it?")).toBe("Is it?");
  });
});

/** A fake Prompt API: answers with `fixed` as JSON, records the prompts. */
function fakeApi(opts: { availability?: string; fixed?: (input: string) => string; raw?: string; fail?: boolean; hang?: boolean } = {}) {
  const prompts: string[] = [];
  const created: Array<Record<string, unknown>> = [];
  const destroyed = vi.fn();
  const session = {
    prompt: vi.fn(async (input: string, o?: { signal?: AbortSignal }) => {
      prompts.push(input);
      if (opts.fail) throw new Error("model error");
      if (opts.hang) await new Promise((_, reject) => o?.signal?.addEventListener("abort", () => reject(new Error("aborted"))));
      if (opts.raw !== undefined) return opts.raw;
      const text = input.replace("Check and correct this text:\n", "");
      return JSON.stringify({ fixed_text: (opts.fixed ?? ((t) => t))(text) });
    }),
    destroy: destroyed,
  };
  const base = { prompt: vi.fn(), clone: vi.fn(async () => session), destroy: vi.fn() };
  const api = {
    availability: vi.fn(async () => opts.availability ?? "available"),
    create: vi.fn(async (o: Record<string, unknown>) => {
      created.push(o);
      return base;
    }),
  };
  return { api, prompts, created, destroyed };
}

describe("Chrome's built-in model", () => {
  it("finds LanguageModel, or the older window.ai.languageModel", () => {
    const api = { create: () => undefined };
    expect(findPromptApi({ LanguageModel: api })).toBe(api);
    expect(findPromptApi({ ai: { languageModel: api } })).toBe(api);
    expect(findPromptApi({})).toBeNull();
  });

  it("checks English with the strict prompt and answers corrections", async () => {
    const f = fakeApi({ fixed: (t) => t.replace("go", "goes") });
    const model = createChromeModel({ api: () => f.api });
    const answer = await model.check("She go to school.");
    expect(answer?.corrections).toEqual([expect.objectContaining({ original: "go", replacement: "goes", start_index: 4, end_index: 6 })]);
    expect(answer?.fixedText).toBe("She goes to school.");
    expect(f.created[0]!.initialPrompts).toEqual([{ role: "system", content: DEVICE_SYSTEM_PROMPT }]);
    // A fresh conversation per check, thrown away after.
    expect(f.destroyed).toHaveBeenCalledTimes(1);
  });

  it("uses the same prompt as the benchmark", () => {
    const file = readFileSync(resolve(__dirname, "../../../../../benchmark/research/english-oss/nano-minimal-prompt.txt"), "utf8");
    expect(DEVICE_SYSTEM_PROMPT).toBe(file.replace(/\r\n/g, "\n").trim());
  });

  it("never starts the model download: 'downloadable' counts as not there", async () => {
    const f = fakeApi({ availability: "downloadable" });
    expect(await createChromeModel({ api: () => f.api }).check("She go home.")).toBeNull();
    expect(f.api.create).not.toHaveBeenCalled();
  });

  it("leaves Tibetan, empty and long texts to the server", async () => {
    const f = fakeApi();
    const model = createChromeModel({ api: () => f.api });
    expect(await model.check("ང་ལྷ་སར་འགྲོ་གི་ཡོད།")).toBeNull();
    expect(await model.check("  ")).toBeNull();
    expect(await model.check("a ".repeat(DEVICE_MAX_CHARS))).toBeNull();
    expect(f.prompts).toHaveLength(0);
  });

  it("no API in this browser: null", async () => {
    expect(await createChromeModel({ api: () => null }).check("She go home.")).toBeNull();
  });

  it("an answer that rewrites the text is not used", async () => {
    const f = fakeApi({ fixed: () => "Every morning the girl attends her lessons." });
    expect(await createChromeModel({ api: () => f.api }).check("She go to school.")).toBeNull();
  });

  it("an unreadable answer or an error: null, and the model rests before the next try", async () => {
    let t = 0;
    const f = fakeApi({ raw: "not json" });
    const model = createChromeModel({ api: () => f.api, now: () => t });
    expect(await model.check("She go home.")).toBeNull();
    expect(await model.check("She go home.")).toBeNull();
    expect(f.prompts).toHaveLength(1);
    t += DEVICE_BACKOFF_MS + 1;
    await model.check("She go home.");
    expect(f.prompts).toHaveLength(2);
  });

  describe("timeout", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());
    it("gives up after the timeout so the server can answer", async () => {
      const f = fakeApi({ hang: true });
      const pending = createChromeModel({ api: () => f.api, timeoutMs: 1000 }).check("She go home.");
      await vi.advanceTimersByTimeAsync(1100);
      expect(await pending).toBeNull();
    });
  });
});

describe("the results queue", () => {
  const item = (text: string, at = new Date()): DeviceAiItem => ({
    text,
    language: "en",
    model: "gemini-nano",
    engine: "chrome-prompt-api",
    promptVersion: "min-1",
    fieldId: "editor",
    trigger: "pause",
    fixedText: text,
    corrections: [],
    latencyMs: 100,
    checkedAt: at.toISOString(),
  });
  let online = true;
  let uid: string | null = "a";
  const send = vi.fn<(b: unknown) => Promise<undefined>>(async () => undefined);
  const make = () => createResultsQueue({ uid: () => uid, send, isOnline: () => online });

  beforeEach(() => {
    localStorage.clear();
    online = true;
    uid = "a";
    send.mockReset();
    send.mockResolvedValue(undefined);
  });

  it("sends at once when online and keeps nothing", async () => {
    await make().add(item("one"));
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ platform: "web", items: [expect.objectContaining({ text: "one" })] }));
    expect(localStorage.getItem(QUEUE_KEY)).toBeNull();
  });

  it("offline: keeps the checks and sends them when back online", async () => {
    online = false;
    const q = make();
    await q.add(item("one"));
    await q.add(item("two"));
    expect(send).not.toHaveBeenCalled();
    expect(q.pending()).toBe(2);
    online = true;
    await q.flush();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]![0]).toMatchObject({ items: [{ text: "one" }, { text: "two" }] });
    expect(q.pending()).toBe(0);
  });

  it("a failed send (network, server error, rate limit) keeps them for later", async () => {
    send.mockRejectedValueOnce(Object.assign(new Error("down"), { status: 503 }));
    const q = make();
    await q.add(item("one"));
    expect(q.pending()).toBe(1);
    await q.flush();
    expect(q.pending()).toBe(0);
  });

  it("an item the server refuses for good (422) is dropped, not retried forever", async () => {
    send.mockRejectedValueOnce(Object.assign(new Error("bad"), { status: 422 }));
    const q = make();
    await q.add(item("one"));
    expect(q.pending()).toBe(0);
  });

  it("signed out: nothing is kept or sent", async () => {
    uid = null;
    await make().add(item("one"));
    expect(send).not.toHaveBeenCalled();
    expect(localStorage.getItem(QUEUE_KEY)).toBeNull();
  });

  it("another account never sends the previous account's checks", async () => {
    online = false;
    await make().add(item("from a"));
    uid = "b";
    online = true;
    await make().flush();
    expect(send).not.toHaveBeenCalled();
  });

  it("drops checks older than 7 days", async () => {
    online = false;
    const q = make();
    await q.add(item("old", new Date(Date.now() - MAX_AGE_MS - 1000)));
    await q.add(item("new"));
    online = true;
    await q.flush();
    expect(send.mock.calls[0]![0]).toMatchObject({ items: [{ text: "new" }] });
  });

  it("a check added while a send is on its way is sent right after it", async () => {
    let release!: () => void;
    send.mockImplementationOnce(() => new Promise<undefined>((r) => (release = () => r(undefined))));
    const q = make();
    const first = q.add(item("one"));
    const second = q.add(item("two"));
    release();
    await first;
    await second;
    const sent = send.mock.calls.flatMap((c) => (c[0] as { items: { text: string }[] }).items.map((i) => i.text));
    expect(sent).toEqual(["one", "two"]);
    expect(q.pending()).toBe(0);
  });

  it("forget() drops what waits (sign-out)", async () => {
    online = false;
    const q = make();
    await q.add(item("one"));
    q.forget();
    expect(q.pending()).toBe(0);
  });
});
