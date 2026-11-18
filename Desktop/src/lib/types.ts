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
}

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
}

export interface SuggestionReport {
  original: string;
  replacement: string;
  type: string;
  status: "pending" | "accepted" | "dismissed";
}
