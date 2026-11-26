// ============================================
// Selection assist on the website editor (docs/engineering/SELECTION-ASSIST.md §1, §4.2, §5).
//
// Select text → after 300 ms a small Yigly button at the end of the selection → click → a popup with
// Fix / Rewrite / Translate / Humanize working on the selection only. Nothing is sent before the
// button is clicked, and nothing for Free and Starter users (they get the upgrade view).
//
// This hook owns the editor side: when the button shows, the popup's range and highlight, the
// requests, applying and Undo, and the close rules. The popup state itself is the pure reducer in
// ./state.ts.
// ============================================

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import type { Editor } from "@tiptap/core";
import { AllSelection, TextSelection, type Transaction } from "@tiptap/pm/state";
import { closeHistory, undoDepth } from "@tiptap/pm/history";
import type { Node as PMNode } from "@tiptap/pm/model";
import { apiClient, ApiError } from "@/lib/api-client";
import type { HumanizeVoice, ToneType } from "@/lib/api-types";
import { countWords } from "@/lib/words";
import { applyIssues } from "../useReview";
import { replaceScope } from "../doc-text";
import { fixRequestText } from "./fix-window";
import { readFixResponse } from "./fix-response";
import { filterAnswer, wordsInText } from "../../../../../../shared/basic-check/dictionary";
import { setSelectionHighlight, SELECTION_APPLY } from "./highlight";
import { snapSelection } from "./snap";
import {
  canApply,
  FIX_KEY,
  initialState,
  needsRun,
  reducer,
  remainingFixes,
  type DocRange,
  type FixData,
  type PopupState,
  type Slot,
  type SlotError,
  type TabId,
} from "./state";
import { buildTextMap, offsetOfPos, offsetsOf, rangeOf, textOfRange, type TextMap } from "./text-map";

/** The tools' own maximum, and the popup's (§2). */
export const SELECTION_MAX_CHARS = 3000;
export const BUTTON_DELAY_MS = 300;
/** Below this width the button is not shown (no selection assist on phones). */
export const MOBILE_QUERY = "(max-width: 767px)";
/** The server's share rule for a ranged Fix (backend SELECTION_CONTEXT_SHARE). */
const SELECTION_CONTEXT_SHARE = 10;

export interface Eligible {
  /** The selection as the user made it. */
  from: number;
  to: number;
  /** The end the user dragged to. */
  head: number;
}

/** The current selection when it may get the button: text only, not blank, at most 3,000 characters. */
export function eligibleSelection(editor: Editor): Eligible | null {
  const sel = editor.state.selection;
  if (sel.empty || !(sel instanceof TextSelection || sel instanceof AllSelection)) return null;
  const map = buildTextMap(editor.state.doc);
  const { start, end } = offsetsOf(map, sel.from, sel.to);
  if (end <= start) return null;
  const trimmed = map.text.slice(start, end).trim();
  if (!trimmed || trimmed.length > SELECTION_MAX_CHARS) return null;
  return { from: sel.from, to: sel.to, head: sel.head };
}

/** The selection grown to whole words (§5.1): the popup's range and its text. */
export function snappedRange(doc: PMNode, from: number, to: number, map: TextMap = buildTextMap(doc)): { range: DocRange; text: string } | null {
  const { start, end } = offsetsOf(map, from, to);
  if (end <= start) return null;
  const s = snapSelection(map.text, { start, end });
  return { range: rangeOf(map, s.start, s.end), text: map.text.slice(s.start, s.end) };
}

/** The range without the whitespace at its edges: what Rewrite, Translate and Humanize send and replace. */
export function innerRange(doc: PMNode, range: DocRange, map: TextMap = buildTextMap(doc)): { range: DocRange; text: string } {
  const { start, end } = offsetsOf(map, range.from, range.to);
  const text = map.text.slice(start, end);
  const lead = text.length - text.trimStart().length;
  const trimmed = text.trim();
  if (!trimmed) return { range, text: "" };
  return { range: rangeOf(map, start + lead, start + lead + trimmed.length), text: trimmed };
}

/** Where the popup's fixes are in the document now, or null when the range no longer holds its text. */
export function fixPositions(doc: PMNode, state: Pick<PopupState, "range" | "text">, items: FixData["items"]) {
  const map = buildTextMap(doc);
  const base = offsetOfPos(map, state.range.from, "start");
  if (map.text.slice(base, base + state.text.length) !== state.text) return null;
  return items.map((i) => {
    const r = rangeOf(map, base + i.start, base + i.end);
    return { ...i, from: r.from, to: r.to };
  });
}

/** Words a ranged Fix is charged (backend wordsForRequest): the range's, at least 1 and a tenth of the text's. */
export function fixWords(sentText: string, used: string): number {
  return Math.max(1, countWords(used).billable, Math.ceil(countWords(sentText).billable / SELECTION_CONTEXT_SHARE));
}

export interface SelectionAssistOptions {
  isPremium: boolean;
  onCharged: (words: number) => void;
  onRunFinished: () => void;
  /** After a 403 PREMIUM_REQUIRED: load the plan again. */
  refreshPlan: () => void;
  closeOnOutsideClick: boolean;
  failedMessage: string;
  /** The saved "My voice" sample (Humanize's custom voice). */
  voiceSample: string;
  /** Chips the tabs start on. */
  choice: PopupState["choice"];
  /** The user's personal dictionary: Fix never changes these words (those in the text are sent with it). */
  words?: readonly string[];
}

export interface ButtonState {
  /** Viewport position of the button's top-left corner. */
  x: number;
  y: number;
}

/** Undo with the editor's own history only while the document is exactly as the apply left it. */
interface UndoToken {
  doc: PMNode;
  depth: number;
  /** The popup's range before the apply. */
  before: DocRange;
}

function toSlotError(e: unknown, fallback: string): SlotError {
  if (e instanceof ApiError) return { code: e.code, status: e.status, message: e.message };
  return { code: "ERROR", status: 0, message: fallback };
}

function isMobile(): boolean {
  try {
    return window.matchMedia(MOBILE_QUERY).matches;
  } catch {
    return false;
  }
}

function coords(editor: Editor, pos: number): { left: number; right: number; top: number; bottom: number } | null {
  try {
    return editor.view.coordsAtPos(Math.max(0, Math.min(pos, editor.state.doc.content.size)));
  } catch {
    return null;
  }
}

/** Where the button goes: just after the end of the selection, or below the line when there is no room. */
export function buttonPlace(editor: Editor, head: number): ButtonState | null {
  const c = coords(editor, head);
  if (!c) return null;
  let right = window.innerWidth;
  try {
    right = Math.min(right, editor.view.dom.getBoundingClientRect().right || right);
  } catch {
    /* no layout */
  }
  const size = 24;
  // Centred on the line, just after the selection's end.
  if (c.right + 4 + size <= right) return { x: c.right + 4, y: (c.top + c.bottom) / 2 - size / 2 };
  return { x: Math.max(4, c.left - size / 2), y: c.bottom + 4 };
}

/** The selection's rectangle on screen (for anchoring the popup). */
export function rangeRect(editor: Editor, range: DocRange): { left: number; top: number; bottom: number } | null {
  const a = coords(editor, range.from);
  const b = coords(editor, range.to);
  if (!a || !b) return null;
  return { left: Math.min(a.left, b.left), top: Math.min(a.top, b.top), bottom: Math.max(a.bottom, b.bottom) };
}

export function useSelectionAssist(editor: Editor | null, options: SelectionAssistOptions) {
  const [state, dispatch] = useReducer(reducer, options.choice, initialState);
  const [button, setButton] = useState<(ButtonState & Eligible) | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const opts = useRef(options);
  opts.current = options;
  /** True while the popup itself changes the document. */
  const own = useRef(false);
  const reqCounter = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** The popup's and button's elements: focus or clicks there do not count as leaving. */
  const popupEl = useRef<HTMLElement | null>(null);
  const buttonEl = useRef<HTMLElement | null>(null);

  const inside = (node: EventTarget | null) => {
    const n = node as Node | null;
    return !!n && (!!popupEl.current?.contains(n) || !!buttonEl.current?.contains(n));
  };

  // ---------- the button ----------
  useEffect(() => {
    if (!editor) return;
    const clear = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
    };
    const look = () => {
      clear();
      setButton(null);
      timer.current = setTimeout(() => {
        timer.current = null;
        if (editor.isDestroyed || isMobile()) return;
        const sel = eligibleSelection(editor);
        if (!sel) return;
        const st = stateRef.current;
        if (st.open) {
          // Selecting other text moves the open popup there (rule 6); its own text selected is no change.
          const next = snappedRange(editor.state.doc, sel.from, sel.to);
          if (next && (next.range.from !== st.range.from || next.range.to !== st.range.to)) dispatch({ type: "select", range: next.range, text: next.text });
          return;
        }
        if (!editor.isFocused) return;
        const place = buttonPlace(editor, sel.head);
        if (place) setButton({ ...place, ...sel });
      }, BUTTON_DELAY_MS);
    };
    const onSelection = () => {
      if (own.current) return;
      look();
    };
    const onTx = ({ transaction: tr }: { transaction: Transaction }) => {
      if (!tr.docChanged) return;
      if (!own.current) {
        // The user typed: the button goes away.
        clear();
        setButton(null);
      }
      const st = stateRef.current;
      if (!st.open || own.current || tr.getMeta(SELECTION_APPLY)) return;
      let from = tr.mapping.map(st.range.from, 1);
      let to = tr.mapping.map(st.range.to, -1);
      if (to < from) to = from = Math.min(from, to);
      dispatch({ type: "mapped", range: { from, to }, text: textOfRange(tr.doc, from, to) });
    };
    const onBlur = ({ event }: { event: FocusEvent }) => {
      if (inside(event.relatedTarget)) return;
      clear();
      setButton(null);
    };
    editor.on("selectionUpdate", onSelection);
    editor.on("transaction", onTx);
    editor.on("blur", onBlur);
    return () => {
      clear();
      editor.off("selectionUpdate", onSelection);
      editor.off("transaction", onTx);
      editor.off("blur", onBlur);
    };
  }, [editor]);

  // ---------- the highlight follows the popup's range ----------
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    setSelectionHighlight(editor, state.open ? state.range : null);
  }, [editor, state.open, state.range]);

  // ---------- opening and closing ----------
  /** Open the popup on [from, to) grown to whole words. */
  const openFor = useCallback(
    (from: number, to: number) => {
      if (!editor) return;
      setButton(null);
      const next = snappedRange(editor.state.doc, from, to);
      if (next && next.text.trim()) dispatch({ type: "open", range: next.range, text: next.text });
    },
    [editor],
  );

  /** The button was clicked. */
  const openPopup = useCallback(() => {
    if (button) openFor(button.from, button.to);
  }, [button, openFor]);

  const close = useCallback(() => {
    if (!stateRef.current.open) return;
    dispatch({ type: "close" });
  }, []);

  // Escape closes; a click outside closes only with the setting on (rule 5).
  useEffect(() => {
    if (!state.open || !editor) return;
    const onKey = (e: KeyboardEvent) => {
      if (editor.isDestroyed) return;
      // Only Escape meant for the editor or the popup (not for another dialog on the page).
      const at = e.target as Node | null;
      const ours = !at || at === document || at === document.body || at === document.documentElement || editor.view.dom.contains(at) || inside(at);
      if (e.key === "Escape" && ours) {
        e.preventDefault();
        close();
      }
    };
    const onDown = (e: MouseEvent) => {
      if (editor.isDestroyed || !opts.current.closeOnOutsideClick || inside(e.target)) return;
      // A click on the highlighted text itself is not outside.
      if (editor.view.dom.contains(e.target as Node)) {
        const at = editor.view.posAtCoords({ left: e.clientX, top: e.clientY });
        const { from, to } = stateRef.current.range;
        if (at && at.pos >= from && at.pos <= to) return;
      }
      close();
    };
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("mousedown", onDown, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("mousedown", onDown, true);
    };
  }, [state.open, editor, close]);

  // ---------- requests ----------
  const run = useCallback(
    async (tab: TabId, key: string, fresh = false) => {
      const st = stateRef.current;
      if (!editor || !st.open || !opts.current.isPremium || st.refused || st.stale) return;
      const slot = st.results[tab][key];
      if (slot?.status === "loading" || (slot?.status === "done" && !fresh)) return;
      const gen = st.gen;
      const req = ++reqCounter.current;
      dispatch({ type: "request", tab, key, req, gen });
      const o = opts.current;
      try {
        if (tab === "fix") {
          const map = buildTextMap(editor.state.doc);
          const sel = offsetsOf(map, st.range.from, st.range.to);
          const w = fixRequestText(map.text, sel);
          const words = o.words ?? [];
          const dictionary = wordsInText(w.text, words);
          const res = await apiClient.checkGrammar({ text: w.text, language: "auto", selection: w.selection, ...(dictionary.length ? { dictionary } : {}) });
          // The server filters too; this is the guarantee (also for a kept answer, or a word added meanwhile).
          const answer = readFixResponse(w.text, filterAnswer(w.text, { ...res, corrections: res.corrections ?? [] }, opts.current.words ?? words));
          if (!answer) throw new ApiError(o.failedMessage, "VALIDATION_ERROR", 422);
          if (!res.fromDevice) o.onCharged(fixWords(w.text, w.text.slice(answer.start, answer.end)));
          o.onRunFinished();
          // The answer is for the range the server used; find it in the document as it is now.
          const now = stateRef.current;
          if (now.gen !== gen) return;
          const nowMap = buildTextMap(editor.state.doc);
          const base = offsetOfPos(nowMap, now.range.from, "start") - w.selection.start;
          const usedText = w.text.slice(answer.start, answer.end);
          if (nowMap.text.slice(base + answer.start, base + answer.end) !== usedText) throw new ApiError(o.failedMessage, "VALIDATION_ERROR", 422);
          const range = rangeOf(nowMap, base + answer.start, base + answer.end);
          dispatch({ type: "response", tab, key, req, gen, data: { items: answer.items }, range, text: usedText });
          return;
        }
        const text = innerRange(editor.state.doc, st.range).text;
        if (tab === "rewrite") {
          const res = await apiClient.adjustTone({ text, tone: key as ToneType, language: "auto", variations: 3, fresh });
          o.onCharged(countWords(text).billable);
          o.onRunFinished();
          dispatch({ type: "response", tab, key, req, gen, data: res.variations ?? [] });
        } else if (tab === "translate") {
          const res = await apiClient.translate({ text, sourceLang: "auto", targetLang: key });
          if (!res.fromDevice) o.onCharged(countWords(text).billable);
          o.onRunFinished();
          dispatch({ type: "response", tab, key, req, gen, data: { text: res.translated ?? "", detected: res.sourceLang } });
        } else {
          const custom = key === "custom";
          const res = await apiClient.humanize({ text, voice: key as HumanizeVoice, voiceSample: custom ? o.voiceSample.trim() : undefined, language: "auto" });
          o.onCharged(countWords(text).billable);
          o.onRunFinished();
          dispatch({ type: "response", tab, key, req, gen, data: res.humanized ?? "" });
        }
      } catch (e) {
        const error = toSlotError(e, o.failedMessage);
        dispatch({ type: "failed", tab, key, req, gen, error });
        if (error.code === "PREMIUM_REQUIRED") o.refreshPlan();
      }
    },
    [editor],
  );

  // Fix runs when its tab is open and has no result (on open, after a new selection, after Check again).
  const due = needsRun(state, options.isPremium);
  useEffect(() => {
    if (due) void run(due.tab, due.key);
  }, [due?.tab, due?.key, state.gen, run]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- applying and Undo ----------

  /** Runs `write` as the popup's own edit and returns the token for Undo. */
  const ownEdit = useCallback(
    (write: () => void): UndoToken | null => {
      if (!editor) return null;
      const before = stateRef.current.range;
      const docBefore = editor.state.doc;
      own.current = true;
      try {
        write();
      } finally {
        own.current = false;
      }
      // Nothing was written: no Undo step (the editor's Undo would undo the user's own last edit).
      if (editor.state.doc.eq(docBefore)) return null;
      return { doc: editor.state.doc, depth: undoDepth(editor.state), before };
    },
    [editor],
  );

  /** Marks the popup's transaction and keeps the new text selected; returns the new range through `out`. */
  const finish = (tr: Transaction, from: number, to: number, out: { range: DocRange }) => {
    closeHistory(tr);
    tr.setMeta(SELECTION_APPLY, true);
    const a = tr.mapping.map(from, -1);
    const b = Math.max(a, tr.mapping.map(to, 1));
    out.range = { from: a, to: b };
    try {
      tr.setSelection(TextSelection.create(tr.doc, a, b));
    } catch {
      /* not a text position: keep the mapped selection */
    }
  };

  const acceptFixes = useCallback(
    (ids: string[], choice?: string) => {
      const st = stateRef.current;
      const slot = st.results.fix[FIX_KEY];
      if (!editor || !canApply(st, opts.current.isPremium) || slot?.status !== "done") return false;
      const items = (slot.data as FixData).items;
      const placed = fixPositions(editor.state.doc, st, items);
      if (!placed) return false;
      // Possible issues are never part of Accept all: the user decides each one.
      const chosen = placed.filter((i) => ids.includes(i.id) && (ids.length === 1 || !i.possible)).map((i) => ({ ...i, suggestion: ids.length === 1 && choice !== undefined ? choice : i.suggestion }));
      if (!chosen.length) return false;
      const out = { range: st.range };
      let applied: typeof chosen = [];
      const token = ownEdit(() => {
        editor
          .chain()
          .command(({ tr }) => {
            applied = applyIssues(tr, chosen);
            finish(tr, st.range.from, st.range.to, out);
            return true;
          })
          .run();
      });
      if (!token) return false;
      const text = textOfRange(editor.state.doc, out.range.from, out.range.to);
      const left = remainingFixes(items, applied.map((a) => ({ id: a.id, start: a.start, end: a.end, written: a.suggestion })));
      const keep: Record<string, Slot> = { [FIX_KEY]: { status: "done", data: { items: left } } };
      dispatch({ type: "applied", tab: "fix", range: out.range, text, keep, token });
      return true;
    },
    [editor, ownEdit],
  );

  /** Replace the popup's text with a Rewrite / Translate / Humanize result (plain text, paragraphs on "\n\n"). */
  const replaceWith = useCallback(
    (tab: Exclude<TabId, "fix">, result: string) => {
      const st = stateRef.current;
      if (!editor || !canApply(st, opts.current.isPremium) || !result.trim()) return false;
      const inner = innerRange(editor.state.doc, st.range);
      if (!inner.text || textOfRange(editor.state.doc, st.range.from, st.range.to) !== st.text) return false;
      const out = { range: st.range };
      const token = ownEdit(() => replaceScope(editor, { text: inner.text, range: inner.range }, result, (tr) => finish(tr, inner.range.from, inner.range.to, out)));
      if (!token) return false;
      // New paragraphs leave the mapped range on the paragraph breaks around them: keep the written text only.
      const written = innerRange(editor.state.doc, out.range);
      if (written.text) out.range = written.range;
      const text = textOfRange(editor.state.doc, out.range.from, out.range.to);
      dispatch({ type: "applied", tab, range: out.range, text, keep: st.results[tab], token });
      return true;
    },
    [editor, ownEdit],
  );

  const undo = useCallback(() => {
    const st = stateRef.current;
    const entry = st.undo[st.undo.length - 1];
    if (!editor || !entry || st.stale) return false;
    const token = entry.token as UndoToken;
    if (editor.state.doc.eq(token.doc) && undoDepth(editor.state) === token.depth) {
      // The last step in the editor's history is the popup's: use the editor's own Undo.
      ownEdit(() => editor.commands.undo());
      dispatch({ type: "undone", range: token.before });
      return true;
    }
    // Otherwise write the remembered text back, but only over exactly what the popup wrote (§5.3).
    if (textOfRange(editor.state.doc, st.range.from, st.range.to) !== entry.after) return false;
    const inner = innerRange(editor.state.doc, st.range);
    const out = { range: st.range };
    ownEdit(() => replaceScope(editor, { text: inner.text, range: inner.range }, entry.before.trim(), (tr) => finish(tr, st.range.from, st.range.to, out)));
    // Written as plain text: if that is not exactly the old text (formatting, empty paragraphs), the popup follows what is there.
    dispatch({ type: "undone", range: out.range, text: textOfRange(editor.state.doc, out.range.from, out.range.to) });
    return true;
  }, [editor, ownEdit]);

  const checkAgain = useCallback(() => {
    if (!editor) return;
    const st = stateRef.current;
    const next = snappedRange(editor.state.doc, st.range.from, st.range.to);
    // Typing inside may have made it longer than the popup takes (§5.4): close rather than send it.
    if (!next || !next.text.trim() || next.text.trim().length > SELECTION_MAX_CHARS) {
      dispatch({ type: "close" });
      return;
    }
    if (next.range.from !== st.range.from || next.range.to !== st.range.to) dispatch({ type: "mapped", range: next.range, text: st.text });
    dispatch({ type: "recheck", text: next.text });
  }, [editor]);

  // The popup closes when the editor goes away.
  useEffect(() => () => setButton(null), [editor]);

  return {
    state,
    button,
    openPopup,
    openFor,
    close,
    run,
    acceptFixes,
    dismissFix: (id: string) => dispatch({ type: "dismiss", id }),
    replaceWith,
    undo,
    checkAgain,
    setTab: (tab: TabId) => dispatch({ type: "tab", tab }),
    choose: (tab: Exclude<TabId, "fix">, key: string) => dispatch({ type: "choose", tab, key }),
    popupEl,
    buttonEl,
  };
}

export type SelectionAssist = ReturnType<typeof useSelectionAssist>;
