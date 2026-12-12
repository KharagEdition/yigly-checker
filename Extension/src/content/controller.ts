// Content-script controller (plan §4, §5.3). Finds the focused field, applies the never-check
// rules, runs the check session (ported from Desktop), asks the worker for checks, draws the
// overlay and applies fixes through the editor adapter. Holds user text in memory for this tab only.

import { h, render } from "preact";
import { ContentEditableAdapter } from "../adapters/contenteditable";
import { TextareaAdapter } from "../adapters/textarea";
import type { EditorAdapter } from "../adapters/types";
import { MAX_TOOL_CHARS, type CheckReply, type SettleTrigger, type Tone, type Versions, type Voice, type WorkerError, type WorkerRequest, type WorkerResult } from "../bg/wire";
import { bareRating, draftRating, openDraft, payload, type Draft } from "../core/feedback";
import { emptyTool, defaultTarget, type Tab, type ToolState, type ToolTab } from "../overlay/Tools";
import * as place from "../core/placement";
import { CheckSession, autoCheckDelay, cards, checkedPart, dictionaryWordFor, longEnough, marks, type AutoTicket, type CheckAnswer, type CheckOutcome, type CheckRequest, type SessionState } from "../core/session";
import type { PillKind } from "../core/types";
import { OVERLAY_CSS } from "../overlay/css";
import { Overlay, type CardView, type MarkBox, type OverlayView } from "../overlay/Overlay";
import { editableRoot, skipReason } from "../policy/fields";
import { blockedHost, blockedUrl } from "../policy/sites";
import type { Ask } from "../ui/ask";
import { getLang, num, t } from "../i18n";
import { AI_RETRY_MS, failureKind, hiccupText, newIdempotencyKey, withOneRetry } from "../core/retry";
import { fairUsePauseText, localTime } from "../core/fair-use";
import { DEFAULT_SETTINGS, hostOff, type Settings } from "../settings";
import { ensureTibetanFont } from "../overlay/font";
import { pageIsDark } from "../overlay/theme";
import { isTibetan } from "../core/labels";
import { SelectionAssist } from "./assist";
import { shouldOffer, wordFromSpan } from "../../../shared/basic-check/dictionary";
import { emptyDictionaryView, parseProblem, problemText, type DictionaryView, type OfferAnswer } from "../dictionary";

const PILL = { width: 30, height: 30 };
const CARD = { width: 380, height: 420 };

/** A Rewrite / Translate / Humanize panel shows a Tibetan result (e.g. English text translated into Tibetan). */
const toolsShowTibetan = (tools: Record<string, Pick<ToolState, "versions">>): boolean => Object.values(tools).some((s) => s.versions.some(isTibetan));
export const THANKS_MS = 2000;
export const HOVER_OPEN_MS = 300;
export const HOVER_CLOSE_MS = 600;
export const ALL_GOOD_MS = 2000;
/** The basic check (local rules, no network) runs this long after typing stops. */
export const BASIC_DEBOUNCE_MS = 500;
/** An input event this soon after a real key press or beforeinput counts as the user's typing. */
export const TRUSTED_INPUT_MS = 1000;
/** How long to wait before asking again after a hiccup (core/retry.ts, Desktop api.rs RETRY_AFTER). */
export const CHECK_RETRY_MS = AI_RETRY_MS;

/**
 * A check answer worth asking for once more: no answer (no connection, dropped, time limit), the
 * AI failing or slow on the server (502/503/504, AI_* codes: core/retry.ts failureKind), or the
 * server's rules answer because the AI failed (not the fair-use rules answer: asking again gets the
 * same). Desktop api.rs is_transient, session.rs.
 */
export function isHiccup(res: WorkerResult<CheckReply>): boolean {
  if (!res.ok) return failureKind(res.error) !== null;
  const a = res.data.answer as { fallback?: unknown; fairUse?: { limited?: unknown } | null } | null | undefined;
  return a?.fallback === "rules" && a.fairUse?.limited !== true;
}

/** The card's tool tabs, empty (Desktop components/Tools.tsx: Rewrite, Humanize, Translate). */
const noTools = (): Record<ToolTab, ToolState> => ({ rewrite: emptyTool(), humanize: emptyTool(), translate: emptyTool() });
const noToolBase = (): Record<ToolTab, { full: string; start: number; end: number } | null> => ({ rewrite: null, humanize: null, translate: null });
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
  /**
   * False once the extension was updated, reloaded or removed under this page: this content
   * script is cut off from the worker for good (audit EXT-12). Default: always alive.
   */
  alive?: () => boolean;
  /** The personal dictionary's words and dismissal counts (storage.local, written by the worker). */
  dictionary?: () => DictionaryView;
  /**
   * False where the rules upload must never see the text (incognito: content.ts passes
   * !browser.extension.inIncognitoContext): the field id is then never sent. Default: true.
   */
  rulesUpload?: () => boolean;
  doc?: Document;
}

/** A random id for this page load: with the field's key it tells one text from another for the dismissal counts. */
function pageId(): string {
  const bytes = new Uint8Array(9);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(36).padStart(2, "0")).join("");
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
  private basicTimer: ReturnType<typeof setTimeout> | null = null;
  /** The text the basic check last ran on (it runs again only when the text changes). */
  private basicText: string | null = null;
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
  /** Re-measures when the editor's DOM changes under the text (images load, the page re-renders): EXT-11. */
  private mutations: MutationObserver | null = null;
  private shadow: ShadowRoot | null = null;
  private readonly keys = new WeakMap<HTMLElement, string>();
  private lastTrustedInput = 0;
  private dark = false;
  private boFace: string | null = null;
  private tab: Tab = "review";
  private tools: Record<ToolTab, ToolState> = noTools();
  /** What each tool's versions were made from: the whole text, or the selected part of it. */
  private toolBase: Record<ToolTab, { full: string; start: number; end: number } | null> = noToolBase();
  private draft: Draft | null = null;
  /** Thumbs per check (keyed by request id): once rated, the pair does nothing more. */
  private readonly rated = new Map<string, "up" | "down">();
  private thanksUntil = 0;
  private fbNote: string | null = null;
  /** A check is waiting for its answer; at most one is sent at a time (audit EXT-16). */
  private inFlight = false;
  /** The newest check asked for while one was in flight: sent when that one is answered. */
  private queued: CheckRequest | null = null;
  /** The field the queued check is for (its opaque id, for the rules upload). */
  private queuedField: string | null = null;
  /**
   * Fields (their opaque ids) whose text the basic check read since they last settled: the worker
   * may hold their final text for the rules upload (bg/rules-upload.ts), so blur, accept and close
   * tell it. Other fields send nothing on blur.
   */
  private readonly unsettled = new Set<string>();
  /** The extension went away under this page: only "reload the page" is left to say. */
  private orphaned = false;
  /** Yigly is writing into the field (its input events are not the user's typing). */
  private yiglyWriting = false;
  /** Selection assist: the button at the end of a selection and its popup. */
  private readonly assist: SelectionAssist;
  /** This page load, for the dismissal counts' text keys (never the text itself). */
  private readonly page = pageId();
  /** A word just added from a card ("Added X · Undo"), and the session from before it, for Undo. */
  private added: { word: string; snap: ReturnType<CheckSession["snapshot"]> } | null = null;

  constructor(private readonly opts: ControllerOptions) {
    this.doc = opts.doc ?? document;
    this.assist = new SelectionAssist({
      doc: this.doc,
      ask: opts.ask,
      field: () => (this.field && !this.orphaned ? this.field : null),
      settings: () => this.settings(),
      schedule: () => this.schedule(),
      openPlans: () => opts.openPlans(),
      setWriting: (on) => {
        this.yiglyWriting = on;
      },
    });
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
    // Capture: a textarea's own selectionchange is fired at the textarea.
    d.addEventListener("selectionchange", this.onSelection, true);
    d.addEventListener("mousedown", this.onPress, true);
    d.addEventListener("mouseup", this.onRelease, true);
    d.addEventListener("scroll", this.schedule, true);
    d.addEventListener("mousemove", this.onMouseMove, true);
    d.addEventListener("keydown", this.onKeyDown, true);
    d.addEventListener("visibilitychange", this.onVisibility);
    d.defaultView?.addEventListener("resize", this.schedule);
    // A field that already has focus when the script loads.
    const a = deepActive(d);
    if (a) this.attach(a);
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

  private dict(): DictionaryView {
    return this.opts.dictionary?.() ?? emptyDictionaryView();
  }

  /** The dictionary changed (here, in another tab, on the options page): its words' fixes go at once. */
  dictionaryChanged(): void {
    this.session.setDictionary(this.dict().words);
    if (this.started) this.schedule();
  }

  /** The settings changed (from the popup or options): stop at once, or pick the field up again. */
  settingsChanged(): void {
    if (!this.started) return;
    if (!this.enabled()) {
      this.stop();
      return;
    }
    this.session.setAutoCheck(this.settings().autoCheck);
    if (!this.settings().basicCheck) {
      this.session.clearBasic();
      this.basicText = null;
    }
    const a = deepActive(this.doc);
    if (a) this.attach(a);
    else this.schedule();
  }

  /**
   * The account changed in this browser (the worker's storage.local signal, read by content.ts).
   * Signed out, by the user or because the server ended the session: forget every field's text,
   * fixes and ratings in this tab. Signed in: a tab that showed "Sign in" can check again.
   */
  authChanged(signedIn: boolean): void {
    if (!this.started) return;
    this.assist.authChanged(signedIn);
    if (signedIn) {
      if (!this.signedOut && this.session.state.status !== "error") return;
      this.signedOut = false;
      this.session.clearError();
      this.cardOpen = false;
      this.notice = null;
      this.schedule();
      return;
    }
    if (this.autoTimer) clearTimeout(this.autoTimer);
    this.autoTimer = null;
    this.session.forgetAll();
    this.resetTools();
    this.rated.clear();
    this.cardOpen = false;
    this.focusIssue = null;
    this.notice = null;
    this.added = null;
    this.allGoodUntil = 0;
    this.signedOut = true;
    // Follow the field's text again (forgetAll emptied it) without starting a check.
    this.syncText(false);
  }

  /** Hides everything and forgets the field's pending timers; kept results stay parked. */
  private stop(): void {
    if (this.autoTimer) clearTimeout(this.autoTimer);
    this.autoTimer = null;
    if (this.basicTimer) clearTimeout(this.basicTimer);
    this.basicTimer = null;
    if (this.hoverOpen) clearTimeout(this.hoverOpen);
    if (this.hoverClose) clearTimeout(this.hoverClose);
    this.hoverOpen = this.hoverClose = null;
    this.assist.fieldGone();
    // Paused or turned off for this site: whatever the basic check read here is dropped, not sent.
    this.forgetRules();
    if (this.field) {
      this.session.park(this.field.key);
      this.field.adapter.dispose();
      this.unwatch();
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
    if (!this.enabled() || this.isOverlay(target)) return;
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
    // Another field: the selection popup belongs to the old one and closes (§5.3).
    this.assist.fieldGone();
    if (this.field) {
      // The user left the old field for this one: its text is final.
      this.settleRules("blur");
      this.session.park(this.field.key);
      this.field.adapter.dispose();
      this.unwatch();
    }
    const adapter =
      root.kind === "textarea" ? new TextareaAdapter(root.el as HTMLTextAreaElement, () => this.mirrorParent()) : new ContentEditableAdapter(root.el);
    const key = this.keyFor(root.el);
    this.field = { el: root.el, adapter, key };
    this.active = true;
    this.cardOpen = false;
    this.focusIssue = null;
    this.notice = null;
    this.added = null;
    this.resetTools();
    this.session.setAutoCheck(this.settings().autoCheck);
    this.dark = pageIsDark(root.el);
    const text = adapter.getText();
    const caret = adapter.getSelection()?.end ?? null;
    const resumed = this.session.resume(key, text, caret);
    this.arm(resumed ? resumed.ticket : this.session.setText(text, caret));
    this.basicText = null;
    this.armBasic();
    this.resize = new ResizeObserver(this.schedule);
    this.resize.observe(root.el);
    this.mutations = new MutationObserver(this.schedule);
    this.mutations.observe(root.el, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["style", "class"] });
    this.schedule();
  }

  /** Stops watching the field's size and DOM. */
  private unwatch(): void {
    this.resize?.disconnect();
    this.resize = null;
    this.mutations?.disconnect();
    this.mutations = null;
  }

  /** The closed shadow root (made on first use): the textarea's measuring copy lives there. */
  private mirrorParent(): ParentNode {
    this.ensureHost();
    return this.shadow ?? this.doc.documentElement;
  }

  private deactivate(): void {
    this.active = false;
    this.cardOpen = false;
    // The button goes; an open selection popup stays until ✕, Escape or (with the setting) a click outside.
    this.assist.blurred();
    this.schedule();
  }

  private readonly onFocusIn = (e: FocusEvent) => {
    const t = targetOf(e);
    if (t instanceof Element && !this.isOverlay(t)) {
      if (this.checkOrphaned()) return;
      this.attach(t);
    }
  };

  /**
   * True (and the controller winds down) when the extension is gone from under this page. The
   * pill stays long enough to say "reload the page"; closing that card removes the overlay.
   */
  private checkOrphaned(): boolean {
    if (this.orphaned) return true;
    if (this.opts.alive?.() !== false) return false;
    this.orphaned = true;
    if (!this.field) {
      this.teardown();
      return true;
    }
    if (this.autoTimer) clearTimeout(this.autoTimer);
    this.autoTimer = null;
    this.session.forgetAll();
    this.queued = null;
    this.notice = t("card.reload");
    this.cardOpen = true;
    this.focusIssue = null;
    this.schedule();
    return true;
  }

  /** Removes everything this content script added to the page and stops listening. */
  private teardown(): void {
    const d = this.doc;
    d.removeEventListener("keydown", this.onTrusted, true);
    d.removeEventListener("beforeinput", this.onTrusted, true);
    d.removeEventListener("focusin", this.onFocusIn, true);
    d.removeEventListener("focusout", this.onFocusOut, true);
    d.removeEventListener("input", this.onInput, true);
    d.removeEventListener("selectionchange", this.onSelection, true);
    d.removeEventListener("mousedown", this.onPress, true);
    d.removeEventListener("mouseup", this.onRelease, true);
    d.removeEventListener("scroll", this.schedule, true);
    d.removeEventListener("mousemove", this.onMouseMove, true);
    d.removeEventListener("keydown", this.onKeyDown, true);
    d.removeEventListener("visibilitychange", this.onVisibility);
    d.defaultView?.removeEventListener("resize", this.schedule);
    this.assist.fieldGone();
    if (this.field) {
      this.field.adapter.dispose();
      this.resize?.disconnect();
      this.field = null;
    }
    if (this.frame) this.doc.defaultView?.cancelAnimationFrame(this.frame);
    this.frame = 0;
    if (this.mount) render(null, this.mount);
    this.host?.remove();
    this.host = null;
    this.mount = null;
    this.started = false;
  }

  private readonly onFocusOut = (e: FocusEvent) => {
    const next = e.relatedTarget;
    if (next instanceof Element && (this.isOverlay(next) || (this.field && this.field.el.contains(next)))) return;
    // Results stay (plan §4 step 6); the pill hides until the field has focus again.
    setTimeout(() => {
      const a = deepActive(this.doc);
      if (this.field && a && (this.field.el === a || this.field.el.contains(a))) return;
      if (!this.inCard) {
        this.settleRules("blur");
        this.deactivate();
      }
    }, 0);
  };

  /** The tab was hidden (switched away, minimised, closing): the field's text is final. */
  private readonly onVisibility = () => {
    if (this.doc.visibilityState === "hidden") this.settleRules("blur");
  };

  /**
   * Tells the worker that the field's text is final (bg/rules-upload.ts): signed in and online it
   * uploads the text the basic check last read there, once. Only for a field the basic check read
   * since it last settled; the id is opaque (never the URL or the field's name).
   */
  private settleRules(trigger: SettleTrigger, fieldId: string | null = this.textKey()): void {
    if (!fieldId || this.orphaned || !this.unsettled.delete(fieldId)) return;
    void this.opts.ask({ action: "rulesSettle", fieldId, trigger });
  }

  /** Tells the worker to drop every pending text of this frame's fields (paused, site off). */
  private forgetRules(): void {
    if (this.orphaned) return;
    for (const fieldId of this.unsettled) void this.opts.ask({ action: "rulesForget", fieldId });
    this.unsettled.clear();
  }

  /** The field's id for the rules upload, or null where the text must never be uploaded (incognito). */
  private uploadId(): string | null {
    return this.opts.rulesUpload?.() === false ? null : this.textKey();
  }

  private readonly onTrusted = (e: Event) => {
    const t = targetOf(e);
    if (e.isTrusted && this.field && t instanceof Node && this.field.el.contains(t)) this.lastTrustedInput = Date.now();
  };

  private readonly onInput = (e: Event) => {
    const t = targetOf(e);
    if (!this.field || !(t instanceof Node) || !this.field.el.contains(t)) return;
    if (this.checkOrphaned()) return;
    this.notice = null;
    // A page script can fire input events itself; only the user's own typing may start an
    // auto-check, so a page cannot spend the user's quota (security review L3).
    const byYigly = this.yiglyWriting;
    const byUser = !byYigly && (e.isTrusted || Date.now() - this.lastTrustedInput < TRUSTED_INPUT_MS);
    this.syncText(byUser);
    this.assist.input(byYigly);
  };

  private readonly onSelection = () => {
    if (!this.active) return;
    this.schedule();
    if (!this.yiglyWriting) this.assist.selectionChanged();
  };

  /** A mouse press: the selection button waits for the release; a press outside may close the popup. */
  private readonly onPress = (e: MouseEvent) => {
    if (!e.isTrusted) return;
    const t = targetOf(e);
    if (t instanceof Element && this.isOverlay(t)) return;
    this.assist.mouseDownAt(e);
    this.assist.pressedOutside(e.clientX, e.clientY);
  };

  private readonly onRelease = (e: MouseEvent) => {
    if (!e.isTrusted) return;
    // Always: a press that moved focus off the field must not leave the assist waiting for it.
    this.assist.mouseUp(this.active);
  };

  private readonly onKeyDown = (e: KeyboardEvent) => {
    if (!e.isTrusted) return; // a page script cannot close the card or the form (security review L1)
    if (e.key === "Escape" && this.assist.escape()) return;
    if (e.key === "Escape" && this.draft) {
      this.draftClose();
      return;
    }
    if (e.key === "Escape" && this.cardOpen) {
      const fromCard = this.inCardFocus();
      this.cardOpen = false;
      this.settleRules("close");
      this.focusIssue = null;
      this.schedule();
      if (fromCard) this.field?.el.focus();
    }
  };

  private syncText(mayAutoCheck = false): void {
    if (!this.field) return;
    const text = this.field.adapter.getText();
    const caret = this.field.adapter.getSelection()?.end ?? null;
    const ticket = this.session.setText(text, caret);
    if (mayAutoCheck) this.arm(ticket);
    this.armBasic();
    this.schedule();
  }

  /** Focus is on a button inside the card (the user is moving through it with the keyboard). */
  private inCardFocus(): boolean {
    return this.host !== null && this.doc.activeElement === this.host;
  }

  /** Our own overlay, including elements inside its shadow root (composedPath reaches them when it is open). */
  private isOverlay(el: Element): boolean {
    if (this.host === null) return false;
    return el === this.host || this.host.contains(el) || (this.shadow !== null && el.getRootNode() === this.shadow);
  }

  // ------------------------------------------------------------------ checks

  private arm(ticket: AutoTicket | null): void {
    if (!ticket || this.orphaned) return;
    if (this.autoTimer) clearTimeout(this.autoTimer);
    this.autoTimer = setTimeout(() => {
      this.autoTimer = null;
      const req = this.session.runScheduled(ticket);
      if (req) void this.run(req);
    }, autoCheckDelay(this.settings().basicCheck));
  }

  /**
   * Runs the basic check (bg/basic.ts) on the field's text once typing pauses. It runs in the
   * extension's own worker: no network call and no words from the plan, so a page's own input
   * events may start it too. Skipped when the text did not change since the last run, or when the
   * full check has already checked this text.
   */
  private armBasic(): void {
    if (this.basicTimer) clearTimeout(this.basicTimer);
    this.basicTimer = null;
    if (this.orphaned || !this.field || !this.settings().basicCheck) return;
    const s = this.session.state;
    if (s.text === this.basicText || !longEnough(s.text) || (s.status === "ready" && s.checkedText === s.text)) return;
    this.basicTimer = setTimeout(() => {
      this.basicTimer = null;
      void this.runBasic();
    }, BASIC_DEBOUNCE_MS);
  }

  private async runBasic(): Promise<void> {
    const s = this.session.state;
    const text = s.text;
    // The full check is running or has answered for this text: its fixes are better (and Harper
    // need not be loaded at all).
    if (s.status === "checking" || (s.status === "ready" && s.checkedText === text)) return;
    if (text === this.basicText || this.checkOrphaned()) return;
    // Marks the text as being checked, so a pause in typing does not ask again meanwhile.
    this.basicText = text;
    // The field's opaque id: signed in, the worker keeps this run for the rules upload until the
    // text settles (bg/rules-upload.ts).
    const fieldId = this.uploadId();
    const res = await this.opts.ask<CheckAnswer>(fieldId ? { action: "basic", text, fieldId } : { action: "basic", text });
    if (res.ok && fieldId) this.unsettled.add(fieldId);
    if (!res.ok || this.orphaned || !this.settings().basicCheck) return;
    // Not taken (a full check started meanwhile, or the user typed): forget the run, so a full
    // check that then fails lets the basic check run on this text again (armBasic skips basicText).
    if (!this.session.finishBasic(text, res.data ?? {}) && this.basicText === text) this.basicText = null;
    this.schedule();
  }

  /** The words shown for a worker error: the server's own message when it sent one. */
  private errorText(e: WorkerError): string {
    if (e.kind === "signed_out") this.signedOut = true;
    if (e.kind === "fair_use") return fairUsePauseText(e);
    // A hiccup is shown only once its one repeat failed too: say which kind it was.
    const hiccup = hiccupText(e);
    if (hiccup) return hiccup;
    return (
      e.message ??
      (e.kind === "network"
        ? t("error.network")
        : e.kind === "rate_limited"
          ? t("error.rateLimited")
          : e.kind === "signed_out"
            ? t("card.signInToCheck")
            : t("error.other"))
    );
  }

  private toOutcome(res: WorkerResult<CheckReply>): CheckOutcome {
    if (res.ok) return { ok: true, response: (res.data.answer ?? {}) as CheckAnswer, requestId: res.data.requestId };
    const e = res.error;
    const message = this.errorText(e);
    return {
      ok: false,
      error: {
        message,
        code: e.code ?? null,
        status: null,
        details: e.kind === "fair_use" ? { scope: "fair-use" } : e.maxChars !== undefined ? { maxChars: e.maxChars } : null,
      },
    };
  }

  private async run(first: CheckRequest): Promise<void> {
    // One check in flight at a time: a newer request waits and replaces any older waiting one.
    // The session already ignores the answer to an older job, so it would only cost words.
    if (this.inFlight) {
      this.queued = first;
      this.queuedField = this.uploadId();
      this.schedule();
      return;
    }
    if (this.checkOrphaned()) return;
    this.inFlight = true;
    let req: CheckRequest | null = first;
    // With the field's id the worker settles the rules upload of that field ('ai_check').
    let fieldId = this.uploadId();
    this.schedule();
    let retried = false;
    while (req) {
      if (fieldId) this.unsettled.delete(fieldId);
      // One Idempotency-Key per check: its one repeat below sends the same key and body, so the
      // server does not charge it twice (core/retry.ts).
      const key = newIdempotencyKey();
      const message: WorkerRequest = fieldId ? { action: "check", text: req.part, fieldId, key } : { action: "check", text: req.part, key };
      let res = await this.opts.ask<CheckReply>(message);
      // A hiccup on the server's or the network's side: the same check usually works a moment
      // later, so ask once more before showing an error (Desktop session.rs RETRY_AFTER). The pill
      // keeps saying "Checking…" meanwhile. Not when the user typed since (that answer is dropped).
      if (!retried && isHiccup(res)) {
        retried = true;
        await new Promise((r) => setTimeout(r, CHECK_RETRY_MS));
        if (!this.orphaned && this.session.isCurrent(req)) res = await this.opts.ask<CheckReply>(message);
      }
      if (res.ok) this.signedOut = false;
      req = this.session.finishCheck(req, this.toOutcome(res));
      if (!req && this.queued) {
        // Skip a waiting request the user has typed over since (its answer would be thrown away).
        req = this.session.isCurrent(this.queued) ? this.queued : null;
        fieldId = this.queuedField;
        this.queued = null;
        this.queuedField = null;
      }
    }
    this.inFlight = false;
    if (this.orphaned) return;
    const s = this.session.state;
    if (s.status === "ready" && s.issues.length === 0) {
      this.allGoodUntil = Date.now() + ALL_GOOD_MS;
      if (this.allGoodTimer) clearTimeout(this.allGoodTimer);
      this.allGoodTimer = setTimeout(this.schedule, ALL_GOOD_MS + 10);
    }
    if (s.status === "error" && this.cardOpen === false && (s.planLimit || this.signedOut)) this.cardOpen = true;
    // A failed full check leaves the basic check to underline what it can.
    if (s.status === "error") this.armBasic();
    this.schedule();
  }

  /** The pill was clicked by the user (a page script cannot fake it: plan §11). */
  private readonly pillClick = (e: MouseEvent) => {
    if (!e.isTrusted || !this.field) return;
    if (this.checkOrphaned()) {
      this.cardOpen = !this.cardOpen;
      if (!this.cardOpen) this.teardown();
      else this.schedule();
      return;
    }
    // Opened with the keyboard (Enter or Space on the pill): focus moves into the card (EXT-20).
    this.focusCard = e.detail === 0;
    if (this.signedOut) {
      if (this.cardOpen) {
        this.cardOpen = false;
        this.schedule();
        return;
      }
      // Try again: the user may have signed in somewhere this tab did not hear about. If still
      // signed out, the check answers so and the card opens with "Sign in".
      this.signedOut = false;
      this.session.clearError();
    }
    this.syncText();
    const s = this.session.state;
    // Only the basic check's underlines so far: the click opens the card and runs the full check,
    // whose answer replaces them.
    const onlyBasic = s.issues.length > 0 && s.issues.every((i) => i.basic) && !(s.status === "ready" && s.checkedText === s.text);
    if ((s.issues.length > 0 && !onlyBasic) || this.cardOpen) {
      if (this.cardOpen) this.settleRules("close");
      this.cardOpen = !this.cardOpen;
      this.focusIssue = null;
      this.schedule();
      return;
    }
    if (onlyBasic) {
      this.cardOpen = true;
      this.focusIssue = null;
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

  private async acceptOne(id: number, choice?: string): Promise<boolean> {
    const snap = this.session.snapshot();
    const applied = this.session.accept(id, choice);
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

  /** Why a change could not be written: the input method is still composing, or the text moved. */
  private failNote(): string {
    return this.field?.adapter.isComposing() ? t("card.finishTyping") : t("card.noLongerMatches");
  }

  /** Accept, or for a possible issue the option the user picked. */
  private readonly accept = async (id: number, e: MouseEvent, choice?: string) => {
    if (!e.isTrusted || this.busy) return;
    this.busy = true;
    this.schedule();
    const ok = await this.acceptOne(id, choice);
    this.busy = false;
    this.notice = ok ? null : this.failNote();
    if (ok) this.settleRules("accept");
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
    let done = 0;
    // One at a time, last in the text first; a fix the editor refuses stays in the list (plan §4).
    for (const id of this.session.issueIdsBackToFront()) {
      if (await this.acceptOne(id)) done++;
      else failed++;
    }
    this.session.squashUndo(depth);
    this.busy = false;
    this.notice = failed > 0 ? this.failNote() : null;
    if (done > 0) this.settleRules("accept");
    this.syncText();
  };

  /** The text key of the field being checked, for the dismissal counts. */
  private textKey(): string | null {
    return this.field ? `${this.page}-${this.field.key}` : null;
  }

  /** A card on these words was dismissed or reported wrong: counted toward "You often keep X" (device only). */
  private noteDismissal(original: string): void {
    const word = wordFromSpan(original);
    const textKey = this.textKey();
    if (word && textKey) void this.opts.ask({ action: "dictionaryDismissed", word, textKey });
  }

  /** Takes the cards of `word` away now (optimistic) and keeps what Undo needs. */
  private dropWord(word: string): void {
    const snap = this.session.snapshot();
    this.session.setDictionary([...this.dict().words, word]);
    this.added = { word, snap };
    this.notice = null;
    if (this.focusIssue !== null && !this.session.state.issues.some((i) => i.id === this.focusIssue)) this.focusIssue = null;
    this.schedule();
  }

  /** Adds `word` (its cards go now), then asks the worker to keep and sync it. */
  private async addWord(word: string, ask: () => Promise<WorkerResult<unknown>>): Promise<void> {
    this.dropWord(word);
    const snap = this.added?.snap;
    const res = await ask();
    if (res.ok || this.added?.word !== word || !snap) return;
    // Refused (list full, or a word the worker does not take): the cards come back if nothing changed since.
    this.added = null;
    if (this.session.state.text === snap.state.text) this.session.restore(snap);
    this.notice = problemText(parseProblem(res.error.code), this.dict().limit);
    this.schedule();
  }

  /** The word on this card's fix that "Add to dictionary" adds, or null. */
  private cardWord(id: number): string | null {
    const s = this.session.state;
    const issue = s.issues.find((i) => i.id === id);
    return issue ? dictionaryWordFor(issue, s.text) : null;
  }

  private readonly addWordFromCard = (id: number, e: MouseEvent) => {
    if (!e.isTrusted || this.busy) return;
    const word = this.cardWord(id);
    if (word) void this.addWord(word, () => this.opts.ask({ action: "dictionaryAdd", word }));
  };

  /** "You often keep X": Add (the worker adds it and stops counting it), Not now, or Never. */
  private readonly answerOffer = (id: number, answer: OfferAnswer, e: MouseEvent) => {
    if (!e.isTrusted || this.busy) return;
    const word = this.cardWord(id);
    if (!word) return;
    if (answer === "add") {
      void this.addWord(word, () => this.opts.ask({ action: "dictionaryOffer", word, answer }));
      return;
    }
    void this.opts.ask({ action: "dictionaryOffer", word, answer });
    this.schedule();
  };

  /** Undo of "Added X": the word leaves the dictionary and, if the text is as it was, its cards come back. */
  private readonly undoAdd = async (e: MouseEvent) => {
    const added = this.added;
    if (!e.isTrusted || !added) return;
    this.added = null;
    this.schedule();
    const res = await this.opts.ask({ action: "dictionaryRemove", word: added.word });
    if (!res.ok) return;
    if (this.session.state.text === added.snap.state.text) {
      this.session.restore(added.snap);
      this.session.setDictionary(this.dict().words.filter((w) => w !== added.word));
    }
    this.basicText = null;
    this.armBasic();
    this.schedule();
  };

  private readonly dismiss = (id: number) => {
    const issue = this.session.dismiss(id);
    if (issue) this.noteDismissal(issue.original);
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
      this.notice = this.failNote();
    }
    this.arm(r.ticket);
    this.syncText();
  };

  /** Puts back what the last Undo took away (Desktop's Redo; core/session.ts keeps the stack). */
  private readonly redo = async (e: MouseEvent) => {
    if (!e.isTrusted || !this.field || this.busy) return;
    const snap = this.session.snapshot();
    const r = this.session.redo();
    if (!r) return;
    this.busy = true;
    const ok = await this.applyEdits(r.applied.edits);
    this.busy = false;
    if (!ok) {
      this.session.restore(snap);
      this.notice = this.failNote();
    }
    this.arm(r.ticket);
    this.syncText();
  };

  // ------------------------------------------------------------------ Rewrite, Humanize and Translate

  private resetTools(): void {
    this.tab = "review";
    this.tools = noTools();
    this.toolBase = noToolBase();
    this.draft = null;
    this.fbNote = null;
  }

  private setTool(tab: ToolTab, patch: Partial<ToolState>): void {
    this.tools = { ...this.tools, [tab]: { ...this.tools[tab], ...patch } };
    this.schedule();
  }

  private readonly setTab = (tab: Tab) => {
    this.tab = tab;
    if (tab === "translate" && this.tools.translate.pick === null) {
      this.syncText();
      this.setTool("translate", { pick: this.settings().translateTo ?? defaultTarget(this.session.state.text) });
    }
    this.schedule();
  };

  /** Makes versions of the selected text, or of the whole text when nothing is selected. */
  private readonly runTool = async (tab: ToolTab, pick: string, fresh: boolean, e: MouseEvent) => {
    if (!e.isTrusted || !this.field) return;
    this.syncText();
    const full = this.session.state.text;
    const sel = this.field.adapter.getSelection();
    const part = sel && sel.end > sel.start ? { start: sel.start, end: sel.end } : { start: 0, end: full.length };
    const text = full.slice(part.start, part.end);
    const selection = part.start > 0 || part.end < full.length;
    if (!text.trim()) return this.setTool(tab, { ...emptyTool(pick), error: t("tools.empty") });
    if (text.length > MAX_TOOL_CHARS) {
      return this.setTool(tab, { ...emptyTool(pick), error: t("tools.tooLong", { n: num(MAX_TOOL_CHARS) }) });
    }
    const field = this.field;
    this.setTool(tab, { ...emptyTool(pick), loading: true });
    // Asked once more, with the same key, after a hiccup (core/retry.ts); not when the answer is no longer wanted.
    const res = await withOneRetry(
      (key) =>
        tab === "rewrite"
          ? this.opts.ask<Versions>({ action: "rewrite", text, tone: pick as Tone, fresh, key })
          : tab === "humanize"
            ? this.opts.ask<Versions>({ action: "humanize", text, voice: pick as Voice, key })
            : this.opts.ask<Versions>({ action: "translate", text, target: pick, key }),
      { goOn: () => !this.orphaned && this.field === field && this.tools[tab].pick === pick && this.tools[tab].loading },
    );
    // The user moved to another field or picked something else meanwhile: drop this answer.
    if (this.field !== field || this.tools[tab].pick !== pick || !this.tools[tab].loading) return;
    if (!res.ok && res.error.kind === "premium_required") {
      // Humanize is Premium on the server (as on Desktop and the website): say so and offer the plans.
      return this.setTool(tab, { loading: false, error: t("tools.premium"), upgrade: true });
    }
    if (!res.ok) return this.setTool(tab, { loading: false, error: this.errorText(res.error) });
    if (res.data.versions.length === 0) return this.setTool(tab, { loading: false, error: t("tools.noResult") });
    this.toolBase = { ...this.toolBase, [tab]: { full, ...part } };
    this.setTool(tab, { loading: false, versions: res.data.versions, chosen: 0, selection });
  };

  private readonly chooseVersion = (tab: ToolTab, i: number) => {
    this.setTool(tab, { chosen: i, note: null });
  };

  /** "Use this": the chosen version replaces what it was made from (one Undo step). */
  private readonly useVersion = async (tab: ToolTab, e: MouseEvent) => {
    if (!e.isTrusted || !this.field || this.busy) return;
    const tool = this.tools[tab];
    const version = tool.versions[tool.chosen];
    const base = this.toolBase[tab];
    if (version === undefined || !base) return;
    this.syncText();
    if (this.field.adapter.getText() !== base.full || this.session.state.text !== base.full) {
      return this.setTool(tab, { note: t("tools.changed") });
    }
    const next = base.full.slice(0, base.start) + version + base.full.slice(base.end);
    const snap = this.session.snapshot();
    const applied = this.session.replaceText(next);
    if (!applied) return this.setTool(tab, { note: t("tools.done") });
    this.busy = true;
    this.schedule();
    const ok = await this.applyEdits(applied.edits);
    this.busy = false;
    if (!ok) {
      this.session.restore(snap);
      this.syncText();
      return this.setTool(tab, { note: this.failNote() });
    }
    this.toolBase = noToolBase();
    this.tools = { rewrite: emptyTool(this.tools.rewrite.pick), humanize: emptyTool(this.tools.humanize.pick), translate: emptyTool(this.tools.translate.pick) };
    this.setTool(tab, { note: t("tools.done") });
    this.syncText();
  };

  private readonly copyVersion = async (tab: ToolTab, e: MouseEvent) => {
    if (!e.isTrusted) return;
    const tool = this.tools[tab];
    const version = tool.versions[tool.chosen];
    if (version === undefined) return;
    try {
      await navigator.clipboard.writeText(version);
      this.setTool(tab, { note: t("tools.copied") });
    } catch {
      // The page's permissions policy can block the clipboard; nothing else to do.
    }
  };

  // ------------------------------------------------------------------ feedback

  /** The finished check that feedback points at (its X-Request-ID), or null. */
  private ratingKey(): string | null {
    const s = this.session.state;
    return s.status === "ready" && s.requestId ? s.requestId : null;
  }

  /** The session as feedback reports it: its text is only the part that was checked (EXT-14). */
  private feedbackState(): SessionState {
    const s = this.session.state;
    return { ...s, text: checkedPart(s) };
  }

  private sendFeedback(body: Record<string, unknown>): Promise<boolean> {
    return this.opts.ask<null>({ action: "feedback", payload: body }).then((r) => r.ok);
  }

  private readonly thumbsUp = (e: MouseEvent) => {
    const key = this.ratingKey();
    if (!e.isTrusted || !key || this.rated.has(key)) return;
    this.rated.set(key, "up");
    this.thanksUntil = Date.now() + THANKS_MS;
    setTimeout(this.schedule, THANKS_MS + 10);
    void this.sendFeedback(bareRating(this.session.state, "up"));
    this.schedule();
  };

  private openForm(d: Draft): void {
    this.draft = d;
    this.focusIssue = null; // the form needs the full card, not a word's hover card
    this.cardOpen = true;
    this.tab = "review";
    this.fbNote = null;
    this.schedule();
  }

  private readonly thumbsDown = (e: MouseEvent) => {
    const key = this.ratingKey();
    if (!e.isTrusted || !key || this.rated.has(key)) return;
    this.rated.set(key, "down");
    this.openForm(openDraft("thumbs_down", this.feedbackState()));
  };

  private readonly wrong = (id: number, e: MouseEvent) => {
    if (!e.isTrusted) return;
    const card = cards(this.session.state).find((c) => c.id === id);
    if (!card) return;
    // "Wrong suggestion" counts as a dismissal toward "You often keep X" (plan §3.4).
    this.noteDismissal(card.original);
    this.openForm(openDraft("suggestion", this.feedbackState(), card));
  };

  private readonly report = (e: MouseEvent) => {
    if (!e.isTrusted) return;
    this.openForm(openDraft("check", this.feedbackState()));
  };

  private readonly draftChange = (d: Draft) => {
    this.draft = d;
    this.schedule();
  };

  /** Cancel: after a thumbs down the bare rating is still sent, once (Desktop rule). */
  private readonly draftClose = () => {
    if (this.draft?.entry === "thumbs_down") void this.sendFeedback(bareRating(this.session.state, "down"));
    this.draft = null;
    this.field?.el.focus();
    this.schedule();
  };

  private readonly draftSend = async (e: MouseEvent) => {
    if (!e.isTrusted || !this.draft) return;
    const d: Draft = { ...this.draft, sending: true, failed: false };
    this.draft = d;
    this.schedule();
    const state = this.session.state;
    const suggestions = d.entry === "check" ? this.session.suggestionReport() : undefined;
    const ok = await this.sendFeedback(payload(this.feedbackState(), cards(state), draftRating(d), d, suggestions));
    if (this.draft !== d) return;
    if (ok) {
      const key = this.ratingKey();
      if (d.entry === "suggestion" && key) this.rated.set(key, "down");
      this.draft = null;
      this.fbNote = t("fb.sent");
      this.field?.el.focus();
    } else {
      this.draft = { ...d, sending: false, failed: true };
    }
    this.schedule();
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
    this.shadow = shadow;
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
    if (!this.field) return { pill: null, marks: [], card: null, dark: false };
    const b = this.field.adapter.box();
    const fieldRect: place.Rect = { x: b.left, y: b.top, width: b.width, height: b.height };
    // Hidden when the field is scrolled out of view.
    if (!place.intersect(fieldRect, area)) return { pill: null, marks: [], card: null, dark: this.dark };
    // The selection popup stays while focus is elsewhere on the page (only ✕ and Escape close it).
    const assist = this.assist.view(area);
    // The selection popup needs the bundled Tibetan font as much as the card: without it Tibetan
    // UI text, a Tibetan selection or a translation into Tibetan (the default for English text)
    // falls back to a tiny system font. Checked only until the font is there (no text read per frame).
    if (assist.popup && !this.boFace && (getLang() === "bo" || toolsShowTibetan(assist.popup.tools) || isTibetan(this.field.adapter.getText()))) this.loadTibetanFont();
    if (!this.active) return { pill: null, marks: [], card: null, dark: this.dark, assist, boFace: this.boFace };
    const s = this.session.state;

    const markBoxes: MarkBox[] = [];
    if (s.text === this.field.adapter.getText()) {
      const shown = marks(s);
      // One text map (or mirror) for every underline of this frame.
      const rects = this.field.adapter.rectsForAll(shown);
      for (const [k, m] of shown.entries()) {
        for (const r of rects[k] ?? []) {
          if (r.top + r.height < 0 || r.top > area.height) continue;
          markBoxes.push({ id: m.id, left: r.left, top: r.top + r.height - 2, width: r.width, style: STYLE_TYPES.has(m.type) || m.options !== undefined, basic: m.basic === true });
        }
      }
    }
    this.markBoxes = markBoxes;

    const show = longEnough(s.text) || this.cardOpen || s.issues.length > 0 || this.signedOut || this.orphaned;
    const pk = this.pillKind();
    const pillAt = place.pill(fieldRect, null, PILL, area);
    const pill = show ? { at: pillAt, kind: pk.kind, count: pk.count, open: this.cardOpen } : null;

    let card: CardView | null = null;
    const rateKey = this.ratingKey();
    if (this.cardOpen) {
      // Each card's dictionary action: a word that would take the fix away, asked about when often kept.
      const dismissals = this.dict().dismissals;
      const all = cards(s).map((c) => {
        const issue = s.issues.find((i) => i.id === c.id);
        const word = issue ? dictionaryWordFor(issue, s.text) : null;
        return word ? { ...c, dictWord: word, offer: shouldOffer(dismissals, word) } : c;
      });
      let at = place.card({ x: pillAt.x, y: pillAt.y, ...PILL }, CARD, area);
      if (this.focusIssue !== null) {
        const box = markBoxes.find((m) => m.id === this.focusIssue);
        if (box) at = place.cardAtWord({ x: box.left, y: box.top - 18, width: box.width, height: 20 }, { width: CARD.width, height: 180 }, area);
      }
      const message =
        this.notice ??
        (s.status === "error"
          ? s.error
          : s.fallback
            ? fairUseNote(s.aiBackAt) ?? t("card.aiUnavailable")
            : s.status === "ready" && all.length === 0
            ? // The promise "checks as you go" holds only while auto-check runs.
              this.settings().autoCheck && !this.session.autoCheckStopped
              ? t("card.noSuggestions")
              : t("card.noSuggestionsManual")
            : null);
      card = {
        at,
        cards: all,
        focus: this.focusIssue,
        message: this.signedOut && !this.orphaned ? null : message,
        planLimit: s.planLimit && !this.orphaned,
        signedOut: this.signedOut && !this.orphaned,
        canUndo: s.undoText !== null,
        canRedo: s.redoText !== null,
        busy: this.busy,
        tab: this.tab,
        tools: this.tools,
        draft: this.draft,
        rating: rateKey ? (this.rated.get(rateKey) ?? null) : null,
        canRate: rateKey !== null,
        thanks: Date.now() < this.thanksUntil,
        fbNote: this.fbNote,
        added: this.added?.word ?? null,
      };
      // The bundled Tibetan font, loaded the first time a card shows Tibetan (plan §8).
      if (getLang() === "bo" || toolsShowTibetan(this.tools) || all.some((c) => isTibetan(c.word.before + c.word.after + c.explanation))) this.loadTibetanFont();
    }
    return { pill, marks: markBoxes, card, dark: this.dark, boFace: this.boFace, assist };
  }

  /** Loads the bundled Tibetan font once per page (font.ts caches it) and redraws with it. */
  private loadTibetanFont(): void {
    if (this.boFace) return;
    void ensureTibetanFont(this.opts.ask, this.doc).then((family) => {
      if (family && family !== this.boFace) {
        this.boFace = family;
        this.schedule();
      }
    });
  }

  private focusCard = false;

  private draw(): void {
    const v = this.view();
    const focusCard = this.focusCard && v.card !== null;
    this.focusCard = false;
    const assistShown = v.assist !== undefined && (v.assist.button !== null || v.assist.popup !== null);
    if (!v.pill && !v.card && v.marks.length === 0 && !assistShown && !this.mount) return;
    render(
      h(Overlay, {
        v,
        a: {
          pillClick: this.pillClick,
          accept: this.accept,
          dismiss: this.dismiss,
          acceptAll: this.acceptAll,
          undo: this.undo,
          redo: this.redo,
          close: () => {
            if (this.orphaned) return this.teardown();
            if (this.draft) this.draftClose();
            if (this.cardOpen) this.settleRules("close");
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
          tools: {
            setTab: this.setTab,
            run: (tab, pick, fresh, e) => void this.runTool(tab, pick, fresh, e),
            choose: this.chooseVersion,
            use: (tab, e) => void this.useVersion(tab, e),
            copy: (tab, e) => void this.copyVersion(tab, e),
            plans: () => this.opts.openPlans(),
          },
          thumbsUp: this.thumbsUp,
          thumbsDown: this.thumbsDown,
          wrong: this.wrong,
          report: this.report,
          draftChange: this.draftChange,
          draftSend: (e: MouseEvent) => void this.draftSend(e),
          draftClose: this.draftClose,
          assist: this.assist.actions,
          addWord: this.addWordFromCard,
          offer: this.answerOffer,
          undoAdd: (e: MouseEvent) => void this.undoAdd(e),
          cardLeave: () => {
            this.inCard = false;
            if (this.focusIssue !== null) this.onMouseMove(new MouseEvent("mousemove", { clientX: -1, clientY: -1 }));
          },
        },
      }),
      this.ensureHost(),
    );
    // Keyboard users land on the card's first button; Escape and Close return to the field.
    if (focusCard) (this.mount?.querySelector(".panel button") as HTMLElement | null)?.focus();
  }

  /** Test hook: the current session state. */
  get state() {
    return this.session.state;
  }

  /** Test hook: selection assist's state. */
  get assistState() {
    return this.assist.state;
  }
}

/**
 * The element an event really started on: inside an open shadow root, `e.target` seen from the
 * document is only the shadow host (audit EXT-7).
 */
function targetOf(e: Event): EventTarget | null {
  const path = typeof e.composedPath === "function" ? e.composedPath() : [];
  return path[0] ?? e.target;
}

/** The focused element, looking into open shadow roots (a web component's own textarea). */
export function deepActive(doc: Document): Element | null {
  let a: Element | null = doc.activeElement;
  while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
  return a;
}

/**
 * A frame with no address of its own (about:blank, about:srcdoc, blob:), where rich editors put a
 * designMode document: it is judged by the pages it is inside (audit EXT-6).
 */
function inheritsOrigin(href: string): boolean {
  return /^(about:|blob:)/i.test(href);
}

/**
 * True when this frame or any frame above it is on a site that is off (plan §7.4). An iframe
 * inside a bank page, such as a support chat, is off too (security review L4).
 */
export function frameBlocked(doc: Document): boolean {
  const ancestors = doc.location.ancestorOrigins;
  if (inheritsOrigin(doc.location.href)) {
    // Only inside a page, and only when every page above it may be checked (below).
    if (!ancestors || ancestors.length === 0) return true;
  } else if (blockedUrl(doc.location.href)) return true;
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

/**
 * The card's note when the rules answered because Premium's fair-use limit is reached: the time AI is
 * back, in the user's own clock. Null when there is no (valid) time: the plain "AI unavailable" note.
 */
export function fairUseNote(aiBackAt: string | null): string | null {
  const time = localTime(aiBackAt);
  return time ? t("card.fairUseRules", { time }) : null;
}
