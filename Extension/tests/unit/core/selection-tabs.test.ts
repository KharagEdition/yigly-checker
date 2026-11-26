// The selection popup's tab rules (SELECTION-ASSIST.md §1.2, §5.3) on the pure state machine.
import { describe, expect, it } from "vitest";
import { SelectionTabs, emptySlot } from "../../../src/core/selection-tabs";

type D = { v: string };
const TEXT = "Keep this. i has a apple. Keep that.";
const RANGE = { start: 11, end: 25 }; // "i has a apple."

function opened() {
  const m = new SelectionTabs<D>();
  m.open(TEXT, RANGE);
  return m;
}

describe("SelectionTabs", () => {
  it("opens on Fix with every tab empty; Fix runs when first opened, the others do not", () => {
    const m = opened();
    expect(m.tab).toBe("fix");
    expect(m.selected).toBe("i has a apple.");
    expect(Object.values(m.slots).every((s) => s.status === "empty")).toBe(true);
    expect(m.setTab("rewrite")).toBe(false);
    expect(m.setTab("translate")).toBe(false);
    expect(m.setTab("humanize")).toBe(false);
    expect(m.setTab("fix")).toBe(true);
    m.finish(m.begin("fix"), { ok: true, data: { v: "fixes" } });
    expect(m.setTab("fix")).toBe(false); // already has its result
  });

  it("keeps each tab's result when switching tabs (rule 2)", () => {
    const m = opened();
    m.finish(m.begin("fix"), { ok: true, data: { v: "fixes" } });
    m.setTab("translate");
    m.finish(m.begin("translate", { v: "en" }), { ok: true, data: { v: "translation" } });
    m.setTab("fix");
    m.setTab("translate");
    expect(m.slots.fix.data).toEqual({ v: "fixes" });
    expect(m.slots.translate).toMatchObject({ status: "done", data: { v: "translation" } });
  });

  it("drops an answer for a request replaced since, or for a selection the user left (rule 6)", () => {
    const m = opened();
    const first = m.begin("rewrite", { v: "formal" });
    const second = m.begin("rewrite", { v: "simple" });
    expect(m.finish(first, { ok: true, data: { v: "old" } })).toBe(false);
    expect(m.finish(second, { ok: true, data: { v: "new" } })).toBe(true);
    expect(m.slots.rewrite.data).toEqual({ v: "new" });

    const t = m.begin("fix");
    m.open(TEXT, { start: 0, end: 9 }); // a new selection
    expect(m.finish(t, { ok: true, data: { v: "late" } })).toBe(false);
    expect(m.slots.fix.status).toBe("empty");
  });

  it("a new selection clears every tab and Undo (rule 7)", () => {
    const m = opened();
    m.finish(m.begin("fix"), { ok: true, data: { v: "fixes" } });
    m.applied("fix", TEXT.replace("has", "have"), "i have a apple.", m.slots.fix, m.slots.fix);
    m.open(TEXT, { start: 0, end: 9 });
    expect(m.undoStack).toEqual([]);
    expect(m.slots.fix).toEqual(emptySlot());
    expect(m.range).toEqual({ start: 0, end: 9 });
  });

  it("after an apply: follows the new text, clears the other tabs, marks the applying tab (rule 3)", () => {
    const m = opened();
    m.finish(m.begin("fix"), { ok: true, data: { v: "fixes" } });
    m.setTab("rewrite");
    m.finish(m.begin("rewrite", { v: "formal" }), { ok: true, data: { v: "versions" } });
    const before = { ...m.slots.rewrite };
    const after = "I have an apple.";
    const text = TEXT.slice(0, 11) + after + TEXT.slice(25);
    m.applied("rewrite", text, after, { ...m.slots.rewrite, data: { v: "applied" } }, before);
    expect(m.range).toEqual({ start: 11, end: 11 + after.length });
    expect(m.selected).toBe(after);
    expect(m.slots.fix).toEqual(emptySlot());
    expect(m.slots.rewrite.applied).toBe(true);
    // Chained: Fix runs again on the new text when opened.
    expect(m.setTab("fix")).toBe(true);
  });

  it("Undo is a stack; it writes back only over exactly what was written (rule 4)", () => {
    const m = opened();
    m.finish(m.begin("fix"), { ok: true, data: { v: "fixes" } });
    const fixBefore = { ...m.slots.fix };
    const t1 = TEXT.replace("i has a apple.", "i have an apple.");
    m.applied("fix", t1, "i have an apple.", { ...m.slots.fix, data: { v: "none left" } }, fixBefore, "snapshot");
    m.setTab("translate");
    m.finish(m.begin("translate", { v: "bo" }), { ok: true, data: { v: "bo text" } });
    const trBefore = { ...m.slots.translate };
    const t2 = t1.replace("i have an apple.", "TRANSLATED");
    m.applied("translate", t2, "TRANSLATED", m.slots.translate, trBefore);
    expect(m.undoStack.map((u) => u.tab)).toEqual(["fix", "translate"]);

    // The field was changed by hand where Yigly wrote: no Undo.
    expect(m.undoable(t2.replace("TRANSLATED", "TRANSLATEd"))).toBeNull();
    const top = m.undoable(t2)!;
    expect(top).toMatchObject({ tab: "translate", start: 11, before: "i have an apple.", after: "TRANSLATED" });
    m.undone(t1);
    expect(m.tab).toBe("translate");
    expect(m.slots.translate).toMatchObject({ status: "done", data: { v: "bo text" }, applied: false });
    expect(m.range).toEqual({ start: 11, end: 27 });

    const next = m.undoable(t1)!;
    expect(next).toMatchObject({ tab: "fix", before: "i has a apple.", extra: "snapshot" });
    m.undone(TEXT);
    expect(m.slots.fix.data).toEqual({ v: "fixes" });
    expect(m.range).toEqual(RANGE);
    expect(m.undoable(TEXT)).toBeNull();
  });

  it("an edit before the range shifts it and the Undo steps; after it, nothing moves (§5.3)", () => {
    const m = opened();
    const after = "i have an apple.";
    const t1 = TEXT.replace("i has a apple.", after);
    m.applied("fix", t1, after, m.slots.fix, m.slots.fix);
    const t2 = `Oh. ${t1}`;
    m.textChanged(t2);
    expect(m.stale).toBe(false);
    expect(m.range).toEqual({ start: 15, end: 15 + after.length });
    expect(m.selected).toBe(after);
    expect(m.undoable(t2)).toMatchObject({ start: 15 });
    const t3 = `${t2} More.`;
    m.textChanged(t3);
    expect(m.range).toEqual({ start: 15, end: 15 + after.length });
    expect(m.undoable(t3)).toMatchObject({ start: 15 });
  });

  it("an edit inside the range marks every tab out of date, clears Undo, and Check again starts over (§5.3)", () => {
    const m = opened();
    m.finish(m.begin("fix"), { ok: true, data: { v: "fixes" } });
    m.applied("fix", TEXT, "i has a apple.", m.slots.fix, m.slots.fix);
    const pending = m.begin("rewrite", { v: "formal" });
    m.textChanged(TEXT.replace("apple", "apples"));
    expect(m.stale).toBe(true);
    expect(m.undoStack).toEqual([]);
    expect(m.undoable(TEXT.replace("apple", "apples"))).toBeNull();
    expect(m.selected).toBe("i has a apples.");
    // The request made before the edit is dropped.
    expect(m.finish(pending, { ok: true, data: { v: "late" } })).toBe(false);
    m.setTab("fix");
    expect(m.recheck()).toBe(true);
    expect(m.stale).toBe(false);
    expect(Object.values(m.slots).every((s) => s.status === "empty")).toBe(true);
  });

  it("typing right at either edge counts as outside", () => {
    const m = opened();
    m.textChanged(TEXT.slice(0, 25) + "!" + TEXT.slice(25));
    expect(m.stale).toBe(false);
    expect(m.range).toEqual(RANGE);
    m.textChanged("X" + m.text);
    expect(m.range).toEqual({ start: 12, end: 26 });
  });

  it("an error keeps the chip picked and can be retried", () => {
    const m = opened();
    const t = m.begin("humanize", { v: "natural" });
    m.finish(t, { ok: false, error: "Try again" });
    expect(m.slots.humanize).toMatchObject({ status: "error", error: "Try again", data: { v: "natural" } });
  });
});
