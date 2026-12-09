// Ports of the #[test]s in Desktop/src-tauri/src/session.rs (session rules) and the same_text tests
// in Desktop/src-tauri/src/text_access/mod.rs. Desktop's tests wait on a paused tokio clock; here
// the caller drives the session: a ticket stands for the auto-check timer (5 s, or 3 s with the basic
// check off: autoCheckDelay), `run` for the request.
import { describe, expect, it } from "vitest";
import type { Correction } from "../../../src/core/api-types";
import { replaceRange } from "../../../src/core/issue";
import {
  autoCheckDelay,
  cards,
  CheckSession,
  followEdit,
  toIssues,
  checkedPart,
  diff,
  shiftWindow,
  longEnough,
  marks,
  MAX_MARKS,
  PARKED_FOR_MS,
  sameText,
  TRIGGER_BUTTON,
  type AutoTicket,
  type CheckOutcome,
  type CheckRequest,
} from "../../../src/core/session";

type Answer = (part: string) => CheckOutcome;

interface FakeApi {
  calls: number;
  answer: Answer;
}

function correction(t: string, original: string, replacement: string): Partial<Correction> {
  const start = t.indexOf(original);
  return {
    error_type: "grammar",
    original,
    replacement,
    start_index: start,
    end_index: start + original.length,
    explanation: "fix",
    confidence: 0.9,
  };
}

function answering(f: (t: string) => Partial<Correction>[]): FakeApi {
  return { calls: 0, answer: (t) => ({ ok: true, response: { original: t, corrections: f(t) }, requestId: "req-1" }) };
}

function fake(): FakeApi {
  return answering((t) => {
    const c: Partial<Correction>[] = [];
    if (t.includes("has")) c.push(correction(t, "has", "have"));
    if (t.includes(" a apple")) c.push(correction(t, "a apple", "an apple"));
    return c;
  });
}

function session(now?: () => number): CheckSession {
  const s = new CheckSession(now ? { now } : {});
  s.setAutoCheck(true);
  return s;
}

/** Sends `req` (and the plan-limit retry, if any) to the fake server. */
function run(s: CheckSession, api: FakeApi, req: CheckRequest | null): void {
  let r = req;
  while (r) {
    api.calls++;
    r = s.finishCheck(r, api.answer(r.part));
  }
}

/** The auto-check timer fires. */
function settle(s: CheckSession, api: FakeApi, ticket: AutoTicket | null | undefined): void {
  if (ticket) run(s, api, s.runScheduled(ticket));
}

function idOf(s: CheckSession, original: string): number {
  const found = s.state.issues.find((i) => i.original === original);
  if (!found) throw new Error(`no fix for ${original}`);
  return found.id;
}

function originals(s: CheckSession): string[] {
  return s.state.issues.map((i) => i.original);
}

describe("session (port of session.rs)", () => {
  it("checks after typing stops, once", () => {
    const api = fake();
    const s = session();
    const first = s.setText("I has an");
    const second = s.setText("I has a apple");
    expect(first && s.runScheduled(first)).toBeNull(); // the earlier timer was replaced
    expect(api.calls).toBe(0);
    settle(s, api, second);
    expect(api.calls).toBe(1);
    const st = s.state;
    expect(st.status).toBe("ready");
    expect(st.issues).toHaveLength(2);
    expect(st.requestId).toBe("req-1");
  });

  it("control and bidi characters in a fix drop the fix", () => {
    const api = answering((t) => [
      correction(t, "has", "have\u0008\u0008\u0008"),
      correction(t, "a apple", "an ‮elppa"),
      correction(t, "I", "We"),
    ]);
    const s = session();
    settle(s, api, s.setText("I has a apple"));
    expect(s.state.issues.map((i) => i.replacement)).toEqual(["We"]);
  });

  it("a fix that removes a list bullet is not offered", () => {
    const api = answering((t) => [correction(t, "•This", "This"), correction(t, "teh", "the")]);
    const s = session();
    settle(s, api, s.setText("Notes:\n•This is teh list"));
    expect(originals(s)).toEqual(["teh"]);
  });

  it("huge server offsets do not panic", () => {
    const api = answering((t) => [{ ...correction(t, "has", "have"), start_index: Number.MAX_SAFE_INTEGER, end_index: Number.MAX_SAFE_INTEGER }]);
    const s = session();
    settle(s, api, s.setText("I has a apple"));
    expect(s.state.status).toBe("ready");
  });

  it("typing elsewhere keeps the other fixes", () => {
    const api = fake();
    const s = session();
    s.setAutoCheck(false);
    s.setText("I has a apple");
    run(s, api, s.check(TRIGGER_BUTTON));
    expect(s.setText("Today I has a apple")).toBeNull();
    let st = s.state;
    expect(st.status).toBe("ready");
    expect(st.issues).toHaveLength(2);
    const has = st.issues.find((i) => i.original === "has");
    expect([has?.start, has?.end]).toEqual([8, 11]);
    // The user fixed one word themselves: only that fix goes.
    s.setText("Today I have a apple");
    st = s.state;
    expect(st.issues.map((i) => i.original)).toEqual(["a apple"]);
    expect(api.calls).toBe(1);
  });

  it("coming back to a field brings its fixes back without a check", () => {
    const api = fake();
    const s = session();
    settle(s, api, s.setText("I has a apple"));
    s.dismiss(idOf(s, "has"));
    s.park("field-a");
    expect(s.state.issues).toHaveLength(0);
    expect(s.resume("field-b", "Other text here")).toBeNull();
    s.setText("Other text here");
    s.park("field-b");
    const back = s.resume("field-a", "I has a apple");
    expect(back).not.toBeNull();
    expect(originals(s)).toEqual(["a apple"]); // the dismissed fix stays away
    settle(s, api, back?.ticket);
    expect(api.calls).toBe(1); // not checked again
  });

  it("a recreated field is found by its text and edits made away are followed", () => {
    const api = fake();
    const s = session();
    s.setAutoCheck(false);
    s.setText("I has a apple");
    run(s, api, s.check(TRIGGER_BUTTON));
    s.park("old-key");
    expect(s.resume("new-key", "I has a apple")).not.toBeNull();
    expect(s.state.issues).toHaveLength(2);
    s.park("new-key");
    expect(s.resume("new-key", "I have a apple")).not.toBeNull();
    expect(s.state.issues).toHaveLength(1);
  });

  it("a field with nothing left to fix and old fields are not kept", () => {
    let now = 1_000_000;
    const api = fake();
    const s = session(() => now);
    settle(s, api, s.setText("I has a apple"));
    for (const id of s.issueIdsBackToFront()) s.accept(id);
    s.park("done");
    expect(s.resume("done", "I have an apple")).toBeNull();
    settle(s, api, s.setText("I has a apple"));
    s.park("old");
    now += PARKED_FOR_MS + 1_000;
    expect(s.resume("old", "I has a apple")).toBeNull(); // expired
    settle(s, api, s.setText("I has a apple"));
    s.park("x");
    s.forgetAll();
    expect(s.resume("x", "I has a apple")).toBeNull(); // signed out
  });

  it("unchanged text is not checked again", () => {
    const api = fake();
    const s = session();
    settle(s, api, s.setText("I has a apple"));
    settle(s, api, s.setText("I has a apple"));
    run(s, api, s.check(TRIGGER_BUTTON));
    expect(api.calls).toBe(1);
  });

  it("the editor's rewording of a fix keeps the results", () => {
    const api = fake();
    const s = session();
    settle(s, api, s.setText("I has a apple"));
    s.accept(idOf(s, "has"));
    // The editor turns the typed text into its own quotes / line endings; the fix just made stays.
    settle(s, api, s.setText("I have a apple\r\n"));
    const st = s.state;
    expect(api.calls).toBe(1); // not checked again
    expect(st.text).toBe("I have a apple\r\n");
    expect(st.issues).toHaveLength(1);
    expect(st.issues[0]?.original).toBe("a apple");
    expect(st.undoText).toBe("I has a apple");
  });

  it("issues in a long document land on the full text", () => {
    const api = fake();
    const s = session();
    const filler = "fine text. ".repeat(500); // 5 500 chars
    const text = `${filler}\nI has a apple`;
    settle(s, api, s.setText(text, text.length));
    const st = s.state;
    expect(st.status).toBe("ready");
    const has = st.issues.find((i) => i.original === "has");
    expect(has && text.slice(has.start, has.end)).toBe("has");
  });

  it("short text is not auto-checked", () => {
    const api = fake();
    const s = session();
    const ticket = s.setText("hi");
    expect(ticket).toBeNull();
    settle(s, api, ticket);
    expect(api.calls).toBe(0);
    expect(s.state.status).toBe("idle");
  });

  it("an answer for old text is ignored", () => {
    const api = fake();
    const s = session();
    const ticket = s.setText("I has a apple");
    const req = ticket ? s.runScheduled(ticket) : null; // request in flight
    s.setText("I has a apple pie");
    expect(req).not.toBeNull();
    if (req) expect(s.finishCheck(req, api.answer(req.part))).toBeNull();
    const st = s.state;
    expect(st.text).toBe("I has a apple pie");
    expect(st.issues).toHaveLength(0);
  });

  it("accept returns the edit and shifts the rest", () => {
    const s = session();
    settle(s, fake(), s.setText("I has a apple"));
    const applied = s.accept(idOf(s, "has"));
    expect(applied?.after).toBe("I have a apple");
    expect(applied?.edits).toEqual([{ start: 2, end: 5, original: "has", replacement: "have" }]);
    const st = s.state;
    expect(st.undoText).toBe("I has a apple");
    const rest = st.issues[0];
    expect([rest?.start, rest?.end]).toEqual([7, 14]);
    expect(st.text.slice(7, 14)).toBe("a apple");
  });

  it("a new version replaces the text in one undo step", () => {
    const s = session();
    settle(s, fake(), s.setText("I has a apple"));
    const applied = s.replaceText("I have one apple.");
    expect(applied?.edits).toHaveLength(1);
    const e = applied?.edits[0];
    if (applied && e) expect(replaceRange(applied.before, e.start, e.end, e.replacement)).toBe("I have one apple.");
    expect(s.state.issues).toHaveLength(0);
    expect(s.state.text).toBe("I have one apple.");
    expect(s.undo()?.applied.after).toBe("I has a apple");
    expect(s.replaceText("I has a apple")).toBeNull();
  });

  it("accepting one by one back to front is one undo step", () => {
    const s = session();
    settle(s, fake(), s.setText("I has a apple"));
    const depth = s.undoDepth();
    const ids = s.issueIdsBackToFront();
    expect(ids).toHaveLength(2);
    const starts = ids.map((id) => s.state.issues.find((i) => i.id === id)?.start ?? -1);
    expect(starts[0]).toBeGreaterThan(starts[1] ?? Infinity);
    for (const id of ids) expect(s.accept(id)).not.toBeNull();
    expect(s.state.text).toBe("I have an apple");
    s.squashUndo(depth);
    expect(s.state.undoText).toBe("I has a apple");
    expect(s.undo()?.applied.after).toBe("I has a apple");
    expect(s.undo()).toBeNull();
  });

  it("accept all goes back to front", () => {
    const s = session();
    settle(s, fake(), s.setText("I has a apple"));
    const applied = s.acceptAll();
    expect(applied?.after).toBe("I have an apple");
    const [first, second] = applied?.edits ?? [];
    expect(first && second && first.start > second.start).toBe(true);
    let t = applied?.before ?? "";
    for (const e of applied?.edits ?? []) t = replaceRange(t, e.start, e.end, e.replacement);
    expect(t).toBe(applied?.after);
    expect(s.state.issues).toHaveLength(0);
  });

  it("dismissed fix stays away and is reported", () => {
    const api = fake();
    const s = session();
    settle(s, api, s.setText("I has a apple"));
    s.dismiss(idOf(s, "has"));
    settle(s, api, s.setText("I has a apple!"));
    expect(s.state.issues.every((i) => i.original !== "has")).toBe(true);
    const report = s.suggestionReport();
    expect(report.some((r) => r.original === "has" && r.status === "dismissed")).toBe(true);
    expect(report.some((r) => r.status === "pending")).toBe(true);
  });

  it("undo and redo step through Yigly's changes", () => {
    const s = session();
    settle(s, fake(), s.setText("I has a apple"));
    expect(s.acceptAll()).not.toBeNull();
    expect(s.undo()?.applied.after).toBe("I has a apple");
    expect(s.state.redoText).toBe("I have an apple");
    expect(s.redo()?.applied.after).toBe("I have an apple");
    expect(s.undo()).not.toBeNull();
    expect(s.undo()).toBeNull();
  });

  it("plan limit error is flagged", () => {
    const api: FakeApi = {
      calls: 0,
      answer: () => ({ ok: false, error: { message: "Out of words", code: "WORD_LIMIT_REACHED", status: 429, details: null } }),
    };
    const s = session();
    settle(s, api, s.setText("I has a apple"));
    const st = s.state;
    expect(st.status).toBe("error");
    expect(st.planLimit).toBe(true);
    expect(st.error).toBe("Out of words");
  });

  it("Premium's fair-use pause is an error but not a plan limit (no See plans)", () => {
    const api: FakeApi = {
      calls: 0,
      answer: () => ({ ok: false, error: { message: "AI is back at 18:40", code: "WORD_LIMIT_REACHED", status: 429, details: { scope: "fair-use" } } }),
    };
    const s = session();
    settle(s, api, s.setText("I has a apple"));
    expect(s.state).toMatchObject({ status: "error", planLimit: false, error: "AI is back at 18:40" });
  });

  it("clearError forgets a failed check so the text can be checked again (EXT-1)", () => {
    const failing: FakeApi = { calls: 0, answer: () => ({ ok: false, error: { message: "Sign in", code: null, status: null, details: null } }) };
    const s = session();
    settle(s, failing, s.setText("I has a apple"));
    expect(s.state.status).toBe("error");
    s.clearError();
    expect(s.state).toMatchObject({ status: "idle", error: null, errorCode: null, planLimit: false });
    const api = fake();
    run(s, api, s.check());
    expect(originals(s)).toEqual(["has", "a apple"]);
  });

  it("a plan's smaller limit is learned and the window shrinks", () => {
    const inner = fake();
    const api: FakeApi = {
      calls: 0,
      answer: (t) =>
        t.length > 500
          ? {
              ok: false,
              error: {
                message: "Your plan checks up to 500 characters at a time.",
                code: "TEXT_TOO_LONG_FOR_PLAN",
                status: 413,
                details: { maxChars: 500, length: 2000, plan: "free" },
              },
            }
          : inner.answer(t),
    };
    const s = session();
    const text = `${"fine text. ".repeat(100)}\nI has a apple`; // 1 100 chars, two paragraphs
    settle(s, api, s.setText(text, text.length));
    const st = s.state;
    expect(st.status).toBe("ready");
    expect(api.calls).toBe(2); // refused once, then the smaller window
    expect(st.issues.some((i) => i.original === "has")).toBe(true);
    // The next check goes straight to the smaller window.
    settle(s, api, s.setText(`${text}!`, text.length + 1));
    expect(api.calls).toBe(3);
  });

  it("restore puts the fixes back after a failed write", () => {
    const s = session();
    settle(s, fake(), s.setText("I has a apple"));
    const before = s.state;
    const snap = s.snapshot();
    expect(s.accept(before.issues[0]?.id ?? -1)).not.toBeNull();
    s.restore(snap);
    expect(s.state).toEqual(before);
  });

  it("diff finds the smallest edit", () => {
    const a = diff("I have an apple", "I has a apple");
    expect(a.edits).toHaveLength(1);
    const e = a.edits[0];
    if (e) {
      expect(replaceRange(a.before, e.start, e.end, e.replacement)).toBe(a.after);
      expect(e.end - e.start).toBeLessThan(10);
    }
    expect(diff("same", "same").edits).toHaveLength(0);
  });
});

describe("sameText (port of text_access/mod.rs)", () => {
  it("line endings do not make text different", () => {
    expect(sameText("a\r\nb", "a\nb")).toBe(true);
    expect(sameText("a\rb\r", "a\nb")).toBe(true);
    expect(sameText("a b", "a\nb")).toBe(false);
  });

  it("autocorrected quotes do not make text different", () => {
    expect(sameText("She doesn’t “know”", 'She doesn\'t "know"')).toBe(true);
    expect(sameText("She doesnt", "She doesn't")).toBe(false);
  });
});

describe("session limits", () => {
  it("needs 6 non-blank characters", () => {
    expect(longEnough("  abcde  ")).toBe(false);
    expect(longEnough(" abc def")).toBe(true);
    expect(longEnough("བཀྲ་ཤིས")).toBe(true);
  });

  it("underlines all of 46 fixes, and at most MAX_MARKS", () => {
    for (const [n, drawn] of [[46, 46], [MAX_MARKS + 20, MAX_MARKS]] as const) {
      const text = "teh ".repeat(n);
      const api = answering((t) => Array.from({ length: n }, (_, k) => ({ ...correction(t, "teh", "the"), start_index: k * 4, end_index: k * 4 + 3 })));
      const s = session();
      settle(s, api, s.setText(text));
      expect(s.state.issues).toHaveLength(n);
      expect(marks(s.state)).toHaveLength(drawn);
    }
  });

  it("a cancelled request is ignored even when the text is back", () => {
    const api = fake();
    const s = session();
    s.setAutoCheck(false);
    s.setText("I has a apple");
    const req = s.check(TRIGGER_BUTTON);
    s.setText("I has a apple pie");
    s.setText("I has a apple");
    expect(req && s.finishCheck(req, api.answer(req.part))).toBeNull();
    expect(s.state.status).toBe("idle");
  });
});

describe("plan out of words (EXT-10)", () => {
  const outOfWords: FakeApi = {
    calls: 0,
    answer: () => ({ ok: false, error: { message: "Out of words", code: "WORD_LIMIT_REACHED", status: 429, details: null } }),
  };

  it("stops auto-check until the user clicks the pill", () => {
    const s = session();
    settle(s, outOfWords, s.setText("I has a apple"));
    expect(outOfWords.calls).toBe(1);
    expect(s.autoCheckStopped).toBe(true);
    // Typing more starts no auto-check: each one would be refused and cost a request.
    expect(s.setText("I has a apple today")).toBeNull();
    // A click checks, and auto-check may run again after it.
    const api = fake();
    run(s, api, s.check());
    expect(api.calls).toBe(1);
    expect(s.autoCheckStopped).toBe(false);
    expect(s.setText("I has a apple today!")).not.toBeNull();
  });

  it("a text-too-long refusal does not stop auto-check", () => {
    const tooLong: FakeApi = { calls: 0, answer: () => ({ ok: false, error: { message: "Too long", code: "TEXT_TOO_LONG_FOR_PLAN", status: 413, details: null } }) };
    const s = session();
    settle(s, tooLong, s.setText("I has a apple"));
    expect(s.autoCheckStopped).toBe(false);
  });
});

describe("fixes follow long edits (EXT-15)", () => {
  it("a paragraph typed above a fix does not lose it", () => {
    const s = session();
    s.setText("I has a apple", 13);
    run(s, fake(), s.check());
    expect(originals(s)).toEqual(["has", "a apple"]);
    // 120 characters typed before the fixes: more than anchor's 40-unit search.
    const typed = `${"Dear team, ".repeat(11)}\n\nI has a apple`;
    s.setText(typed, typed.length);
    expect(originals(s)).toEqual(["has", "a apple"]);
    const has = s.state.issues.find((i) => i.original === "has")!;
    expect(typed.slice(has.start, has.end)).toBe("has");
  });

  it("followEdit shifts only the fixes after the edit", () => {
    const issue = (id: number, start: number, end: number, original: string) => ({ id, type: "grammar" as const, start, end, original, replacement: "x", explanation: "", confidence: 1 });
    const before = "ab cd ef";
    const after = "ab XXXXX cd ef";
    const out = followEdit([issue(0, 0, 2, "ab"), issue(1, 3, 5, "cd")], before, after);
    expect(out.map((i) => [i.start, i.end])).toEqual([
      [0, 2],
      [9, 11],
    ]);
    expect(followEdit([issue(0, 0, 2, "ab")], before, before)).toEqual([issue(0, 0, 2, "ab")]);
  });

  it("followEdit drops a fix that adds text where the user typed", () => {
    const issue = (id: number, start: number, end: number, original: string, replacement: string) => ({ id, type: "grammar" as const, start, end, original, replacement, explanation: "", confidence: 1 });
    const before = "Hello world";
    const append = issue(0, 0, 5, "Hello", "Hello,");
    const prepend = issue(1, 6, 11, "world", "the world");
    const change = issue(2, 0, 5, "Hello", "Hi");
    // The user types the comma themselves: the append fix is about that place and goes.
    expect(followEdit([append, change], before, "Hello, world").map((i) => i.id)).toEqual([2]);
    // Typing right before "world" drops the fix that adds text there (and shifts nothing else).
    expect(followEdit([prepend, change], before, "Hello big world").map((i) => i.id)).toEqual([2]);
    // Typing elsewhere keeps both.
    expect(followEdit([append, prepend], before, "Hello world!").map((i) => i.id)).toEqual([0, 1]);
  });

  it("isCurrent tells a running check from one typed over", () => {
    const s = session();
    s.setText("I has a apple", 13);
    const req = s.check()!;
    expect(s.isCurrent(req)).toBe(true);
    s.setText("I has a pear", 12);
    expect(s.isCurrent(req)).toBe(false);
  });
});

describe("possible issues (EXT-5)", () => {
  const TEXT = "ཡིག་གེ་ཡིན་པས་བཀྲ་ཤིས།";
  function flagging(): FakeApi {
    return {
      calls: 0,
      answer: (t) => ({
        ok: true,
        requestId: "req-1",
        response: {
          original: t,
          corrections: [correction(t, "ཡིག་གེ", "ཡི་གེ")],
          possibleIssues: [
            { rule_id: "r1", error_type: "grammar", original: "ཡིན་པས", options: ["ཡིན་པའི", "ཡིན་ནས"], start_index: t.indexOf("ཡིན་པས"), end_index: t.indexOf("ཡིན་པས") + 6, explanation: "Unsure" },
          ],
        },
      }),
    };
  }

  it("are shown after the corrections with their options", () => {
    const s = session();
    s.setText(TEXT, 0);
    run(s, flagging(), s.check());
    const list = cards(s.state);
    expect(list.map((c) => [c.original, c.options])).toEqual([
      ["ཡིག་གེ", undefined],
      ["ཡིན་པས", ["ཡིན་པའི", "ཡིན་ནས"]],
    ]);
  });

  it("drop unsafe, repeated and no-op options; advice without options is kept", () => {
    const issues = toIssues({
      original: "abc def",
      possibleIssues: [
        { original: "abc", options: ["abc", "ab\u202ec", "abd", "abd", "x".repeat(500)], start_index: 0, end_index: 3, error_type: "spelling" },
        { original: "def", options: [], start_index: 4, end_index: 7 },
        { original: "", options: ["z"], start_index: 0, end_index: 0 },
      ],
    });
    expect(issues.map((i) => [i.original, i.replacement, i.options, i.type])).toEqual([
      ["abc", "abd", ["abd"], "spelling"],
      ["def", "def", [], "grammar"],
    ]);
  });

  it("are applied only with one of their options", () => {
    const s = session();
    s.setText(TEXT, 0);
    run(s, flagging(), s.check());
    const id = idOf(s, "ཡིན་པས");
    expect(s.accept(id)).toBeNull();
    expect(s.accept(id, "ཡིན་ཏེ")).toBeNull();
    expect(originals(s)).toContain("ཡིན་པས"); // still offered
    expect(s.accept(id, "ཡིན་ནས")?.after).toBe("ཡིག་གེ་ཡིན་ནས་བཀྲ་ཤིས།");
    expect(s.suggestionReport().find((r) => r.original === "ཡིན་པས")).toMatchObject({ replacement: "ཡིན་ནས", status: "accepted" });
  });

  it("are left out of Accept all", () => {
    const s = session();
    s.setText(TEXT, 0);
    run(s, flagging(), s.check());
    expect(s.issueIdsBackToFront()).toEqual([idOf(s, "ཡིག་གེ")]);
    expect(s.acceptAll()?.after).toBe("ཡི་གེ་ཡིན་པས་བཀྲ་ཤིས།");
    expect(originals(s)).toEqual(["ཡིན་པས"]);
  });

  it("Keep as is keeps the flag away on the next check", () => {
    const s = session();
    s.setText(TEXT, 0);
    const api = flagging();
    run(s, api, s.check());
    s.dismiss(idOf(s, "ཡིན་པས"));
    s.setText(`${TEXT} `, 0);
    run(s, api, s.check());
    expect(originals(s)).toEqual(["ཡིག་གེ"]);
  });
});

describe("checked window for feedback (EXT-14)", () => {
  /** A long email: 30 paragraphs of 200 characters; the second-to-last one has a mistake. */
  function longText(): string {
    const paras = Array.from({ length: 30 }, (_, i) => `Paragraph ${String(i).padStart(2, "0")} `.padEnd(199, "x"));
    paras[28] = "I has a apple. ".padEnd(199, "y");
    return paras.join("\n");
  }

  it("feedback text is the part that was checked, not the whole field", () => {
    const text = longText();
    const s = session();
    s.setText(text, text.length);
    const api = fake();
    run(s, api, s.check());
    expect(originals(s)).toEqual(["has", "a apple"]);
    const part = checkedPart(s.state);
    expect(part.length).toBeLessThanOrEqual(5_000);
    expect(part.length).toBeLessThan(text.length);
    expect(text.endsWith(part)).toBe(true);
    expect(part).not.toContain("Paragraph 00");
  });

  it("the part follows accepted fixes and typing", () => {
    const text = longText();
    const s = session();
    s.setText(text, text.length);
    run(s, fake(), s.check());
    const before = checkedPart(s.state);
    s.accept(idOf(s, "has"));
    expect(checkedPart(s.state)).toBe(before.replace("I has", "I have"));
    // Typing before the window moves it; the checked part stays the same words.
    const typed = `Hi! ${s.state.text}`;
    s.setText(typed, typed.length);
    expect(checkedPart(s.state)).toBe(before.replace("I has", "I have"));
  });

  it("a short text's part is the whole text", () => {
    const s = session();
    s.setText("I has a apple", 13);
    run(s, fake(), s.check());
    expect(checkedPart(s.state)).toBe("I has a apple");
  });

  it("shiftWindow moves, grows and shrinks", () => {
    expect(shiftWindow({ start: 10, end: 20 }, 0, 2, 5)).toEqual({ start: 13, end: 23 });
    expect(shiftWindow({ start: 10, end: 20 }, 20, 25, 0)).toEqual({ start: 10, end: 20 });
    expect(shiftWindow({ start: 10, end: 20 }, 12, 14, 6)).toEqual({ start: 10, end: 24 });
    expect(shiftWindow({ start: 10, end: 20 }, 5, 25, 0)).toBeNull();
    expect(shiftWindow(null, 0, 1, 1)).toBeNull();
  });
});

describe("basic check (local rules)", () => {
  const basicAnswer = (t: string, original: string, replacement: string) => ({ original: t, corrections: [correction(t, original, replacement)] });

  it("shows its fixes before any full check, marked as basic", () => {
    const s = session();
    s.setAutoCheck(false);
    s.setText("I has a apple");
    s.finishBasic("I has a apple", basicAnswer("I has a apple", "a apple", "an apple"));
    const st = s.state;
    expect(st.issues.map((i) => [i.original, i.basic])).toEqual([["a apple", true]]);
    expect(st.status).toBe("idle");
    expect(cards(st)[0]?.basic).toBe(true);
  });

  it("is thrown away when the text changed, a full check runs, or the full check already checked it", () => {
    const s = session();
    s.setAutoCheck(false);
    s.setText("I has a apple");
    s.setText("I has a apple!");
    s.finishBasic("I has a apple", basicAnswer("I has a apple", "a apple", "an apple"));
    expect(s.state.issues).toEqual([]);

    const req = s.check();
    s.finishBasic("I has a apple!", basicAnswer("I has a apple!", "a apple", "an apple"));
    expect(s.state.issues).toEqual([]); // checking: the full answer is coming
    s.finishCheck(req!, fake().answer(req!.part));
    s.finishBasic("I has a apple!", basicAnswer("I has a apple!", "has", "had"));
    expect(s.state.issues.map((i) => [i.original, i.replacement, i.basic])).toEqual([
      ["has", "have", undefined],
      ["a apple", "an apple", undefined],
    ]);
  });

  it("an 'AI is down' rules answer is shown like basic fixes and the text stays unchecked", () => {
    const s = session();
    s.setAutoCheck(false);
    s.setText("I has a apple");
    const req = s.check();
    s.finishCheck(req!, { ok: true, response: { ...basicAnswer("I has a apple", "a apple", "an apple"), fallback: "rules" }, requestId: "r1" });
    expect(s.state.issues.map((i) => [i.original, i.basic])).toEqual([["a apple", true]]);
    expect(s.state.status).toBe("idle");
    expect(s.state.checkedText).not.toBe("I has a apple");
    expect(s.check()).not.toBeNull(); // Check now asks the AI again
  });

  // Review H1: the rules answer replaced the basic fixes (English with QUICK_ENGLISH_ENABLED off comes
  // back empty), so the AI being down showed less than a plain error.
  // Owner's request 2026-11-26: past Premium's fair-use limit the card says when AI is back.
  it("a rules answer for the fair-use limit keeps the time AI is back until the next check", () => {
    const s = session();
    s.setAutoCheck(false);
    s.setText("I has a apple");
    const resetAt = "2026-11-30T18:40:00.000Z";
    const req = s.check();
    s.finishCheck(req!, {
      ok: true,
      response: { original: "I has a apple", corrections: [], fallback: "rules", fairUse: { limited: true, resetAt } },
      requestId: "r1",
    });
    expect(s.state.fallback).toBe(true);
    expect(s.state.aiBackAt).toBe(resetAt);
    s.check();
    expect(s.state.aiBackAt).toBeNull();
  });

  it("an empty 'AI is down' answer keeps the basic fixes and says the AI is unavailable", () => {
    const s = session();
    s.setAutoCheck(false);
    s.setText("I has a apple");
    s.finishBasic("I has a apple", basicAnswer("I has a apple", "a apple", "an apple"));
    const req = s.check();
    s.finishCheck(req!, { ok: true, response: { original: "I has a apple", corrections: [], fallback: "rules" }, requestId: "r1" });
    expect(s.state.issues.map((i) => [i.original, i.basic])).toEqual([["a apple", true]]);
    expect(s.state.fallback).toBe(true);
    expect(s.state.aiBackAt).toBeNull();
    expect(s.state.status).toBe("idle");
    expect(s.state.checkedText).toBeNull();
    // The next check clears the note; an AI answer replaces the basic fixes as usual.
    run(s, answering((t) => [correction(t, "has", "have")]), s.check());
    expect(s.state.fallback).toBe(false);
    expect(s.state.issues.map((i) => [i.original, i.basic])).toEqual([["has", undefined]]);
  });

  it("an 'AI is down' answer adds only the server's fixes that do not overlap the shown ones", () => {
    const s = session();
    s.setAutoCheck(false);
    s.setText("I has a apple");
    s.finishBasic("I has a apple", basicAnswer("I has a apple", "a apple", "an apple"));
    const req = s.check();
    const t = "I has a apple";
    s.finishCheck(req!, { ok: true, response: { original: t, corrections: [correction(t, "has", "have"), correction(t, "apple", "pear")], fallback: "rules" }, requestId: "r1" });
    expect(s.state.issues.map((i) => [i.original, i.basic])).toEqual([
      ["has", true],
      ["a apple", true],
    ]);
  });

  it("the full check replaces basic fixes; a failed full check keeps them", () => {
    const s = session();
    s.setAutoCheck(false);
    s.setText("I has a apple");
    s.finishBasic("I has a apple", basicAnswer("I has a apple", "a apple", "an apple"));
    const failed = s.check();
    s.finishCheck(failed!, { ok: false, error: { message: "offline", code: null, status: null, details: null } });
    expect(s.state.status).toBe("error");
    expect(originals(s)).toEqual(["a apple"]);
    const req = s.check();
    run(s, answering((t) => [correction(t, "has", "have")]), req);
    expect(s.state.issues.map((i) => [i.original, i.basic])).toEqual([["has", undefined]]);
  });

  it("replaces earlier basic fixes, keeps the full check's, and skips basic fixes on the same words", () => {
    const s = session();
    s.setAutoCheck(false);
    s.setText("I has a apple");
    run(s, answering((t) => [correction(t, "has", "have")]), s.check());
    s.setText("I has a apple today");
    s.finishBasic("I has a apple today", { original: "I has a apple today", corrections: [correction("I has a apple today", "has", "had"), correction("I has a apple today", "a apple", "an apple")] });
    const st = s.state;
    expect(st.issues.map((i) => [i.original, i.replacement, i.basic])).toEqual([
      ["has", "have", undefined],
      ["a apple", "an apple", true],
    ]);
    expect(new Set(st.issues.map((i) => i.id)).size).toBe(2);
    s.finishBasic("I has a apple today", { original: "I has a apple today", corrections: [] });
    expect(originals(s)).toEqual(["has"]);
  });

  it("accepting a basic fix leaves the text unchecked, so the pill still runs the full check", () => {
    const s = session();
    s.setAutoCheck(false);
    s.setText("I has a apple");
    s.finishBasic("I has a apple", basicAnswer("I has a apple", "a apple", "an apple"));
    expect(s.accept(idOf(s, "a apple"))?.after).toBe("I has an apple");
    expect(s.state.checkedText).toBeNull();
    expect(s.check()).not.toBeNull();
  });

  it("accepting a full-check fix still counts as checked", () => {
    const s = session();
    s.setAutoCheck(false);
    s.setText("I has a apple");
    run(s, fake(), s.check());
    s.accept(idOf(s, "has"));
    expect(s.state.checkedText).toBe("I have a apple");
    expect(s.check()).toBeNull();
  });

  it("feedback reports only the full check's suggestions, not basic ones", () => {
    const s = session();
    s.setAutoCheck(false);
    const t = "I has a apple";
    s.setText(t);
    s.finishBasic(t, { original: t, corrections: [correction(t, "a apple", "an apple")] });
    s.accept(idOf(s, "a apple"));
    const t2 = "I has an apple, I has.";
    s.setText(t2);
    s.finishBasic(t2, { original: t2, corrections: [correction(t2, "I has.", "I have.")] });
    run(s, answering((x) => [correction(x, "has", "have")]), s.check());
    expect(s.suggestionReport()).toEqual([{ original: "has", replacement: "have", type: "grammar", status: "pending" }]);
  });

  it("a dismissed basic fix does not come back; clearBasic removes the rest", () => {
    const s = session();
    s.setAutoCheck(false);
    const t = "I has a apple";
    s.setText(t);
    s.finishBasic(t, { original: t, corrections: [correction(t, "has", "have"), correction(t, "a apple", "an apple")] });
    s.dismiss(idOf(s, "has"));
    s.finishBasic(t, { original: t, corrections: [correction(t, "has", "have"), correction(t, "a apple", "an apple")] });
    expect(originals(s)).toEqual(["a apple"]);
    s.clearBasic();
    expect(s.state.issues).toEqual([]);
  });
});

// Owner report: obvious misspellings lost their underline once the AI answered without them.
describe("the basic check's misspelt words after the full check", () => {
  const TYPOS = "I has speeling chekcing and flickeing";
  const spelling = (t: string, words: string[]) => ({
    original: t,
    corrections: [],
    possibleIssues: words.map((w) => ({ error_type: "spelling" as const, original: w, options: ["x" + w], start_index: t.indexOf(w), end_index: t.indexOf(w) + w.length })),
  });
  const shown = (s: CheckSession) => s.state.issues.map((i) => [i.original, i.basic === true]);
  const checked = (t: string, words: string[], answer: (t: string) => Partial<Correction>[], caret: number | null = null) => {
    const s = session();
    s.setAutoCheck(false);
    s.setText(t, caret);
    s.finishBasic(t, spelling(t, words));
    run(s, answering(answer), s.check());
    return s;
  };

  it("stay where no AI fix is, as possible issues that Accept all leaves alone", () => {
    const s = checked(TYPOS, ["speeling", "chekcing", "flickeing"], (t) => [correction(t, "has", "have"), correction(t, "chekcing", "checking")]);
    expect(shown(s)).toEqual([
      ["has", false],
      ["speeling", true],
      ["chekcing", false],
      ["flickeing", true],
    ]);
    expect(new Set(s.state.issues.map((i) => i.id)).size).toBe(4);
    expect(s.suggestionReport().map((r) => r.original).sort()).toEqual(["chekcing", "has"]);
    const applied = s.acceptAll()!;
    expect(applied.after).toBe("I have speeling checking and flickeing");
    expect(shown(s)).toEqual([
      ["speeling", true],
      ["flickeing", true],
    ]);
    expect(s.state.checkedText).toBe(applied.after);
    // A later edit keeps the untouched word's underline.
    s.setText(applied.after + " agian");
    expect(shown(s)).toContainEqual(["flickeing", true]);
  });

  it("stay outside the part of a long text that was checked", () => {
    const long = `speeling ${"word ".repeat(1000)}\nchekcing end`;
    const s = checked(long, ["speeling", "chekcing"], () => [], long.length);
    expect(s.state.checkedWindow!.start).toBeGreaterThan(0);
    expect(shown(s)).toEqual([
      ["speeling", true],
      ["chekcing", true],
    ]);
  });

  it("go when dismissed, in the dictionary, or covered by an AI fix that adds letters", () => {
    const t = "my appd speeling is bad";
    const s = session();
    s.setAutoCheck(false);
    s.setText(t);
    s.finishBasic(t, spelling(t, ["appd", "speeling", "bad"]));
    s.dismiss(idOf(s, "speeling"));
    s.setDictionary(["bad"]);
    const at = t.indexOf("appd") + 4;
    run(s, answering(() => [{ ...correction(t, "appd", "ed"), original: "", start_index: at, end_index: at }]), s.check());
    expect(s.state.issues.filter((i) => i.basic)).toEqual([]);
  });
});

describe("autoCheckDelay", () => {
  it("waits 5 s when the basic check covers the wait, and the old 3 s when it is off", () => {
    expect(autoCheckDelay(true)).toBe(5_000);
    expect(autoCheckDelay(false)).toBe(3_000);
  });
});
