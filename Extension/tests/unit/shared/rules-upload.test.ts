import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  RULES_UPLOAD_IDLE_MS,
  RULES_UPLOAD_MAX_CHARS,
  RULES_UPLOAD_MAX_ITEMS,
  createRulesUploader,
  itemsToSend,
  type RulesUploadBatch,
  type UploadFix,
  type UploadItem,
} from "../../../../shared/basic-check/rules-upload";

interface Fixture {
  cases: { id: string; text: string; fixes: UploadFix[]; sent: string[]; items: UploadItem[] }[];
}
const fixture = JSON.parse(readFileSync(resolve(process.cwd(), "../shared/rule-fixtures/rules-upload.json"), "utf8")) as Fixture;

describe("itemsToSend: the shared fixture (every client must give the same items)", () => {
  for (const c of fixture.cases) {
    it(c.id, () => {
      // The fixture's own fixes point at their words in the whole text.
      for (const f of c.fixes) expect(c.text.slice(f.start, f.end)).toBe(f.original);
      const items = itemsToSend(c.text, c.fixes, new Set(c.sent), "idle");
      expect(items).toEqual(c.items);
      // Every fix sent points at its words in its own paragraph.
      for (const it of items) for (const f of it.fixes) expect(it.text.slice(f.start, f.end)).toBe(f.original);
    });
  }
});

const answer = (text: string, word = "wnat", replacement = "want") => {
  const at = text.indexOf(word);
  return { original: text, corrections: at < 0 ? [] : [{ error_type: "spelling" as const, original: word, replacement, start_index: at, end_index: at + word.length }] };
};

describe("createRulesUploader", () => {
  let sent: RulesUploadBatch[];
  let state: { online: boolean; signedIn: boolean };
  let send: ReturnType<typeof vi.fn<(b: RulesUploadBatch) => Promise<void>>>;
  const make = () =>
    createRulesUploader({
      platform: "extension",
      appVersion: "1.0.0",
      send,
      isOnline: () => state.online,
      isSignedIn: () => state.signedIn,
    });

  beforeEach(() => {
    vi.useFakeTimers();
    sent = [];
    state = { online: true, signedIn: true };
    send = vi.fn<(b: RulesUploadBatch) => Promise<void>>(async (b) => {
      sent.push(b);
    });
  });
  afterEach(() => vi.useRealTimers());

  it("sends the field's last text once it has been idle, and only then", async () => {
    const up = make();
    up.update("f", "i wnat", answer("i wnat"));
    await vi.advanceTimersByTimeAsync(RULES_UPLOAD_IDLE_MS - 1);
    up.update("f", "i wnat tea", answer("i wnat tea"));
    await vi.advanceTimersByTimeAsync(RULES_UPLOAD_IDLE_MS - 1);
    expect(send).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ platform: "extension", appVersion: "1.0.0" });
    expect(sent[0]?.items).toEqual([
      { text: "i wnat tea", language: "en", engine: "harper", fieldId: "f", trigger: "idle", fixes: [{ start: 2, end: 6, original: "wnat", replacement: "want", ruleId: null, errorType: "spelling", kind: "fix" }] },
    ]);
  });

  it("settle sends at once with its trigger and cancels the idle send", async () => {
    const up = make();
    up.update("f", "Hello wrld", answer("Hello wrld", "wrld", "world"));
    expect(await up.settle("f", "blur")).toBe(1);
    expect(sent[0]?.items[0]?.trigger).toBe("blur");
    await vi.advanceTimersByTimeAsync(RULES_UPLOAD_IDLE_MS * 2);
    expect(sent).toHaveLength(1);
    expect(await up.settle("f", "close")).toBe(0);
  });

  it("an answer for another text sends the text with no fixes", async () => {
    const up = make();
    up.update("f", "i wnat tea", answer("i wnat"));
    await up.settle("f", "blur");
    expect(sent[0]?.items[0]?.fixes).toEqual([]);
  });

  it("offline: the text is dropped, not queued", async () => {
    const up = make();
    state.online = false;
    up.update("f", "Hello there", answer("Hello there"));
    expect(await up.settle("f", "blur")).toBe(0);
    state.online = true;
    await vi.advanceTimersByTimeAsync(RULES_UPLOAD_IDLE_MS * 2);
    expect(await up.settle("f", "blur")).toBe(0);
    expect(send).not.toHaveBeenCalled();
    expect(up._pending("f")).toBe("");
  });

  it("offline when the idle timer fires: dropped too", async () => {
    const up = make();
    up.update("f", "Hello there", answer("Hello there"));
    state.online = false;
    await vi.advanceTimersByTimeAsync(RULES_UPLOAD_IDLE_MS);
    state.online = true;
    await vi.advanceTimersByTimeAsync(RULES_UPLOAD_IDLE_MS);
    expect(send).not.toHaveBeenCalled();
  });

  it("signed out: nothing is sent", async () => {
    const up = make();
    state.signedIn = false;
    up.update("f", "Hello there", answer("Hello there"));
    await vi.advanceTimersByTimeAsync(RULES_UPLOAD_IDLE_MS);
    expect(send).not.toHaveBeenCalled();
  });

  it("forget (sign-out) drops pending text and the idle timer", async () => {
    const up = make();
    up.update("f", "Hello there", answer("Hello there"));
    up.update("g", "Other field", answer("Other field"));
    up.forget();
    await vi.advanceTimersByTimeAsync(RULES_UPLOAD_IDLE_MS * 2);
    expect(await up.settleAll("close")).toBe(0);
    expect(send).not.toHaveBeenCalled();
  });

  it("splits more than the item limit into several requests", async () => {
    const up = make();
    const text = Array.from({ length: RULES_UPLOAD_MAX_ITEMS + 5 }, (_, i) => `Paragraph number ${i}.`).join("\n");
    up.update("f", text, null);
    expect(await up.settle("f", "blur")).toBe(RULES_UPLOAD_MAX_ITEMS + 5);
    expect(sent.map((b) => b.items.length)).toEqual([RULES_UPLOAD_MAX_ITEMS, 5]);
  });

  it("skips a paragraph over the character limit and sends the rest", async () => {
    const up = make();
    up.update("f", `${"a".repeat(RULES_UPLOAD_MAX_CHARS + 1)}\nShort one.`, null);
    expect(await up.settle("f", "blur")).toBe(1);
    expect(sent[0]?.items.map((i) => i.text)).toEqual(["Short one."]);
  });

  it("a failed send is not retried", async () => {
    send.mockRejectedValue(new Error("network"));
    const up = make();
    up.update("f", "Hello there", answer("Hello there"));
    await expect(up.settle("f", "blur")).resolves.toBe(1);
    up.update("f", "Hello there", answer("Hello there"));
    await vi.advanceTimersByTimeAsync(RULES_UPLOAD_IDLE_MS * 3);
    expect(await up.settle("f", "blur")).toBe(0);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("only paragraphs not sent before for the field", async () => {
    const up = make();
    up.update("f", "One.\nTwo.", null);
    await up.settle("f", "blur");
    up.update("f", "One.\nTwo, changed.", null);
    await up.settle("f", "blur");
    // Another field keeps its own memory.
    up.update("g", "One.", null);
    await up.settle("g", "blur");
    expect(sent.map((b) => b.items.map((i) => `${i.fieldId}:${i.text}`))).toEqual([["f:One.", "f:Two."], ["f:Two, changed."], ["g:One."]]);
  });
});
