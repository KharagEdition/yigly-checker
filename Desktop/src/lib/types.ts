// Shapes sent by the Rust core (src-tauri/src/assistant.rs, session.rs, settings.rs).

export type IssueType = "spelling" | "grammar" | "punctuation" | "honorific" | "word_choice";

export interface WordChange {
  before: string;
  after: string;
  start: number;
  end: number;
}

export interface Card {
  id: number;
  type: IssueType;
  original: string;
  replacement: string;
  explanation: string;
  word: WordChange;
  /** A possible issue (a Tibetan rule is unsure): the replacements to pick from; [] = advice only. null: a fix. */
  options: string[] | null;
  /** Found by the instant rules (or the server's rules when the AI was down), not by the AI. */
  basic?: boolean;
  /** The word "Add to dictionary" adds (the span, when it is one valid word); null: no such action. */
  dictionaryWord?: string | null;
  /** The user often dismisses this word: ask whether to add it. */
  offerAdd?: boolean;
}

/** The personal dictionary as Settings shows it (src-tauri/src/dictionary_store.rs). */
export interface DictionaryView {
  words: string[];
  max: number;
  /** Changes waiting to reach the account (offline or signed out). */
  pending: number;
}

export type OfferAnswer = "add" | "not_now" | "never";

export type CheckStatus = "idle" | "checking" | "ready" | "error";

export interface SessionState {
  text: string;
  status: CheckStatus;
  honorific: string | null;
  error: string | null;
  errorCode: string | null;
  planLimit: boolean;
  checkedText: string | null;
  /** The part of the text the last check sent; feedback carries only this. */
  checkedPart: string | null;
  undoText: string | null;
  redoText: string | null;
  requestId: string | null;
  model: string | null;
  provider: string | null;
  /** The AI could not answer: the fixes shown come from the rules. */
  fallback: boolean;
  /** When AI is back (ISO), if the rules answered because Premium's fair-use limit is reached. */
  aiBackAt?: string | null;
}

export type PillKind = "idle" | "checking" | "found" | "all_good" | "error" | "signed_out";

export interface AppInfo {
  id: string;
  title: string;
}

export interface View {
  session: SessionState;
  cards: Card[];
  pill: PillKind;
  count: number;
  app: AppInfo | null;
  signedIn: boolean;
  cardOpen: boolean;
  /** The pill is docked at this screen edge (the user dragged it there); null: it follows the field. */
  docked: "left" | "right" | null;
  /** The card was opened by hovering this underlined fix: show only it. */
  focusIssue: number | null;
  /** Yigly checks while typing (else only when the pill is clicked). */
  autoCheck: boolean;
  /** The field being read, as an opaque id; null when focus is not in a field (rules_upload.rs). */
  fieldId?: string | null;
}

/** Versions of the whole text from Rewrite, Humanize or Translate. */
export interface Versions {
  versions: string[];
  requestId: string;
  /** The text they were made from ("Use this" is refused once the field holds something else). */
  source: string;
}

export interface UserInfo {
  uid: string;
  email: string;
  name: string;
}

export interface Settings {
  enabled: boolean;
  autoCheck: boolean;
  disabledApps: string[];
  seenApps: AppInfo[];
  user: UserInfo | null;
  anonId: string;
  pillDock: { right: boolean; y: number } | null;
  /** Selection assist: the popup also closes on a click outside it (off: only ✕ and Escape). */
  closeSelectionPopupOnOutsideClick?: boolean;
  /** The app's language: "auto" follows Windows (lib/i18n). */
  uiLanguage?: "auto" | "en" | "bo";
}

/** The account's "Help improve Yigly" choice (research consent). `locked`: under 18, always off. */
export interface ResearchConsent {
  research: boolean;
  locked: boolean;
}

export interface SuggestionReport {
  original: string;
  replacement: string;
  type: string;
  status: "pending" | "accepted" | "dismissed";
}

// ── Selection assist (src-tauri/src/popup.rs) ─────────────────────────────

export type SelectionTab = "fix" | "rewrite" | "translate" | "humanize";

/** One tab's result. */
export type TabState<T> =
  | { state: "empty" }
  | { state: "loading"; option: string | null }
  | { state: "ready"; value: T }
  | { state: "applied" }
  | { state: "error"; message: string; retry: boolean };

export interface FixView {
  cards: Card[];
  /** Fixes "Accept all" takes (possible issues wait for a pick). */
  sure: number;
}

export interface VersionsView {
  option: string;
  versions: string[];
}

export interface UndoView {
  /** The tab whose change Undo takes back: it shows "Applied" and the button. */
  tab: SelectionTab;
  enabled: boolean;
  hint: string | null;
}

export interface PopupView {
  open: boolean;
  /** Goes up when the popup opens on, or moves to, other text. */
  generation: number;
  tab: SelectionTab;
  /** The upgrade view: Free / Starter, or the server said PREMIUM_REQUIRED. */
  upgrade: boolean;
  premium: boolean | null;
  /** The selected text changed: nothing can be applied until "Check again". */
  stale: boolean;
  busy: boolean;
  note: string | null;
  fix: TabState<FixView>;
  rewrite: TabState<VersionsView>;
  translate: TabState<VersionsView>;
  humanize: TabState<VersionsView>;
  undo: UndoView | null;
  selected: string;
  closeOnOutsideClick: boolean;
}
