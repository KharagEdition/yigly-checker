// Copied from Desktop/src/lib/types.ts. Keep in step with it by hand (plan §5.5).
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
  /** A possible issue: the replacements to pick from (may be empty: advice only). */
  options?: string[];
  /** Found by the basic check on this device, not by the full check. */
  basic?: boolean;
  /** Extension only: the word "Add to dictionary" would add (the span is one valid entry). */
  dictWord?: string;
  /** Extension only: the user often dismisses this word; the card asks whether to add it. */
  offer?: boolean;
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
  undoText: string | null;
  redoText: string | null;
  requestId: string | null;
  model: string | null;
  provider: string | null;
  /** The last check got the server's rules answer (the AI was down): the card says so, basic fixes only. */
  fallback: boolean;
  /**
   * When AI is back (ISO) if that rules answer came because Premium's fair-use limit is reached
   * (owner's request 2026-11-26: say so with the time, not "AI unavailable"). Null otherwise.
   */
  aiBackAt: string | null;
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
}

/** Versions of the whole text from Rewrite, Humanize or Translate. */
export interface Versions {
  versions: string[];
  requestId: string;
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
