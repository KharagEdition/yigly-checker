// Selection assist in the page (docs/engineering/SELECTION-ASSIST.md §1, §4.3, §5): a small button
// at the end of a selection in the field the controller has attached to (so the pill's field
// policy applies unchanged: no secret fields, no off sites, not when paused, not in frames Yigly
// may not run in), and a popup with Fix / Rewrite / Translate / Humanize on the selection only.
//
// Nothing is sent until the button is clicked. Fix is the normal check limited to a range (the
// same CheckSession, the same offset mapping and anchoring, the same adapter writes); the tools
// send the selected text, grown to whole words, as the card's tools do. Text stays in memory only.

import type { Box, EditorAdapter } from "../adapters/types";
import type { AssistAccess, CheckReply, Versions, Voice, WorkerError, WorkerResult } from "../bg/wire";
import { MAX_TOOL_CHARS, type Tone } from "../bg/wire";
import * as place from "../core/placement";
import { fixWindow, selectionEligible, snapSelection, usedRange, SELECTION_SETTLE_MS, type FixWindow, type SelRange } from "../core/selection";
import { SelectionTabs, emptySlot, type AssistTab, type Slot, type Ticket } from "../core/selection-tabs";
import { CheckSession, cards, type CheckAnswer, type CheckRequest, type Snapshot } from "../core/session";
import type { Card } from "../core/types";
import { defaultTarget, emptyTool, type ToolState } from "../overlay/Tools";
import { num, t } from "../i18n";
import { fairUsePauseText } from "../core/fair-use";
import { hiccupText, withOneRetry } from "../core/retry";
import type { Settings } from "../settings";
import type { Ask } from "../ui/ask";

export const BUTTON_SIZE = 24;
export const POPUP = { width: 380, height: 400 };

export type AssistToolTab = Exclude<AssistTab, "fix">;

/** What a tab remembers: the chip picked and its versions (tools), or how a failed Fix can go on. */
export interface AssistData {
  pick?: string | null;
  versions?: string[];
  chosen?: number;
  /** The exact text the versions were made from (Replace checks the field still holds it). */
  base?: string;
  note?: string | null;
  /** A "Try again" button (the model failed or was too slow). */
  retry?: boolean;
  /** The plan refused it (text too long, out of words): "See plans". */
  planLimit?: boolean;
}

export interface AssistFixView {
  status: Slot<AssistData>["status"];
  cards: Card[];
  error: string | null;
  retry: boolean;
  planLimit: boolean;
  applied: boolean;
}

export type AssistToolView = ToolState & { applied: boolean };

export interface AssistPopupView {
  at: place.Point;
  tab: AssistTab;
  /** Free or Starter: tab names shown but disabled, the Premium message and "See plans". */
  upgrade: boolean;
  signedOut: boolean;
  /** The selected text changed: "The text changed" and "Check again"; nothing can be applied. */
  stale: boolean;
  busy: boolean;
  canUndo: boolean;
  note: string | null;
  fix: AssistFixView;
  tools: Record<AssistToolTab, AssistToolView>;
}

export interface AssistView {
  button: { at: place.Point; crown: boolean } | null;
  highlight: Box[];
  popup: AssistPopupView | null;
}

export interface AssistActions {
  buttonClick: (e: MouseEvent) => void;
  close: () => void;
  setTab: (tab: AssistTab) => void;
  accept: (id: number, e: MouseEvent, choice?: string) => void;
  dismiss: (id: number) => void;
  acceptAll: (e: MouseEvent) => void;
  undo: (e: MouseEvent) => void;
  recheck: (e: MouseEvent) => void;
  retry: (e: MouseEvent) => void;
  plans: () => void;
  signIn: (e: MouseEvent) => void;
  run: (tab: AssistToolTab, pick: string, fresh: boolean, e: MouseEvent) => void;
  choose: (tab: AssistToolTab, i: number) => void;
  use: (tab: AssistToolTab, e: MouseEvent) => void;
  copy: (tab: AssistToolTab, e: MouseEvent) => void;
}

/** What the assist needs from the content-script controller. */
export interface AssistHost {
  readonly doc: Document;
  readonly ask: Ask;
  /** The attached field (null when there is none). */
  field(): { el: HTMLElement; adapter: EditorAdapter } | null;
  settings(): Settings;
  /** Redraw on the next frame. */
  schedule(): void;
  openPlans(): void;
  /** True around Yigly's own writes, so the controller does not take them for the user's typing. */
  setWriting(on: boolean): void;
}

const sameRange = (a: SelRange | null, b: SelRange | null): boolean => a !== null && b !== null && a.start === b.start && a.end === b.end;

export class SelectionAssist {
  private button: SelRange | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private mouseDown = false;
  private open = false;
  /** The selection the user made when the popup opened (the server may grow the popup's range). */
  private asked: SelRange | null = null;
  private readonly tabs = new SelectionTabs<AssistData>();
  /** The Fix tab's fixes: a check session holding the ranged answer. */
  private fix: CheckSession | null = null;
  private premium: boolean | null = null;
  private upgrade = false;
  private signedOut = false;
  private busy = false;
  private note: string | null = null;
  private fieldEl: HTMLElement | null = null;
  /** The plan is being read (first popup in this worker's life): Fix waits for it. */
  private waiting = false;

  constructor(
    private readonly host: AssistHost,
    /** How long the selection must be still before the button shows (shorter in tests). */
    private readonly settleMs = SELECTION_SETTLE_MS,
  ) {}

  // ------------------------------------------------------------------ events from the controller

  get isOpen(): boolean {
    return this.open;
  }

  /** The selection changed (or a mouse button went up): show the button once it settles. */
  selectionChanged(): void {
    const f = this.host.field();
    if (!f) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const sel = f.adapter.getSelection();
    if (!sel || sel.end <= sel.start) {
      // Collapsed: the button goes at once; an open popup stays (it has its own range).
      if (this.button) {
        this.button = null;
        this.host.schedule();
      }
      return;
    }
    if (this.mouseDown) return; // still dragging: wait for the button to come up
    this.timer = setTimeout(this.settle, this.settleMs);
  }

  /** The selection has been still for SELECTION_SETTLE_MS. */
  private readonly settle = () => {
    this.timer = null;
    const f = this.host.field();
    if (!f || this.mouseDown) return;
    const sel = f.adapter.getSelection();
    const text = f.adapter.getText();
    if (!selectionEligible(text, sel)) {
      this.button = null;
      this.host.schedule();
      return;
    }
    if (this.open && (sameRange(sel, this.asked) || sameRange(sel, this.tabs.range))) {
      this.button = null;
      return;
    }
    if (this.open) {
      // Rule 6: another selection moves the popup there and clears every tab.
      this.reopen(text, sel);
      return;
    }
    this.button = { ...sel };
    // What the worker already knows about the plan (no request): for the crown.
    if (this.premium === null) void this.loadAccess(false);
    this.host.schedule();
  };

  readonly mouseDownAt = (e: MouseEvent): void => {
    this.mouseDown = e.button === 0;
  };

  /**
   * A mouse button came up anywhere. Always clears the press (it may have started a focus change
   * that left no field active); `active`: a field is attached and focused, so look again.
   */
  readonly mouseUp = (active = true): void => {
    const was = this.mouseDown;
    this.mouseDown = false;
    if (was && active) this.selectionChanged();
  };

  /** The field's text changed. `byYigly`: our own write (the assist or the card). */
  input(byYigly: boolean): void {
    if (this.button) {
      this.button = null; // the user typed: the button goes
      this.host.schedule();
    }
    if (!this.open || byYigly) return;
    const f = this.host.field();
    if (!f) return;
    const text = f.adapter.getText();
    this.tabs.textChanged(text);
    this.fix?.setText(text);
    this.host.schedule();
  }

  /** The controller attached another field, lost it, or stopped: the popup and the button go. */
  fieldGone(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.button = null;
    if (this.open) this.close();
  }

  /** The field lost focus (to the page, not to the overlay): the button goes; the popup stays. */
  blurred(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.button) {
      this.button = null;
      this.host.schedule();
    }
  }

  /** Signed in or out somewhere: forget the plan; signed out also closes the popup. */
  authChanged(signedIn: boolean): void {
    this.premium = null;
    if (!signedIn) {
      this.signedOut = false;
      this.fieldGone();
      return;
    }
    if (!this.open || !this.signedOut) return;
    // Signed in from the popup's "Sign in": read the plan, then Fix runs (or the upgrade view shows).
    this.signedOut = false;
    this.waiting = true;
    const el = this.fieldEl;
    this.host.schedule();
    void this.loadAccess(true).then(() => {
      this.waiting = false;
      if (!this.open || this.fieldEl !== el) return;
      if (this.premium === false) this.showUpgrade();
      else if (!this.signedOut && this.tabs.slots.fix.status === "empty" && this.tabs.tab === "fix") void this.runFix();
      this.host.schedule();
    });
  }

  /** Escape: closes the popup. True when it did (the caller stops there). */
  escape(): boolean {
    if (!this.open) return false;
    this.close();
    return true;
  }

  /**
   * A press somewhere on the page (not in the overlay). With "Close when I click outside" on, a
   * press outside the selection closes the popup (rule 5).
   */
  pressedOutside(x: number, y: number): void {
    if (!this.open || !this.host.settings().closeSelectionPopupOnOutsideClick) return;
    const inside = this.highlightBoxes().some((b) => place.contains({ x: b.left, y: b.top, width: b.width, height: b.height }, x, y, 2));
    if (!inside) this.close();
  }

  // ------------------------------------------------------------------ opening and closing

  readonly close = (): void => {
    this.open = false;
    this.asked = null;
    this.fix = null;
    this.upgrade = false;
    this.note = null;
    this.busy = false;
    this.waiting = false;
    this.fieldEl = null;
    this.tabs.open("", { start: 0, end: 0 });
    this.host.schedule();
  };

  private reopen(text: string, sel: SelRange): void {
    this.asked = { ...sel };
    this.tabs.open(text, sel);
    this.fix = null;
    this.note = null;
    this.button = null;
    this.host.schedule();
    if (!this.upgrade && !this.signedOut && !this.waiting) void this.runFix();
  }

  /** The button was clicked by the user (a page script cannot fake it). */
  readonly buttonClick = (e: MouseEvent): void => {
    if (!e.isTrusted) return;
    const f = this.host.field();
    const sel = this.button;
    if (!f || !sel) return;
    const text = f.adapter.getText();
    if (!selectionEligible(text, sel)) return;
    this.open = true;
    this.fieldEl = f.el;
    this.upgrade = this.premium === false;
    this.signedOut = false;
    // Not known yet: ask the worker, which reads the plan (no text is sent). Fix waits for it.
    this.waiting = this.premium === null;
    this.reopen(text, sel);
    if (this.waiting) {
      void this.loadAccess(true).then(() => {
        this.waiting = false;
        if (!this.open || this.fieldEl !== f.el) return;
        if (this.premium === false) this.showUpgrade();
        else if (!this.signedOut && this.tabs.slots.fix.status === "empty" && this.tabs.tab === "fix") void this.runFix();
        this.host.schedule();
      });
    }
  };

  private async loadAccess(fetchIt: boolean): Promise<void> {
    const res = (await this.host.ask<AssistAccess>({ action: "assistAccess", fetch: fetchIt })) as WorkerResult<AssistAccess>;
    if (res.ok) this.premium = res.data.premium;
    else if (res.error.kind === "signed_out" && fetchIt) {
      this.signedOut = true;
      this.host.schedule();
    }
    this.host.schedule();
  }

  private showUpgrade(): void {
    this.upgrade = true;
    this.premium = false;
    // Anything still on its way is dropped (rule 6): the popup's generation moves on.
    this.tabs.open(this.tabs.text, this.tabs.range);
    this.fix = null;
    this.host.schedule();
  }

  // ------------------------------------------------------------------ helpers

  /** The field the popup belongs to, if it is still the attached one. */
  private popupField(): { el: HTMLElement; adapter: EditorAdapter } | null {
    const f = this.host.field();
    return f && this.open && f.el === this.fieldEl ? f : null;
  }

  /** Brings the popup's text up to date with the field (edits made while nothing was listening). */
  private sync(f: { adapter: EditorAdapter }): string {
    const text = f.adapter.getText();
    if (text !== this.tabs.text) {
      this.tabs.textChanged(text);
      this.fix?.setText(text);
    }
    return text;
  }

  private async write(adapter: EditorAdapter, start: number, end: number, text: string): Promise<boolean> {
    this.host.setWriting(true);
    try {
      return await adapter.replace(start, end, text);
    } finally {
      this.host.setWriting(false);
    }
  }

  /** The words shown for a failed request, and how the tab goes on from it (§3.6). */
  private failure(e: WorkerError): { message: string; retry: boolean; planLimit: boolean } {
    if (e.kind === "premium_required") {
      this.showUpgrade();
      return { message: t("assist.premium"), retry: false, planLimit: false };
    }
    if (e.kind === "signed_out") {
      this.signedOut = true;
      this.premium = null;
      return { message: t("assist.signIn"), retry: false, planLimit: false };
    }
    if (e.kind === "fair_use") return { message: fairUsePauseText(e), retry: false, planLimit: false };
    if (e.kind === "plan_limit") return { message: e.message ?? t("error.other"), retry: false, planLimit: true };
    if (e.kind === "rate_limited") return { message: e.message ?? t("error.rateLimited"), retry: false, planLimit: false };
    // A hiccup is shown only once its one repeat failed too (core/retry.ts): say which kind it was.
    const hiccup = hiccupText(e);
    if (hiccup) return { message: hiccup, retry: true, planLimit: false };
    if (e.kind === "network") return { message: t("error.network"), retry: true, planLimit: false };
    if (e.kind === "server") return { message: e.message ?? t("error.other"), retry: true, planLimit: false };
    if (e.code === "VALIDATION_ERROR") return { message: t("assist.selectAgain"), retry: false, planLimit: false };
    return { message: e.message ?? t("error.other"), retry: false, planLimit: false };
  }

  // ------------------------------------------------------------------ Fix

  private async runFix(): Promise<void> {
    const f = this.popupField();
    if (!f || this.upgrade || this.signedOut || this.tabs.stale || this.waiting) return;
    const text = this.sync(f);
    const range = this.tabs.range;
    if (!selectionEligible(text, range)) return;
    const win = fixWindow(text, range);
    const session = new CheckSession();
    session.setText(text, Math.floor((range.start + range.end) / 2));
    const first = session.check();
    if (!first) return;
    // The session's own window is around the caret; a ranged Fix sends the window that holds the selection.
    const req: CheckRequest = { ...first, offset: win.start, part: win.part };
    const ticket = this.tabs.begin("fix");
    this.fix = null;
    this.host.schedule();
    // Asked once more, with the same key, after a hiccup (core/retry.ts); not when the user left this selection.
    const res = await withOneRetry((key) => this.host.ask<CheckReply>({ action: "check", text: win.part, selection: win.selection, key }), {
      goOn: () => this.tabs.current(ticket) && this.popupField()?.el === f.el,
    });
    this.finishFix(f, ticket, req, win, session, res);
  }

  private finishFix(f: { el: HTMLElement; adapter: EditorAdapter }, ticket: Ticket, req: CheckRequest, win: FixWindow, session: CheckSession, res: WorkerResult<CheckReply>): void {
    if (!this.tabs.current(ticket) || this.popupField()?.el !== f.el) return; // the user left this selection
    if (!res.ok) {
      const why = this.failure(res.error);
      if (this.upgrade || this.signedOut) return this.host.schedule();
      this.tabs.finish(ticket, { ok: false, error: why.message, data: { retry: why.retry, planLimit: why.planLimit } });
      return this.host.schedule();
    }
    this.premium = true;
    const answer = (res.data.answer ?? {}) as CheckAnswer;
    session.finishCheck(req, { ok: true, response: answer, requestId: res.data.requestId });
    // Edits made before the range while waiting moved it: move the server's range with them.
    // (Not the popup's range itself: a tool may have grown it to whole words meanwhile.)
    const used = usedRange(answer, win);
    const moved = this.tabs.moved - ticket.moved;
    session.setText(this.tabs.text);
    this.fix = session;
    this.tabs.setRange({ start: used.start + moved, end: used.end + moved });
    this.tabs.finish(ticket, { ok: true, data: {} });
    this.host.schedule();
  }

  private readonly acceptOne = async (f: { adapter: EditorAdapter }, session: CheckSession, id: number, choice?: string): Promise<boolean> => {
    const snap = session.snapshot();
    const applied = session.accept(id, choice);
    if (!applied) return false;
    if (f.adapter.getText() !== applied.before) {
      session.restore(snap);
      return false;
    }
    for (const ed of applied.edits) {
      if (!(await this.write(f.adapter, ed.start, ed.end, ed.replacement))) {
        session.restore(snap);
        session.setText(f.adapter.getText());
        return false;
      }
    }
    return true;
  };

  /** Accept one fix, or Accept all (ids back to front). The range follows; one Undo step. */
  private async applyFix(e: MouseEvent, ids: number[] | null, choice?: string): Promise<void> {
    const f = this.popupField();
    const session = this.fix;
    if (!e.isTrusted || !f || !session || this.busy || this.tabs.stale) return;
    const before = this.sync(f);
    if (this.tabs.stale) return this.host.schedule();
    const slotBefore: Slot<AssistData> = { ...this.tabs.slots.fix };
    const snap: Snapshot = session.snapshot();
    const range = this.tabs.range;
    this.busy = true;
    this.note = null;
    this.host.schedule();
    let failed = 0;
    let done = 0;
    for (const id of ids ?? session.issueIdsBackToFront()) {
      if (await this.acceptOne(f, session, id, choice)) done++;
      else failed++;
    }
    this.busy = false;
    const after = f.adapter.getText();
    if (done > 0) {
      const end = range.end + (after.length - before.length);
      this.tabs.applied("fix", after, after.slice(range.start, end), { ...this.tabs.slots.fix }, slotBefore, snap);
    } else {
      this.sync(f);
    }
    if (failed > 0) this.note = f.adapter.isComposing() ? t("card.finishTyping") : t("card.noLongerMatches");
    this.host.schedule();
  }

  // ------------------------------------------------------------------ Rewrite, Translate, Humanize

  private toolState(tab: AssistToolTab): AssistToolView {
    const slot = this.tabs.slots[tab];
    const d = slot.data ?? {};
    const pick = d.pick ?? (tab === "translate" ? (this.host.settings().translateTo ?? defaultTarget(this.tabs.selected)) : null);
    const shown = slot.applied ? [] : (d.versions ?? []);
    return {
      ...emptyTool(pick),
      loading: slot.status === "loading",
      error: slot.status === "error" ? slot.error : null,
      versions: shown,
      chosen: d.chosen ?? 0,
      note: d.note ?? null,
      applied: slot.applied,
    };
  }

  private async runTool(tab: AssistToolTab, pick: string, fresh: boolean, e: MouseEvent): Promise<void> {
    const f = this.popupField();
    if (!e.isTrusted || !f || this.upgrade || this.signedOut || this.busy) return;
    const text = this.sync(f);
    if (this.tabs.stale) return this.host.schedule();
    // No range parameter here: grow the selection to whole words first, as the server would (§5.1).
    const range = snapSelection(text, this.tabs.range);
    const base = text.slice(range.start, range.end);
    if (!base.trim()) return;
    if (base.length > MAX_TOOL_CHARS) {
      this.tabs.begin(tab, { pick });
      this.tabs.slots[tab] = { ...this.tabs.slots[tab], status: "error", error: t("tools.tooLong", { n: num(MAX_TOOL_CHARS) }) };
      return this.host.schedule();
    }
    this.tabs.setRange(range);
    const ticket = this.tabs.begin(tab, { pick, base });
    this.host.schedule();
    // Asked once more, with the same key, after a hiccup (core/retry.ts); not when the answer is no longer wanted.
    const res = await withOneRetry(
      (key) =>
        tab === "rewrite"
          ? this.host.ask<Versions>({ action: "rewrite", text: base, tone: pick as Tone, fresh, key })
          : tab === "translate"
            ? this.host.ask<Versions>({ action: "translate", text: base, target: pick, key })
            : this.host.ask<Versions>({ action: "humanize", text: base, voice: pick as Voice, key }),
      { goOn: () => this.tabs.current(ticket) && this.popupField()?.el === f.el },
    );
    if (!this.tabs.current(ticket) || this.popupField()?.el !== f.el) return; // stale: dropped (rule 6)
    if (!res.ok) {
      const why = this.failure(res.error);
      if (this.upgrade || this.signedOut) return this.host.schedule();
      this.tabs.finish(ticket, { ok: false, error: why.message, data: { pick, base, planLimit: why.planLimit, retry: why.retry } });
      return this.host.schedule();
    }
    if (tab === "humanize") this.premium = true;
    if (res.data.versions.length === 0) {
      this.tabs.finish(ticket, { ok: false, error: t("tools.noResult"), data: { pick, base } });
    } else {
      this.tabs.finish(ticket, { ok: true, data: { pick, base, versions: res.data.versions, chosen: 0 } });
    }
    this.host.schedule();
  }

  /** Replace: the chosen version goes in place of the range it was made from (one Undo step). */
  private async useVersion(tab: AssistToolTab, e: MouseEvent): Promise<void> {
    const f = this.popupField();
    if (!e.isTrusted || !f || this.busy) return;
    const slot = this.tabs.slots[tab];
    const d = slot.data;
    const version = d?.versions?.[d.chosen ?? 0];
    if (!d || version === undefined || slot.applied) return;
    this.sync(f);
    const { start, end } = this.tabs.range;
    if (this.tabs.stale || this.tabs.text.slice(start, end) !== d.base) {
      this.tabs.patch(tab, { ...d, note: t("tools.changed") });
      return this.host.schedule();
    }
    this.busy = true;
    this.host.schedule();
    const ok = await this.write(f.adapter, start, end, version);
    this.busy = false;
    const now = f.adapter.getText();
    if (!ok || now.slice(start, start + version.length) !== version) {
      this.sync(f);
      this.tabs.patch(tab, { ...d, note: f.adapter.isComposing() ? t("card.finishTyping") : t("card.noLongerMatches") });
      return this.host.schedule();
    }
    this.fix = null;
    this.tabs.applied(tab, now, version, { ...slot, data: { pick: d.pick, note: null } }, { ...slot });
    this.host.schedule();
  }

  private async copyVersion(tab: AssistToolTab, e: MouseEvent): Promise<void> {
    if (!e.isTrusted) return;
    const d = this.tabs.slots[tab].data;
    const version = d?.versions?.[d.chosen ?? 0];
    if (!d || version === undefined) return;
    try {
      await navigator.clipboard.writeText(version);
      this.tabs.patch(tab, { ...d, note: t("tools.copied") });
      this.host.schedule();
    } catch {
      // The page's permissions policy can block the clipboard.
    }
  }

  // ------------------------------------------------------------------ Undo, Check again

  private async undo(e: MouseEvent): Promise<void> {
    const f = this.popupField();
    if (!e.isTrusted || !f || this.busy) return;
    const text = this.sync(f);
    const step = this.tabs.undoable(text);
    if (!step) {
      this.note = t("assist.cannotUndo");
      return this.host.schedule();
    }
    this.busy = true;
    this.host.schedule();
    const ok = await this.write(f.adapter, step.start, step.start + step.after.length, step.before);
    this.busy = false;
    const now = f.adapter.getText();
    if (!ok || now.slice(step.start, step.start + step.before.length) !== step.before) {
      this.sync(f);
      this.note = t("assist.cannotUndo");
      return this.host.schedule();
    }
    this.tabs.undone(now);
    this.note = null;
    this.fix = null;
    if (step.tab === "fix" && step.extra) {
      const session = new CheckSession();
      session.restore(step.extra as Snapshot);
      session.setText(now);
      this.fix = session;
    }
    this.host.schedule();
  }

  // ------------------------------------------------------------------ the view

  /** The highlight on the popup's range (rule: shown while the popup is open). */
  private highlightBoxes(): Box[] {
    const f = this.popupField();
    if (!f) return [];
    const { start, end } = this.tabs.range;
    if (end <= start || end > f.adapter.getText().length) return [];
    return f.adapter.rectsFor(start, end);
  }

  private buttonAt(adapter: EditorAdapter, area: place.Rect): place.Point | null {
    const rects = adapter.getSelectionRects();
    if (rects.length === 0) return null; // scrolled out of view
    const size = { width: BUTTON_SIZE, height: BUTTON_SIZE };
    const gap = 2;
    if (adapter.selectionBackward()) {
      const r = rects[0]!;
      const x = r.left - BUTTON_SIZE - gap;
      if (x >= area.x) return { x, y: r.top + (r.height - BUTTON_SIZE) / 2 };
      return { x: Math.max(area.x, r.left), y: Math.max(area.y, r.top - BUTTON_SIZE - gap) };
    }
    const r = rects[rects.length - 1]!;
    const x = r.left + r.width + gap;
    // Just after the end; below the line when there is no room to the right (§1.1).
    if (x + size.width <= area.x + area.width) return { x, y: r.top + (r.height - BUTTON_SIZE) / 2 };
    return { x: Math.max(area.x, r.left + r.width - BUTTON_SIZE), y: Math.min(r.top + r.height + gap, area.y + area.height - BUTTON_SIZE) };
  }

  view(area: place.Rect): AssistView {
    const f = this.host.field();
    if (!f) return { button: null, highlight: [], popup: null };
    const button = this.button && !this.open ? this.buttonAt(f.adapter, area) : null;
    const crown = this.premium === false;
    if (!this.open || !this.popupField()) return { button: button ? { at: button, crown } : null, highlight: [], popup: null };

    const highlight = this.highlightBoxes();
    const union = highlight.length > 0 ? unionOf(highlight) : null;
    const b = f.adapter.box();
    const anchorRect = union ?? { x: b.left, y: b.top, width: b.width, height: b.height };
    const at = place.cardAtWord(anchorRect, POPUP, area);

    const fixSlot = this.tabs.slots.fix;
    const fixData = fixSlot.data ?? {};
    const top = this.tabs.undoStack[this.tabs.undoStack.length - 1];
    const popup: AssistPopupView = {
      at,
      tab: this.tabs.tab,
      upgrade: this.upgrade,
      signedOut: this.signedOut,
      stale: this.tabs.stale,
      busy: this.busy,
      canUndo: !this.tabs.stale && top !== undefined && top.tab === this.tabs.tab,
      note: this.note,
      fix: {
        status: this.waiting ? "loading" : fixSlot.status,
        cards: this.fix && fixSlot.status === "done" ? cards(this.fix.state) : [],
        error: fixSlot.status === "error" ? fixSlot.error : null,
        retry: fixData.retry === true,
        planLimit: fixData.planLimit === true,
        applied: fixSlot.applied,
      },
      tools: { rewrite: this.toolState("rewrite"), translate: this.toolState("translate"), humanize: this.toolState("humanize") },
    };
    return { button: null, highlight, popup };
  }

  readonly actions: AssistActions = {
    buttonClick: this.buttonClick,
    close: this.close,
    setTab: (tab) => {
      if (!this.open || this.upgrade) return;
      this.note = null;
      if (this.tabs.setTab(tab)) void this.runFix();
      this.host.schedule();
    },
    accept: (id, e, choice) => void this.applyFix(e, [id], choice),
    dismiss: (id) => {
      this.fix?.dismiss(id);
      this.host.schedule();
    },
    acceptAll: (e) => void this.applyFix(e, null),
    undo: (e) => void this.undo(e),
    recheck: (e) => {
      if (!e.isTrusted || !this.open) return;
      const f = this.popupField();
      if (f) this.sync(f);
      this.fix = null;
      this.note = null;
      if (this.tabs.recheck()) void this.runFix();
      this.host.schedule();
    },
    retry: (e) => {
      if (!e.isTrusted || !this.open) return;
      const tab = this.tabs.tab;
      if (tab === "fix") {
        this.tabs.slots.fix = emptySlot();
        void this.runFix();
        return;
      }
      const pick = this.tabs.slots[tab].data?.pick;
      if (pick) void this.runTool(tab, pick, false, e);
    },
    plans: () => this.host.openPlans(),
    signIn: (e) => {
      if (e.isTrusted) void this.host.ask({ action: "signIn" });
    },
    run: (tab, pick, fresh, e) => void this.runTool(tab, pick, fresh, e),
    choose: (tab, i) => {
      const d = this.tabs.slots[tab].data;
      if (d) this.tabs.patch(tab, { ...d, chosen: i, note: null });
      this.host.schedule();
    },
    use: (tab, e) => void this.useVersion(tab, e),
    copy: (tab, e) => void this.copyVersion(tab, e),
  };

  /** Test hook. */
  get state() {
    return { button: this.button, open: this.open, range: this.tabs.range, tab: this.tabs.tab, stale: this.tabs.stale, premium: this.premium, upgrade: this.upgrade };
  }
}

function unionOf(boxes: Box[]): place.Rect {
  const left = Math.min(...boxes.map((b) => b.left));
  const top = Math.min(...boxes.map((b) => b.top));
  const right = Math.max(...boxes.map((b) => b.left + b.width));
  const bottom = Math.max(...boxes.map((b) => b.top + b.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
}
