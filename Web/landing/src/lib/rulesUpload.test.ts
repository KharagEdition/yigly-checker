import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ upload: vi.fn() }));
vi.mock("./api-client", () => ({ apiClient: { uploadRulesResults: api.upload } }));

import type { BasicAnswer } from "../../../../shared/basic-check/basic";
import { RULES_UPLOAD_IDLE_MS, type RulesUploadBatch } from "../../../../shared/basic-check/rules-upload";
import { composeAnswer, createWebRulesUploader, EDITOR_FIELD_ID, sendRulesBatch } from "./rulesUpload";

/** The instant check's answer for `text`: "wnat" → "want" where it occurs. */
const answerFor = (text: string): BasicAnswer => {
  const at = text.indexOf("wnat");
  return { original: text, corrections: at < 0 ? [] : [{ error_type: "spelling", original: "wnat", replacement: "want", start_index: at, end_index: at + 4 }] };
};

let sent: RulesUploadBatch[];
let online: boolean;
let signedIn: boolean;
const make = () =>
  createWebRulesUploader({
    isSignedIn: () => signedIn,
    isOnline: () => online,
    send: async (b) => {
      sent.push(b);
    },
  });

beforeEach(() => {
  vi.useFakeTimers();
  sent = [];
  online = true;
  signedIn = true;
  api.upload.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("web rules upload", () => {
  it("sends only the final text, once, after the idle time (not one upload per typing pause)", async () => {
    const up = make();
    for (const text of ["i", "i wnat", "i wnat to", "i wnat to go home."]) {
      up.update(EDITOR_FIELD_ID, text, answerFor(text));
      await vi.advanceTimersByTimeAsync(1000);
    }
    expect(sent).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(RULES_UPLOAD_IDLE_MS);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ platform: "web" });
    expect(sent[0]!.items).toHaveLength(1);
    expect(sent[0]!.items[0]).toMatchObject({
      text: "i wnat to go home.",
      trigger: "idle",
      fieldId: EDITOR_FIELD_ID,
      language: "en",
      fixes: [{ start: 2, end: 6, original: "wnat", replacement: "want", kind: "fix" }],
    });
    await vi.advanceTimersByTimeAsync(RULES_UPLOAD_IDLE_MS * 3);
    expect(sent).toHaveLength(1);
  });

  it("an AI check of the text sends it at once", async () => {
    const up = make();
    up.update(EDITOR_FIELD_ID, "i wnat it", answerFor("i wnat it"));
    expect(await up.settle(EDITOR_FIELD_ID, "ai_check")).toBe(1);
    expect(sent.map((b) => b.items.map((i) => [i.text, i.trigger]))).toEqual([[["i wnat it", "ai_check"]]]);
    await vi.advanceTimersByTimeAsync(RULES_UPLOAD_IDLE_MS * 2);
    expect(sent).toHaveLength(1); // the idle timer does not send it again
  });

  it("offline: sends nothing, and nothing is sent later when back online", async () => {
    online = false;
    const up = make();
    up.update(EDITOR_FIELD_ID, "i wnat it", answerFor("i wnat it"));
    await vi.advanceTimersByTimeAsync(RULES_UPLOAD_IDLE_MS);
    await up.settle(EDITOR_FIELD_ID, "blur");
    online = true;
    await up.settleAll("close");
    await vi.advanceTimersByTimeAsync(RULES_UPLOAD_IDLE_MS * 2);
    expect(sent).toHaveLength(0);
  });

  it("signed out: sends nothing, and nothing later after signing in", async () => {
    signedIn = false;
    const up = make();
    up.update(EDITOR_FIELD_ID, "one", answerFor("one"));
    await up.settle(EDITOR_FIELD_ID, "blur");
    up.update(EDITOR_FIELD_ID, "two", answerFor("two"));
    await vi.advanceTimersByTimeAsync(RULES_UPLOAD_IDLE_MS);
    signedIn = true;
    await up.settleAll("close");
    expect(sent).toHaveLength(0);
  });

  it("does not send unchanged paragraphs again", async () => {
    const up = make();
    up.update(EDITOR_FIELD_ID, "first para.\nsecond para.", answerFor(""));
    await up.settle(EDITOR_FIELD_ID, "blur");
    up.update(EDITOR_FIELD_ID, "first para.\nsecond para, edited.", answerFor(""));
    await up.settle(EDITOR_FIELD_ID, "blur");
    expect(sent.map((b) => b.items.map((i) => i.text))).toEqual([["first para.", "second para."], ["second para, edited."]]);
  });

  it("forget() (sign-out) drops the pending text", async () => {
    const up = make();
    up.update(EDITOR_FIELD_ID, "secret draft", answerFor("secret draft"));
    up.forget();
    await vi.advanceTimersByTimeAsync(RULES_UPLOAD_IDLE_MS);
    expect(sent).toHaveLength(0);
  });

  it("sendRulesBatch posts with keepalive unless the body is too big for it", async () => {
    const batch = (text: string): RulesUploadBatch => ({ platform: "web", items: [{ text, language: "en", engine: "harper", trigger: "close", fixes: [] }] });
    await sendRulesBatch(batch("short"));
    await sendRulesBatch(batch("x".repeat(70_000)));
    expect(api.upload.mock.calls.map((c) => c[1])).toEqual([true, false]);
    expect(JSON.parse(api.upload.mock.calls[0]![0] as string)).toEqual(batch("short"));
  });
});

describe("composeAnswer", () => {
  it("joins the read paragraphs in order and moves their offsets", () => {
    const answers = new Map([
      ["a wnat", answerFor("a wnat")],
      ["we wnat", answerFor("we wnat")],
    ]);
    const out = composeAnswer(["a wnat", "not read yet", "", "we wnat"], answers)!;
    expect(out.original).toBe("a wnat\nwe wnat");
    expect(out.corrections.map((c) => [c.start_index, c.end_index])).toEqual([
      [2, 6],
      [10, 14],
    ]);
    expect(out.corrections.map((c) => out.original.slice(c.start_index!, c.end_index!))).toEqual(["wnat", "wnat"]);
  });

  it("is null when the rules read nothing", () => {
    expect(composeAnswer(["x"], new Map())).toBeNull();
  });
});
