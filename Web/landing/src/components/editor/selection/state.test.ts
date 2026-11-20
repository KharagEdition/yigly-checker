// @vitest-environment node
import { describe, expect, it } from "vitest";
import { applyFixesToText, canApply, FIX_KEY, initialState, needsRun, reducer, remainingFixes, type Action, type FixItem, type PopupState, type TabId } from "./state";

const run = (state: PopupState, ...actions: Action[]) => actions.reduce(reducer, state);
const opened = () => run(initialState(), { type: "open", range: { from: 1, to: 10 }, text: "has a apple" });

/** A request and its answer in the current generation. */
function answer(state: PopupState, tab: TabId, key: string, data: unknown, req = 1): PopupState {
  const s = reducer(state, { type: "request", tab, key, req, gen: state.gen });
  return reducer(s, { type: "response", tab, key, req, gen: state.gen, data: data as never });
}

const fix = (id: string, start: number, end: number, original: string, suggestion: string, extra: Partial<FixItem> = {}): FixItem => ({ id, start, end, original, suggestion, type: "spelling", explanation: "", ...extra });

describe("selection assist popup: tab state machine", () => {
  it("opens on Fix and asks Fix to run once; other tabs wait for a chip", () => {
    let s = opened();
    expect(s.open).toBe(true);
    expect(s.tab).toBe("fix");
    expect(needsRun(s, true)).toEqual({ tab: "fix", key: FIX_KEY });
    s = reducer(s, { type: "request", tab: "fix", key: FIX_KEY, req: 1, gen: s.gen });
    expect(needsRun(s, true)).toBeNull();
    s = reducer(s, { type: "tab", tab: "rewrite" });
    expect(needsRun(s, true)).toBeNull();
  });

  it("Free and Starter: nothing runs", () => {
    expect(needsRun(opened(), false)).toBeNull();
    expect(canApply(opened(), false)).toBe(false);
  });

  it("keeps every tab's result when switching tabs", () => {
    let s = answer(opened(), "fix", FIX_KEY, { items: [fix("a", 0, 3, "has", "have")] });
    s = answer(s, "rewrite", "formal", ["One.", "Two.", "Three."], 2);
    s = run(s, { type: "tab", tab: "translate" }, { type: "tab", tab: "fix" }, { type: "tab", tab: "rewrite" });
    expect(s.results.fix[FIX_KEY]).toMatchObject({ status: "done" });
    expect(s.results.rewrite.formal).toEqual({ status: "done", data: ["One.", "Two.", "Three."] });
    expect(needsRun({ ...s, tab: "fix" }, true)).toBeNull();
  });

  it("after an apply: follows the new text, clears the other tabs, shows Applied with Undo", () => {
    let s = answer(opened(), "fix", FIX_KEY, { items: [fix("a", 0, 3, "has", "have")] });
    s = answer(s, "translate", "tibetan", { text: "x" }, 2);
    s = reducer(s, { type: "applied", tab: "fix", range: { from: 1, to: 12 }, text: "have an apple", keep: { [FIX_KEY]: { status: "done", data: { items: [] } } }, token: "t1" });
    expect(s.range).toEqual({ from: 1, to: 12 });
    expect(s.text).toBe("have an apple");
    expect(s.results.translate).toEqual({});
    expect(s.results.fix[FIX_KEY]).toEqual({ status: "done", data: { items: [] } });
    expect(s.applied).toBe("fix");
    expect(s.undo).toHaveLength(1);
  });

  it("Undo puts back the text and every tab's result from before the apply (a stack)", () => {
    let s = answer(opened(), "fix", FIX_KEY, { items: [fix("a", 0, 3, "has", "have")] });
    const beforeFix = s.results;
    s = reducer(s, { type: "applied", tab: "fix", range: { from: 1, to: 12 }, text: "have an apple", keep: {}, token: 1 });
    s = run(s, { type: "tab", tab: "translate" });
    s = answer(s, "translate", "tibetan", { text: "ཀ" }, 3);
    const beforeTranslate = s.results;
    s = reducer(s, { type: "applied", tab: "translate", range: { from: 1, to: 3 }, text: "ཀ", keep: s.results.translate, token: 2 });
    expect(s.undo).toHaveLength(2);

    s = reducer(s, { type: "undone", range: { from: 1, to: 12 } });
    expect(s.text).toBe("have an apple");
    expect(s.results).toEqual(beforeTranslate);
    expect(s.tab).toBe("translate");
    expect(s.applied).toBe("fix");

    s = reducer(s, { type: "undone", range: { from: 1, to: 10 } });
    expect(s.text).toBe("has a apple");
    expect(s.results).toEqual(beforeFix);
    expect(s.tab).toBe("fix");
    expect(s.undo).toHaveLength(0);
    expect(reducer(s, { type: "undone", range: { from: 0, to: 0 } })).toBe(s);
  });

  it("an edit outside the range moves it; results stay", () => {
    let s = answer(opened(), "fix", FIX_KEY, { items: [] });
    s = reducer(s, { type: "mapped", range: { from: 5, to: 14 }, text: "has a apple" });
    expect(s.range).toEqual({ from: 5, to: 14 });
    expect(s.stale).toBe(false);
    expect(s.results.fix[FIX_KEY]).toBeDefined();
  });

  it("an edit inside the range marks everything out of date, blocks applying and clears Undo until Check again", () => {
    let s = answer(opened(), "fix", FIX_KEY, { items: [] });
    s = reducer(s, { type: "applied", tab: "fix", range: { from: 1, to: 10 }, text: "has a apple", keep: {}, token: 0 });
    s = reducer(s, { type: "mapped", range: { from: 1, to: 11 }, text: "has a apples" });
    expect(s.stale).toBe(true);
    expect(canApply(s, true)).toBe(false);
    expect(s.undo).toEqual([]);
    expect(needsRun(s, true)).toBeNull();
    // Applying is refused while out of date.
    expect(reducer(s, { type: "applied", tab: "fix", range: { from: 1, to: 2 }, text: "x", keep: {}, token: 0 })).toBe(s);
    s = reducer(s, { type: "recheck", text: "has a apples" });
    expect(s.stale).toBe(false);
    expect(s.text).toBe("has a apples");
    expect(needsRun(s, true)).toEqual({ tab: "fix", key: FIX_KEY });
  });

  it("drops an answer for a selection the user has left, or from an older request", () => {
    let s = opened();
    const gen = s.gen;
    s = reducer(s, { type: "request", tab: "fix", key: FIX_KEY, req: 1, gen });
    s = reducer(s, { type: "select", range: { from: 20, to: 25 }, text: "other" });
    const late = reducer(s, { type: "response", tab: "fix", key: FIX_KEY, req: 1, gen, data: { items: [fix("a", 0, 3, "has", "have")] } });
    expect(late).toBe(s);
    expect(late.results.fix[FIX_KEY]).toBeUndefined();

    // Same generation, but "3 more" replaced the request: the first answer is dropped.
    let r = reducer(s, { type: "request", tab: "rewrite", key: "formal", req: 5, gen: s.gen });
    r = reducer(r, { type: "request", tab: "rewrite", key: "formal", req: 6, gen: s.gen });
    expect(reducer(r, { type: "response", tab: "rewrite", key: "formal", req: 5, gen: s.gen, data: ["old"] })).toBe(r);
    expect(reducer(r, { type: "response", tab: "rewrite", key: "formal", req: 6, gen: s.gen, data: ["new"] }).results.rewrite.formal).toEqual({ status: "done", data: ["new"] });
  });

  it("selecting other text moves the popup and clears all tabs; the open tab stays", () => {
    let s = answer(opened(), "fix", FIX_KEY, { items: [] });
    s = run(s, { type: "tab", tab: "rewrite" });
    s = answer(s, "rewrite", "formal", ["a"], 2);
    s = reducer(s, { type: "select", range: { from: 30, to: 40 }, text: "new words" });
    expect(s.open).toBe(true);
    expect(s.tab).toBe("rewrite");
    expect(s.range).toEqual({ from: 30, to: 40 });
    expect(s.results).toEqual({ fix: {}, rewrite: {}, translate: {}, humanize: {} });
    expect(needsRun({ ...s, tab: "fix" }, true)).toEqual({ tab: "fix", key: FIX_KEY });
  });

  it("a 403 PREMIUM_REQUIRED turns the popup into the upgrade view", () => {
    let s = opened();
    s = reducer(s, { type: "request", tab: "fix", key: FIX_KEY, req: 1, gen: s.gen });
    s = reducer(s, { type: "failed", tab: "fix", key: FIX_KEY, req: 1, gen: s.gen, error: { code: "PREMIUM_REQUIRED", status: 403, message: "Premium" } });
    expect(s.refused).toBe(true);
    expect(canApply(s, true)).toBe(false);
    expect(needsRun(s, true)).toBeNull();
  });

  it("closing forgets everything but the chosen chips", () => {
    let s = run(opened(), { type: "choose", tab: "translate", key: "french" });
    s = reducer(s, { type: "close" });
    expect(s.open).toBe(false);
    expect(s.choice.translate).toBe("french");
    expect(s.undo).toEqual([]);
  });

  it("dismissing a fix removes its card only", () => {
    let s = answer(opened(), "fix", FIX_KEY, { items: [fix("a", 0, 3, "has", "have"), fix("b", 4, 5, "a", "an")] });
    s = reducer(s, { type: "dismiss", id: "a" });
    expect(s.results.fix[FIX_KEY]).toEqual({ status: "done", data: { items: [fix("b", 4, 5, "a", "an")] } });
  });
});

describe("fixes left after an Accept", () => {
  it("move by what was written before them", () => {
    const items = [fix("a", 0, 3, "has", "have"), fix("b", 4, 5, "a", "an"), fix("c", 11, 11, "", ".")];
    const left = remainingFixes(items, [{ id: "a", start: 0, end: 3, written: "have" }]);
    expect(left).toEqual([fix("b", 5, 6, "a", "an"), fix("c", 12, 12, "", ".")]);
    expect(applyFixesToText("has a apple", [{ start: 0, end: 3, written: "have" }])).toBe("have a apple");
    expect(applyFixesToText("have a apple", left.map((l) => ({ ...l, written: l.suggestion })))).toBe("have an apple.");
  });
});

describe("review findings (regressions)", () => {
  it("a request still running when another tab applies is never kept or restored as loading", () => {
    let s = opened();
    s = reducer(s, { type: "request", tab: "fix", key: FIX_KEY, req: 1, gen: s.gen });
    s = reducer(s, { type: "request", tab: "rewrite", key: "funny", req: 2, gen: s.gen });
    s = answer(s, "rewrite", "formal", ["A."], 3);
    s = reducer(s, { type: "applied", tab: "rewrite", range: { from: 1, to: 3 }, text: "A.", keep: s.results.rewrite, token: 0 });
    // The running "funny" request is not kept as loading (its chip can run again).
    expect(s.results.rewrite.funny).toBeUndefined();
    expect(s.results.rewrite.formal?.status).toBe("done");
    s = reducer(s, { type: "undone", range: { from: 1, to: 10 } });
    // Undo does not bring back Fix stuck on loading: Fix runs again.
    expect(s.results.fix[FIX_KEY]).toBeUndefined();
    expect(needsRun({ ...s, tab: "fix" }, true)).toEqual({ tab: "fix", key: FIX_KEY });
  });

  it("an Undo that could not put back exactly the old text follows what is there and drops the old results", () => {
    let s = answer(opened(), "fix", FIX_KEY, { items: [fix("a", 0, 3, "has", "have")] });
    s = reducer(s, { type: "applied", tab: "fix", range: { from: 1, to: 12 }, text: "have an apple", keep: {}, token: 0 });
    s = reducer(s, { type: "undone", range: { from: 1, to: 9 }, text: "has an x" });
    expect(s.text).toBe("has an x");
    expect(s.results).toEqual({ fix: {}, rewrite: {}, translate: {}, humanize: {} });
    expect(needsRun(s, true)).toEqual({ tab: "fix", key: FIX_KEY });
  });
});

