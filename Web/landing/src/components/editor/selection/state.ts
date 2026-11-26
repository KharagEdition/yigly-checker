// ============================================
// Selection assist: the popup's state, as a pure reducer (docs/engineering/SELECTION-ASSIST.md §1.2,
// §5.3). The component does the requests and the editor changes and reports them here.
//
//  - A tab runs when it is first opened (Fix) or when a chip is clicked; results are kept per tab and
//    per chip while the popup stays on the same text, so switching tabs never asks again.
//  - Applying moves the popup to the text just written, clears the other tabs and pushes an Undo step;
//    Undo restores the text and every tab's results from before that apply.
//  - An edit inside the range marks everything out of date (nothing can be applied, Undo is cleared)
//    until "Check again".
//  - Every reset (new selection, apply, Undo, out of date, Check again) starts a new generation;
//    an answer from an older generation is dropped.
//
// Results never hold document positions: Fix keeps its fixes as offsets into the range's text, so a
// result stays right however the text around the range moves.
// ============================================

export type TabId = "fix" | "rewrite" | "translate" | "humanize";
export const TABS: TabId[] = ["fix", "rewrite", "translate", "humanize"];

export interface DocRange {
  from: number;
  to: number;
}

/** One fix, as offsets into the range's text. */
export interface FixItem {
  id: string;
  start: number;
  end: number;
  original: string;
  suggestion: string;
  type: "spelling" | "grammar" | "punctuation" | "honorific" | "word_choice";
  explanation: string;
  /** A rule is unsure (Tibetan possible issue): never part of Accept all. */
  possible?: boolean;
  options?: string[];
}

export interface FixData {
  items: FixItem[];
}
export interface TranslateData {
  text: string;
  detected?: string;
}
/** Rewrite: the versions. Humanize: one text. */
export type TabData = FixData | string[] | TranslateData | string;

export interface SlotError {
  code: string;
  status: number;
  message: string;
}

export type Slot =
  | { status: "loading"; req: number }
  | { status: "done"; data: TabData }
  | { status: "error"; error: SlotError };

/** Per tab, per chip (tone, language, voice; Fix has one key, "fix"). */
export type Results = Record<TabId, Record<string, Slot>>;

export const FIX_KEY = "fix";

export interface UndoEntry {
  tab: TabId;
  /** The range's text before and after the apply. */
  before: string;
  after: string;
  /** Results to put back with the text. */
  results: Results;
  applied: TabId | null;
  /** Host undo is used only while the document is still exactly this (opaque to the reducer). */
  token: unknown;
}

export interface PopupState {
  open: boolean;
  range: DocRange;
  /** The range's text the results are for. */
  text: string;
  tab: TabId;
  choice: { rewrite: string; translate: string; humanize: string };
  results: Results;
  /** The text in the range changed: nothing can be applied until "Check again". */
  stale: boolean;
  /** The tab that applied last (shows "Applied" and Undo). */
  applied: TabId | null;
  undo: UndoEntry[];
  gen: number;
  /** The server said Premium is needed (403 PREMIUM_REQUIRED). */
  refused: boolean;
}

export const emptyResults = (): Results => ({ fix: {}, rewrite: {}, translate: {}, humanize: {} });

export function initialState(choice: PopupState["choice"] = { rewrite: "simple", translate: "english", humanize: "natural" }): PopupState {
  return { open: false, range: { from: 0, to: 0 }, text: "", tab: "fix", choice, results: emptyResults(), stale: false, applied: null, undo: [], gen: 0, refused: false };
}

export type Action =
  | { type: "open"; range: DocRange; text: string }
  | { type: "close" }
  /** The user selected other text while the popup was open. */
  | { type: "select"; range: DocRange; text: string }
  | { type: "tab"; tab: TabId }
  | { type: "choose"; tab: Exclude<TabId, "fix">; key: string }
  | { type: "request"; tab: TabId; key: string; req: number; gen: number }
  | { type: "response"; tab: TabId; key: string; req: number; gen: number; data: TabData; range?: DocRange; text?: string }
  | { type: "failed"; tab: TabId; key: string; req: number; gen: number; error: SlotError }
  /** A fix was dismissed. */
  | { type: "dismiss"; id: string }
  /** The document changed (not by the popup): the range's new place and text. */
  | { type: "mapped"; range: DocRange; text: string }
  /** The popup wrote to the document. `keep` is the applying tab's results for the new text. */
  | { type: "applied"; tab: TabId; range: DocRange; text: string; keep: Record<string, Slot>; token: unknown }
  /** The last apply was undone; the range now holds the text from before it. */
  /** `text` is the range's text after the Undo when it is not exactly the text from before the apply. */
  | { type: "undone"; range: DocRange; text?: string }
  | { type: "recheck"; text: string };

export function reducer(state: PopupState, action: Action): PopupState {
  switch (action.type) {
    case "open":
      return { ...initialState(state.choice), open: true, range: action.range, text: action.text, gen: state.gen + 1 };
    case "close":
      return { ...initialState(state.choice), gen: state.gen + 1 };
    case "select":
      if (!state.open) return state;
      // Moves to the new text and clears every tab; the open tab stays open.
      return { ...state, range: action.range, text: action.text, results: emptyResults(), stale: false, applied: null, undo: [], gen: state.gen + 1, refused: state.refused };
    case "tab":
      return { ...state, tab: action.tab };
    case "choose":
      return { ...state, choice: { ...state.choice, [action.tab]: action.key } };
    case "request":
      if (action.gen !== state.gen || state.stale) return state;
      return setSlot(state, action.tab, action.key, { status: "loading", req: action.req });
    case "response": {
      if (!isCurrent(state, action)) return state;
      const next = setSlot(state, action.tab, action.key, { status: "done", data: action.data });
      // Fix answers for the range the server used (the selection grown to whole words).
      return action.range && action.text !== undefined ? { ...next, range: action.range, text: action.text } : next;
    }
    case "failed": {
      if (!isCurrent(state, action)) return state;
      const next = setSlot(state, action.tab, action.key, { status: "error", error: action.error });
      return action.error.code === "PREMIUM_REQUIRED" ? { ...next, refused: true } : next;
    }
    case "dismiss": {
      const slot = state.results.fix[FIX_KEY];
      if (slot?.status !== "done") return state;
      const data = slot.data as FixData;
      return setSlot(state, "fix", FIX_KEY, { status: "done", data: { items: data.items.filter((i) => i.id !== action.id) } });
    }
    case "mapped":
      if (!state.open) return state;
      if (state.stale || action.text === state.text) return { ...state, range: action.range };
      // Edited inside the range: results are out of date and Undo can no longer put text back safely.
      return { ...state, range: action.range, stale: true, undo: [], applied: null, gen: state.gen + 1 };
    case "applied": {
      if (!state.open || state.stale) return state;
      // A request still running is dropped by the new generation: never keep (or restore) it as "loading".
      const entry: UndoEntry = { tab: action.tab, before: state.text, after: action.text, results: settledResults(state.results), applied: state.applied, token: action.token };
      const results = emptyResults();
      results[action.tab] = settled(action.keep);
      return { ...state, range: action.range, text: action.text, results, applied: action.tab, undo: [...state.undo, entry], gen: state.gen + 1 };
    }
    case "undone": {
      const entry = state.undo[state.undo.length - 1];
      if (!entry) return state;
      if (action.text !== undefined && action.text !== entry.before) {
        // The text put back is not exactly the old text: its results do not fit it any more.
        return { ...state, range: action.range, text: action.text, results: emptyResults(), applied: null, tab: entry.tab, undo: state.undo.slice(0, -1), stale: false, gen: state.gen + 1 };
      }
      return { ...state, range: action.range, text: entry.before, results: entry.results, applied: entry.applied, tab: entry.tab, undo: state.undo.slice(0, -1), stale: false, gen: state.gen + 1 };
    }
    case "recheck":
      return { ...state, text: action.text, results: emptyResults(), stale: false, applied: null, undo: [], gen: state.gen + 1 };
  }
}

/** The slots that are not waiting for an answer. */
function settled(slots: Record<string, Slot>): Record<string, Slot> {
  return Object.fromEntries(Object.entries(slots).filter(([, v]) => v.status !== "loading"));
}

function settledResults(results: Results): Results {
  return { fix: settled(results.fix), rewrite: settled(results.rewrite), translate: settled(results.translate), humanize: settled(results.humanize) };
}

function isCurrent(state: PopupState, a: { tab: TabId; key: string; req: number; gen: number }): boolean {
  const slot = state.results[a.tab][a.key];
  return state.open && !state.stale && a.gen === state.gen && slot?.status === "loading" && slot.req === a.req;
}

function setSlot(state: PopupState, tab: TabId, key: string, slot: Slot): PopupState {
  return { ...state, results: { ...state.results, [tab]: { ...state.results[tab], [key]: slot } } };
}

/** The tab that should run now, if any: Fix runs when it is open and has no result yet. */
export function needsRun(state: PopupState, premium: boolean): { tab: TabId; key: string } | null {
  if (!state.open || !premium || state.refused || state.stale) return null;
  if (state.tab === "fix" && !state.results.fix[FIX_KEY]) return { tab: "fix", key: FIX_KEY };
  return null;
}

/** Whether a result can be put in the text now. */
export function canApply(state: PopupState, premium: boolean): boolean {
  return state.open && premium && !state.refused && !state.stale;
}

/**
 * The fixes left after some were applied, moved to their place in the new text. `applied` are the
 * applied fixes with the text each one wrote.
 */
export function remainingFixes(items: FixItem[], applied: { id: string; start: number; end: number; written: string }[]): FixItem[] {
  const done = new Set(applied.map((a) => a.id));
  const sorted = [...applied].sort((a, b) => a.start - b.start);
  return items
    .filter((i) => !done.has(i.id))
    // A fix that overlapped an applied one no longer fits the text.
    .filter((i) => !sorted.some((a) => i.start < a.end && a.start < i.end))
    .map((i) => {
      let shift = 0;
      for (const a of sorted) if (a.end <= i.start && !(a.start === a.end && a.start === i.start && i.start === i.end)) shift += a.written.length - (a.end - a.start);
      return { ...i, start: i.start + shift, end: i.end + shift };
    });
}

/** `text` with the fixes applied (they must not overlap). */
export function applyFixesToText(text: string, fixes: { start: number; end: number; written: string }[]): string {
  let out = "";
  let cursor = 0;
  for (const f of [...fixes].sort((a, b) => a.start - b.start)) {
    out += text.slice(cursor, f.start) + f.written;
    cursor = f.end;
  }
  return out + text.slice(cursor);
}
