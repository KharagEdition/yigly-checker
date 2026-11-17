// Content-script controller (plan §4, §5.3). Finds the focused field, applies the never-check
// rules, runs the check session (ported from Desktop), asks the worker for checks, draws the
// overlay and applies fixes through the editor adapter. Holds user text in memory for this tab only.

import { h, render } from "preact";
import { ContentEditableAdapter } from "../adapters/contenteditable";
import { TextareaAdapter } from "../adapters/textarea";
import type { EditorAdapter } from "../adapters/types";
import type { WorkerResult } from "../bg/wire";
import * as place from "../core/placement";
import { CheckSession, DEBOUNCE_MS, cards, longEnough, marks, type AutoTicket, type CheckAnswer, type CheckOutcome, type CheckRequest } from "../core/session";
import type { PillKind } from "../core/types";
import { OVERLAY_CSS } from "../overlay/css";
import { Overlay, type CardView, type MarkBox, type OverlayView } from "../overlay/Overlay";
import { editableRoot, skipReason } from "../policy/fields";
import { blockedHost, blockedUrl } from "../policy/sites";
import type { Ask } from "../ui/ask";
import { getLang, t } from "../i18n";
import { DEFAULT_SETTINGS, hostOff, type Settings } from "../settings";
import { ensureTibetanFont } from "../overlay/font";
import { pageIsDark } from "../overlay/theme";
import { isTibetan } from "../core/labels";

const PILL = { width: 30, height: 30 };
const CARD = { width: 380, height: 300 };
export const HOVER_OPEN_MS = 300;
export const HOVER_CLOSE_MS = 600;
export const ALL_GOOD_MS = 2000;
/** An input event this soon after a real key press or beforeinput counts as the user's typing. */
export const TRUSTED_INPUT_MS = 1000;
const STYLE_TYPES = new Set(["punctuation", "word_choice", "honorific"]);

interface Field {
  el: HTMLElement;
  adapter: EditorAdapter;
  key: string;
}

export interface ControllerOptions {
  ask: Ask;
  /** Opens the plans page (the content script cannot open tabs itself). */
  openPlans: () => void;
  /** The user's settings (pause, sites turned off, "Check while I type"). */
  settings?: () => Settings;
  doc?: Document;
}

let fieldIds = 0;

export class Controller {
  private readonly doc: Document;
  private readonly session = new CheckSession();
  private field: Field | null = null;
  private active = false;
  private host: HTMLElement | null = null;
  private mount: HTMLElement | null = null;
  private frame = 0;
  private autoTimer: ReturnType<typeof setTimeout> | null = null;
  private allGoodUntil = 0;
  private allGoodTimer: ReturnType<typeof setTimeout> | null = null;
  private cardOpen = false;
  private focusIssue: number | null = null;
  private hoverOpen: ReturnType<typeof setTimeout> | null = null;
  private hoverClose: ReturnType<typeof setTimeout> | null = null;
  private hoverId: number | null = null;
  private inCard = false;
  private signedOut = false;
  private busy = false;
  private notice: string | null = null;
  private markBoxes: MarkBox[] = [];
  private resize: ResizeObserver | null = null;
  private readonly keys = new WeakMap<HTMLElement, string>();
  private lastTrustedInput = 0;
  private dark = false;

  constructor(private readonly opts: ControllerOptions) {
    this.doc = opts.doc ?? document;
  }

  start(): void {
    if (frameBlocked(this.doc)) return;
    this.started = true;
    const d = this.doc;
    d.addEventListener("keydown", this.onTrusted, true);
    d.addEventListener("beforeinput", this.onTrusted, true);
    d.addEventListener("focusin", this.onFocusIn, true);
    d.addEventListener("focusout", this.onFocusOut, true);
    d.addEventListener("input", this.onInput, true);
    d.addEventListener("selectionchange", this.onSelection);
    d.addEventListener("scroll", this.schedule, true);
    d.addEventListener("mousemove", this.onMouseMove, true);
    d.addEventListener("keydown", this.onKeyDown, true);
    d.defaultView?.addEventListener("resize", this.schedule);
    // A field that already has focus when the script loads.
    if (d.activeElement) this.attach(d.activeElement);
  }

  private started = false;

  private settings(): Settings {
    return this.opts.settings?.() ?? DEFAULT_SETTINGS;
  }

  /** False when paused, or when the user turned this site (or a page this frame is inside) off. */
  private enabled(): boolean {
    const s = this.settings();
    return !s.paused && !frameOff(this.doc, s);
  }

  /** The settings changed (from the popup or options): stop at once, or pick the field up again. */
  settingsChanged(): void {
    if (!this.started) return;
    if (!this.enabled()) {
      this.stop();
      return;
    }
    this.session.setAutoCheck(this.settings().autoCheck);
    const a = this.doc.activeElement;
    if (a) this.attach(a);
  }

  /** Hides everything and forgets the field's pending timers; kept results stay parked. */
  private stop(): void {
    if (this.autoTimer) clearTimeout(this.autoTimer);
    this.autoTimer = null;
    if (this.hoverOpen) clearTimeout(this.hoverOpen);
    if (this.hoverClose) clearTimeout(this.hoverClose);
    this.hoverOpen = this.hoverClose = null;
    if (this.field) {
      this.session.park(this.field.key);
      this.field.adapter.dispose();
      this.resize?.disconnect();
      this.field = null;
    }
    this.active = false;
    this.cardOpen = false;
    this.focusIssue = null;
    this.inCard = false;
    this.schedule();
  }

  // ------------------------------------------------------------------ fields

  private keyFor(el: HTMLElement): string {
    let k = this.keys.get(el);
    if (!k) {
      k = `f${++fieldIds}`;
      this.keys.set(el, k);
    }
    return k;
  }

  private attach(target: Element): void {
    if (!this.enabled()) return;
    const root = editableRoot(target);
    if (!root || skipReason(root.el) !== null) {
      this.deactivate();
      return;
    }
    if (this.field?.el === root.el) {
      this.active = true;
      this.schedule();
      return;
    }
    if (this.field) {
      this.session.park(this.field.key);
      this.field.adapter.dispose();
      this.resize?.disconnect();
    }
    const adapter = root.kind === "textarea" ? new TextareaAdapter(root.el as HTMLTextAreaElement) : new ContentEditableAdapter(root.el);
    const key = this.keyFor(root.el);
    this.field = { el: root.el, adapter, key };
    this.active = true;
    this.cardOpen = false;
    this.focusIssue = null;
    this.notice = null;
    this.session.setAutoCheck(this.settings().autoCheck);
    this.dark = pageIsDark(root.el);
    const text = adapter.getText();
    const caret = adapter.getSelection()?.end ?? null;
    const resumed = this.session.resume(key, text, caret);
    this.arm(resumed ? resumed.ticket : this.session.setText(text, caret));
    this.resize = new ResizeObserver(this.schedule);
    this.resize.observe(root.el);
    this.schedule();
  }

  private deactivate(): void {
    this.active = false;
    this.cardOpen = false;
    this.schedule();
  }

  private readonly onFocusIn = (e: FocusEvent) => {
    const t = e.target;
    if (t instanceof Element && !this.isOverlay(t)) this.attach(t);
  };

  private readonly onFocusOut = (e: FocusEvent) => {
    const next = e.relatedTarget;
    if (next instanceof Element && (this.isOverlay(next) || (this.field && this.field.el.contains(next)))) return;
    // Results stay (plan §4 step 6); the pill hides until the field has focus again.
    setTimeout(() => {
      const a = this.doc.activeElement;
      if (this.field && a && (this.field.el === a || this.field.el.contains(a))) return;
      if (!this.inCard) this.deactivate();
    }, 0);
  };

  private readonly onTrusted = (e: Event) => {
    if (e.isTrusted && this.field && e.target instanceof Node && this.field.el.contains(e.target)) this.lastTrustedInput = Date.now();
  };

  private readonly onInput = (e: Event) => {
    if (!this.field || !(e.target instanceof Node) || !this.field.el.contains(e.target)) return;
    this.notice = null;
    // A page script can fire input events itself; only the user's own typing may start an
    // auto-check, so a page cannot spend the user's quota (security review L3).
    const byUser = e.isTrusted || Date.now() - this.lastTrustedInput < TRUSTED_INPUT_MS;
    this.syncText(byUser);
  };

  private readonly onSelection = () => {
    if (this.active) this.schedule();
  };

  private readonly onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape" && this.cardOpen) {
      this.cardOpen = false;
      this.focusIssue = null;
      this.schedule();
    }
  };

  private syncText(mayAutoCheck = false): void {
    if (!this.field) return;
    const text = this.field.adapter.getText();
    const caret = this.field.adapter.getSelection()?.end ?? null;
    const ticket = this.session.setText(text, caret);
    if (mayAutoCheck) this.arm(ticket);
    this.schedule();
  }

  private isOverlay(el: Element): boolean {
    return this.host !== null && (el === this.host || this.host.contains(el));
  }

  // ------------------------------------------------------------------ checks

  private arm(ticket: AutoTicket | null): void {
    if (!ticket) return;
    if (this.autoTimer) clearTimeout(this.autoTimer);
    this.autoTimer = setTimeout(() => {
      this.autoTimer = null;
      const req = this.session.runScheduled(ticket);
      if (req) void this.run(req);
    }, DEBOUNCE_MS);
  }

  private toOutcome(res: WorkerResult<unknown>): CheckOutcome {
    if (res.ok) return { ok: true, response: (res.data ?? {}) as CheckAnswer, requestId: "" };
    const e = res.error;
    if (e.kind === "signed_out") this.signedOut = true;
    const message =
      e.message ??
      (e.kind === "network"
        ? t("error.network")
        : e.kind === "rate_limited"
          ? t("error.rateLimited")
          : e.kind === "signed_out"
            ? t("card.signInToCheck")
            : t("error.other"));
    return {
      ok: false,
      error: { message, code: e.code ?? null, status: null, details: e.maxChars !== undefined ? { maxChars: e.maxChars } : null },
    };
  }

  private async run(first: CheckRequest): Promise<void> {
    let req: CheckRequest | null = first;
    this.schedule();
    while (req) {
      const res = await this.opts.ask<unknown>({ action: "check", text: req.part });
      if (res.ok) this.signedOut = false;
      req = this.session.finishCheck(req, this.toOutcome(res));
    }
    const s = this.session.state;
    if (s.status === "ready" && s.issues.length === 0) {
      this.allGoodUntil = Date.now() + ALL_GOOD_MS;
      if (this.allGoodTimer) clearTimeout(this.allGoodTimer);
      this.allGoodTimer = setTimeout(this.schedule, ALL_GOOD_MS + 10);
    }
    if (s.status === "error" && this.cardOpen === false && (s.planLimit || this.signedOut)) this.cardOpen = true;
    this.schedule();
  }

  /** The pill was clicked by the user (a page script cannot fake it: plan §11). */
  private readonly pillClick = (e: MouseEvent) => {
    if (!e.isTrusted || !this.field) return;
    if (this.signedOut) {
      this.cardOpen = !this.cardOpen;
      this.schedule();
      return;
    }
    this.syncText();
    const s = this.session.state;
    if (s.issues.length > 0 || this.cardOpen) {
      this.cardOpen = !this.cardOpen;
      this.focusIssue = null;
      this.schedule();
      return;
    }
    if (!longEnough(s.text)) {
      this.notice = t("card.typeMore");
      this.cardOpen = true;
      this.schedule();
      return;
    }
    const req = this.session.check();
    if (req) void this.run(req);
    else if (s.status === "ready") {
      this.cardOpen = true;
      this.schedule();
    }
  };

  // ------------------------------------------------------------------ applying fixes

  /** Writes a session change into the field and checks it landed; rolls back the session if not. */
  private async applyEdits(edits: { start: number; end: number; replacement: string }[]): Promise<boolean> {
    if (!this.field) return false;
    for (const ed of edits) {
      if (!(await this.field.adapter.replace(ed.start, ed.end, ed.replacement))) return false;
    }
    return true;
  }

  private async acceptOne(id: number): Promise<boolean> {
    const snap = this.session.snapshot();
    const applied = this.session.accept(id);
    if (!applied) return false;
    if (this.field && this.field.adapter.getText() !== applied.before) {
      this.session.restore(snap);
      return false;
    }
    if (!(await this.applyEdits(applied.edits))) {
      this.session.restore(snap);
      // The field may hold a partial change: follow what is really there.
      this.syncText();
      return false;
    }
    return true;
  }

  private readonly accept = async (id: number, e: MouseEvent) => {
    if (!e.isTrusted || this.busy) return;
    this.busy = true;
    this.schedule();
    const ok = await this.acceptOne(id);
    this.busy = false;
    this.notice = ok ? null : t("card.noLongerMatches");
    if (ok && this.focusIssue === id) {
      this.focusIssue = null;
      this.cardOpen = false;
    }
    this.syncText();
  };

  private readonly acceptAll = async (e: MouseEvent) => {
    if (!e.isTrusted || this.busy) return;
    this.busy = true;
    this.schedule();
    const depth = this.session.undoDepth();
    let failed = 0;
    // One at a time, last in the text first; a fix the editor refuses stays in the list (plan §4).
    for (const id of this.session.issueIdsBackToFront()) if (!(await this.acceptOne(id))) failed++;
    this.session.squashUndo(depth);
    this.busy = false;
    this.notice = failed > 0 ? t("card.noLongerMatches") : null;
    this.syncText();
  };

  private readonly dismiss = (id: number) => {
    this.session.dismiss(id);
    if (this.focusIssue === id) {
      this.focusIssue = null;
      this.cardOpen = false;
    }
    this.schedule();
  };

  private readonly undo = async (e: MouseEvent) => {
    if (!e.isTrusted || !this.field || this.busy) return;
    const snap = this.session.snapshot();
    const r = this.session.undo();
    if (!r) return;
    this.busy = true;
    const ok = await this.applyEdits(r.applied.edits);
    this.busy = false;
    if (!ok) {
      this.session.restore(snap);
      this.notice = t("card.noLongerMatches");
    }
    this.arm(r.ticket);
    this.syncText();
  };

  // ------------------------------------------------------------------ hover card

  private readonly onMouseMove = (e: MouseEvent) => {
    if (!this.active || this.markBoxes.length === 0) return;
    if (this.cardOpen && this.focusIssue === null) return; // never replace a card opened from the pill
    const hit = this.markBoxes.find((m) => e.clientX >= m.left && e.clientX <= m.left + m.width && e.clientY >= m.top - 22 && e.clientY <= m.top + 4);
    const id = hit ? hit.id : null;
    if (id !== null) {
      if (this.hoverClose) {
        clearTimeout(this.hoverClose);
        this.hoverClose = null;
      }
      if (this.focusIssue === id || this.hoverId === id) return;
      if (this.hoverOpen) clearTimeout(this.hoverOpen);
      this.hoverId = id;
      this.hoverOpen = setTimeout(() => {
        this.hoverOpen = null;
        this.focusIssue = id;
        this.cardOpen = true;
        this.schedule();
      }, HOVER_OPEN_MS);
    } else {
      if (this.hoverOpen) {
        clearTimeout(this.hoverOpen);
        this.hoverOpen = null;
      }
      this.hoverId = null;
      if (this.focusIssue !== null && !this.inCard && !this.hoverClose) {
        this.hoverClose = setTimeout(() => {
          this.hoverClose = null;
          if (this.inCard) return;
          this.focusIssue = null;
          this.cardOpen = false;
          this.schedule();
        }, HOVER_CLOSE_MS);
      }
    }
  };

  // ------------------------------------------------------------------ rendering

  private readonly schedule = () => {
    if (this.frame) return;
    const win = this.doc.defaultView;
    if (!win) return;
    this.frame = win.requestAnimationFrame(() => {
      this.frame = 0;
      this.draw();
    });
  };

  private ensureHost(): HTMLElement {
    if (this.mount) return this.mount;
    const host = this.doc.createElement("yigly-overlay");
    host.style.cssText = "all: initial; position: fixed; inset: 0; pointer-events: none; z-index: 2147483646;";
    const shadow = host.attachShadow({ mode: __YIGLY_SHADOW_MODE__ });
    const style = this.doc.createElement("style");
    style.textContent = OVERLAY_CSS;
    const mount = this.doc.createElement("div");
    shadow.append(style, mount);
    this.doc.documentElement.appendChild(host);
    this.host = host;
    this.mount = mount;
    return mount;
  }

  private pillKind(): { kind: PillKind; count: number } {
    const s = this.session.state;
    if (this.signedOut) return { kind: "signed_out", count: 0 };
    if (s.status === "checking") return { kind: "checking", count: 0 };
    if (s.status === "error") return { kind: "error", count: 0 };
    if (s.issues.length > 0) return { kind: "found", count: s.issues.length };
    if (Date.now() < this.allGoodUntil) return { kind: "all_good", count: 0 };
    return { kind: "idle", count: 0 };
  }

  private view(): OverlayView {
    const win = this.doc.defaultView!;
    const area: place.Rect = { x: 0, y: 0, width: win.innerWidth, height: win.innerHeight };
    if (!this.active || !this.field) return { pill: null, marks: [], card: null, dark: false };
    const s = this.session.state;
    const b = this.field.adapter.box();
    const fieldRect: place.Rect = { x: b.left, y: b.top, width: b.width, height: b.height };
    // Hidden when the field is scrolled out of view.
    if (!place.intersect(fieldRect, area)) return { pill: null, marks: [], card: null, dark: this.dark };

    const markBoxes: MarkBox[] = [];
    if (s.text === this.field.adapter.getText()) {
      for (const m of marks(s)) {
        for (const r of this.field.adapter.rectsFor(m.start, m.end)) {
          if (r.top + r.height < 0 || r.top > area.height) continue;
          markBoxes.push({ id: m.id, left: r.left, top: r.top + r.height - 2, width: r.width, style: STYLE_TYPES.has(m.type) });
        }
      }
    }
    this.markBoxes = markBoxes;

    const show = longEnough(s.text) || this.cardOpen || s.issues.length > 0 || this.signedOut;
    const pk = this.pillKind();
    const pillAt = place.pill(fieldRect, null, PILL, area);
    const pill = show ? { at: pillAt, kind: pk.kind, count: pk.count, open: this.cardOpen } : null;

    let card: CardView | null = null;
    if (this.cardOpen) {
      const all = cards(s);
      let at = place.card({ x: pillAt.x, y: pillAt.y, ...PILL }, CARD, area);
      if (this.focusIssue !== null) {
        const box = markBoxes.find((m) => m.id === this.focusIssue);
        if (box) at = place.cardAtWord({ x: box.left, y: box.top - 18, width: box.width, height: 20 }, { width: CARD.width, height: 180 }, area);
      }
      const message =
        this.notice ??
        (s.status === "error"
          ? s.error
          : s.status === "ready" && all.length === 0
            ? t("card.noSuggestions")
            : null);
      card = {
        at,
        cards: all,
        focus: this.focusIssue,
        message: this.signedOut ? null : message,
        planLimit: s.planLimit,
        signedOut: this.signedOut,
        canUndo: s.undoText !== null,
        busy: this.busy,
      };
      // The bundled Tibetan font, loaded the first time a card shows Tibetan (plan §8).
      if (all.some((c) => isTibetan(c.word.before + c.word.after + c.explanation)) || getLang() === "bo") {
        void ensureTibetanFont(this.opts.ask, this.doc);
      }
    }
    return { pill, marks: markBoxes, card, dark: this.dark };
  }

  private draw(): void {
    const v = this.view();
    if (!v.pill && !v.card && v.marks.length === 0 && !this.mount) return;
    render(
      h(Overlay, {
        v,
        a: {
          pillClick: this.pillClick,
          accept: this.accept,
          dismiss: this.dismiss,
          acceptAll: this.acceptAll,
          undo: this.undo,
          close: () => {
            this.cardOpen = false;
            this.focusIssue = null;
            this.notice = null;
            this.schedule();
          },
          signIn: (e: MouseEvent) => {
            if (e.isTrusted) void this.opts.ask({ action: "signIn" });
          },
          plans: () => this.opts.openPlans(),
          cardEnter: () => {
            this.inCard = true;
            if (this.hoverClose) {
              clearTimeout(this.hoverClose);
              this.hoverClose = null;
            }
          },
          cardLeave: () => {
            this.inCard = false;
            if (this.focusIssue !== null) this.onMouseMove(new MouseEvent("mousemove", { clientX: -1, clientY: -1 }));
          },
        },
      }),
      this.ensureHost(),
    );
  }

  /** Test hook: the current session state. */
  get state() {
    return this.session.state;
  }
}

/**
 * True when this frame or any frame above it is on a site that is off (plan §7.4). An iframe
 * inside a bank page, such as a support chat, is off too (security review L4).
 */
export function frameBlocked(doc: Document): boolean {
  if (blockedUrl(doc.location.href)) return true;
  const ancestors = doc.location.ancestorOrigins;
  if (!ancestors) return false;
  for (let i = 0; i < ancestors.length; i++) {
    const origin = ancestors.item(i);
    if (!origin) continue;
    try {
      if (blockedHost(new URL(origin).hostname)) return true;
    } catch {
      return true; // an opaque origin we cannot read: stay off
    }
  }
  return false;
}

/** True when the user turned off this frame's site or the site of any page it is inside (plan §7.5). */
export function frameOff(doc: Document, s: Settings): boolean {
  if (s.offSites.length === 0) return false;
  if (hostOff(s, doc.location.hostname)) return true;
  const ancestors = doc.location.ancestorOrigins;
  if (!ancestors) return false;
  for (let i = 0; i < ancestors.length; i++) {
    const origin = ancestors.item(i);
    if (!origin) continue;
    try {
      if (hostOff(s, new URL(origin).hostname)) return true;
    } catch {
      // An opaque origin: frameBlocked already keeps Yigly off there.
    }
  }
  return false;
}
