// The selection popup's tabs (docs/engineering/SELECTION-ASSIST.md §1.2, §5.3), as a small state
// machine with no DOM and no network, so every rule can be unit tested:
//  1. a tab runs when it is first opened (Fix when the popup opens; the others on a chip click),
//  2. each tab keeps its result while the popup stays on the same text,
//  3. after an apply the popup follows the new text: the range becomes what was written, the other
//     tabs are cleared, the applying tab shows "Applied" and Undo,
//  4. Undo is a stack for the life of the popup; it writes back only over exactly what Yigly wrote,
//  5. an edit inside the range marks every tab out of date ("Check again"); edits outside shift it,
//  6. an answer for a range the user has left (or for a request replaced since) is dropped,
//  7. a new selection resets every tab.

import { diff } from "./session";
import type { SelRange } from "./selection";

export type AssistTab = "fix" | "rewrite" | "translate" | "humanize";
export const ASSIST_TABS: readonly AssistTab[] = ["fix", "rewrite", "translate", "humanize"];

export type SlotStatus = "empty" | "loading" | "done" | "error";

export interface Slot<D> {
  status: SlotStatus;
  data: D | null;
  error: string | null;
  /** The request this slot waits for (or last waited for). */
  seq: number;
  /** This tab wrote into the field last: it shows "Applied" (and Undo, when the stack's top is its). */
  applied: boolean;
}

export const emptySlot = <D>(): Slot<D> => ({ status: "empty", data: null, error: null, seq: 0, applied: false });

/** One apply, kept so Undo can put the text back. Offsets follow edits outside the range. */
export interface UndoEntry<D> {
  tab: AssistTab;
  /** Where the range starts; it held `before` before the apply and holds `after` now. */
  start: number;
  before: string;
  after: string;
  /** The tab's result before the apply, restored by Undo. */
  slot: Slot<D>;
  /** Anything else the caller wants back on Undo (the Fix tab's session snapshot). */
  extra?: unknown;
}

export interface Ticket {
  tab: AssistTab;
  seq: number;
  /** The popup's generation when the request was made: a new selection or an apply bumps it. */
  gen: number;
  /** `moved` when the request was made: how far edits before the range have shifted it since. */
  moved: number;
}

export class SelectionTabs<D = unknown> {
  /** The field's text the range refers to. */
  text = "";
  range: SelRange = { start: 0, end: 0 };
  tab: AssistTab = "fix";
  /** The user changed the selected text: nothing can be applied until "Check again". */
  stale = false;
  slots: Record<AssistTab, Slot<D>> = { fix: emptySlot(), rewrite: emptySlot(), translate: emptySlot(), humanize: emptySlot() };
  undoStack: UndoEntry<D>[] = [];
  /**
   * How far edits before the range have shifted it since the popup opened (UTF-16 units). An
   * answer subtracts its ticket's value to follow the edits made while it was on its way; growing
   * the range (setRange) does not count, so it is never taken for an edit.
   */
  moved = 0;
  private seq = 0;
  private gen = 0;

  /** The popup opens (or moves to a new selection, rule 7): every tab starts empty on Fix. */
  open(text: string, range: SelRange): void {
    this.text = text;
    this.range = { ...range };
    this.tab = "fix";
    this.stale = false;
    this.clearSlots();
    this.undoStack = [];
    this.moved = 0;
    this.gen++;
  }

  private clearSlots(except?: AssistTab): void {
    for (const t of ASSIST_TABS) if (t !== except) this.slots[t] = emptySlot();
  }

  /** The selected part of the text. */
  get selected(): string {
    return this.text.slice(this.range.start, this.range.end);
  }

  /** Switches tab. True when the tab should run now (Fix, when it has nothing yet: rule 1). */
  setTab(tab: AssistTab): boolean {
    this.tab = tab;
    return tab === "fix" && this.slots.fix.status === "empty" && !this.stale;
  }

  /** The range moves (the server grew it, or a tool grew it to whole words before sending). */
  setRange(range: SelRange): void {
    this.range = { ...range };
  }

  /** A request for `tab` starts; the slot keeps `data` (the chosen chip) while it loads. */
  begin(tab: AssistTab, data: D | null = null): Ticket {
    const seq = ++this.seq;
    this.slots[tab] = { status: "loading", data, error: null, seq, applied: false };
    return { tab, seq, gen: this.gen, moved: this.moved };
  }

  /** Whether the answer for `ticket` still belongs here (rule 6). */
  current(ticket: Ticket): boolean {
    const slot = this.slots[ticket.tab];
    return ticket.gen === this.gen && slot.seq === ticket.seq && slot.status === "loading";
  }

  /** The answer came. False (and nothing changes) when it is for a selection the user left. */
  finish(ticket: Ticket, result: { ok: true; data: D } | { ok: false; error: string; data?: D | null }): boolean {
    if (!this.current(ticket)) return false;
    const slot = this.slots[ticket.tab];
    this.slots[ticket.tab] = result.ok
      ? { ...slot, status: "done", data: result.data, error: null }
      : { ...slot, status: "error", data: result.data ?? slot.data, error: result.error };
    return true;
  }

  /** Updates a tab's data without a request (a version picked, a card dismissed). */
  patch(tab: AssistTab, data: D): void {
    this.slots[tab] = { ...this.slots[tab], data };
  }

  /**
   * `tab` wrote `after` over the range (rule 3). `text` is the field's text after the write, and
   * the range becomes [range.start, range.start + after.length). The other tabs are cleared; the
   * applying tab keeps `slot` (its result now, e.g. the fixes left) and pushes an Undo step.
   */
  applied(tab: AssistTab, text: string, after: string, slot: Slot<D>, before: Slot<D>, extra?: unknown): void {
    const start = this.range.start;
    this.undoStack.push({ tab, start, before: this.selected, after, slot: before, extra });
    this.text = text;
    this.range = { start, end: start + after.length };
    this.clearSlots(tab);
    this.slots[tab] = { ...slot, applied: true };
    this.stale = false;
    this.gen++;
  }

  /** The step Undo would take, if the field still holds exactly what Yigly wrote there (rule 4). */
  undoable(fieldText: string): UndoEntry<D> | null {
    if (this.stale) return null;
    const top = this.undoStack[this.undoStack.length - 1];
    if (!top) return null;
    return fieldText.slice(top.start, top.start + top.after.length) === top.after ? top : null;
  }

  /** Undo was written into the field: the range and that tab's result come back. */
  undone(text: string): UndoEntry<D> | null {
    const top = this.undoStack.pop();
    if (!top) return null;
    this.text = text;
    this.range = { start: top.start, end: top.start + top.before.length };
    this.clearSlots(top.tab);
    this.slots[top.tab] = { ...top.slot, applied: false };
    // The tab below it on the stack (if any) is the one that applied before.
    const below = this.undoStack[this.undoStack.length - 1];
    if (below && below.tab === top.tab) this.slots[top.tab] = { ...this.slots[top.tab], applied: true };
    this.tab = top.tab;
    this.stale = false;
    this.gen++;
    return top;
  }

  /**
   * The field's text changed by someone else (rule 5). One edit, found by diffing: before the
   * range it shifts the range and every Undo step; after it, nothing moves; touching the range
   * marks every tab out of date and clears Undo (it can no longer put back safely).
   */
  textChanged(text: string): void {
    if (text === this.text) return;
    const edit = diff(this.text, text).edits[0];
    this.text = text;
    if (!edit) return;
    const shift = edit.replacement.length - (edit.end - edit.start);
    const { start, end } = this.range;
    const outside = edit.end <= start || edit.start >= end;
    if (outside) {
      // Steps the edit touched cannot come back; the ones after it move with the text.
      this.undoStack = this.undoStack
        .filter((u) => edit.end <= u.start || edit.start >= u.start + u.after.length)
        .map((u) => (edit.end <= u.start ? { ...u, start: u.start + shift } : u));
      if (edit.end <= start) {
        this.range = { start: start + shift, end: end + shift };
        this.moved += shift;
      }
      return;
    }
    // Inside the range (or across an edge).
    this.stale = true;
    this.undoStack = [];
    this.range = { start: Math.min(start, edit.start), end: Math.max(edit.start + edit.replacement.length, end + shift) };
    this.gen++;
    for (const t of ASSIST_TABS) {
      const s = this.slots[t];
      if (s.status === "loading") this.slots[t] = { ...s, status: "empty" };
      this.slots[t] = { ...this.slots[t], applied: false };
    }
  }

  /** "Check again" after the text changed: every tab starts over on the new text. */
  recheck(): boolean {
    this.stale = false;
    this.clearSlots();
    this.gen++;
    return this.tab === "fix";
  }
}
