// What the service worker and the rest of the extension say to each other (plan §5.2, §5.3).
// Content scripts and extension pages send these named actions; the worker never accepts a URL.

export type WorkerErrorKind =
  | "signed_out" // no tokens, or refresh refused: show "Sign in"
  | "plan_limit" // 413 TEXT_TOO_LONG_FOR_PLAN or 429 WORD_LIMIT_REACHED: show the server's message
  | "rate_limited" // other 429: show the error state, no retry loop
  | "network" // fetch failed or timed out
  | "server" // 5xx or a body we could not read
  | "bad_request"; // 400 or a message the worker refused

export interface WorkerError {
  kind: WorkerErrorKind;
  /** The server's message when it sent one (shown to the user as text, never as HTML). */
  message?: string;
  /** Server error code, e.g. TEXT_TOO_LONG_FOR_PLAN. */
  code?: string;
  /** For TEXT_TOO_LONG_FOR_PLAN: the plan's characters per check. */
  maxChars?: number;
}

export type WorkerResult<T> = { ok: true; data: T } | { ok: false; error: WorkerError };

export interface AccountUser {
  uid: string;
  email: string;
  name: string;
}

export interface QuotaWords {
  period?: string;
  used: number;
  limit: number | null;
  remaining?: number | null;
  maxChars?: number | null;
  resetAt?: string;
  isExceeded?: boolean;
}

export interface AccountState {
  signedIn: boolean;
  user?: AccountUser;
  plan?: string;
  words?: QuotaWords;
}

/** Longest text the worker accepts for a check (the server's own limit is 5,000). */
export const MAX_CHECK_CHARS = 5000;

export type WorkerRequest =
  | { action: "check"; text: string }
  | { action: "getAccount" }
  | { action: "signIn" }
  | { action: "signOut" }
  | { action: "font" };

/** Validates a message from our own content scripts and pages. Anything else is refused. */
export function parseWorkerRequest(raw: unknown): WorkerRequest | null {
  if (!raw || typeof raw !== "object") return null;
  const m = raw as Record<string, unknown>;
  switch (m.action) {
    case "check":
      if (typeof m.text !== "string") return null;
      if (m.text.trim().length === 0 || m.text.length > MAX_CHECK_CHARS) return null;
      return { action: "check", text: m.text };
    case "getAccount":
    case "signIn":
    case "signOut":
    case "font":
      return { action: m.action };
    default:
      return null;
  }
}
