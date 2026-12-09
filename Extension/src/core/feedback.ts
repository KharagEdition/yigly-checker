// Copied from Desktop/src/lib/feedback.ts. Keep in step with it by hand (plan §5.5).
// Thumbs and the "What went wrong?" / "Report a problem with this check" form.
// Same rules as Android FeedbackSession.kt and Web lib/feedback.ts
// (docs/design/FEEDBACK-AND-TRACKING.md, Part 1):
//  - 👍 sends at once; 👎 opens the form; closing it without Send still sends the bare 👎.
//  - Once a check has a rating, the pair stays filled and does nothing more.
//  - The check report needs a comment and pre-fills "What should it be?" with the text.

import type { Card, SessionState, SuggestionReport } from "./types";

export type FeedbackIssue = "wrong_correction" | "missed_error" | "changed_meaning" | "bad_tibetan" | "too_slow" | "other";
export type Entry = "thumbs_down" | "suggestion" | "check";

export const MAX_COMMENT = 2000;
const MAX_INPUT = 10_000;
const MAX_OUTPUT = 20_000;

export const GRAMMAR_ISSUES: FeedbackIssue[] = ["wrong_correction", "missed_error", "changed_meaning", "bad_tibetan", "too_slow", "other"];

export const ISSUE_LABEL: Record<FeedbackIssue, string> = {
  wrong_correction: "Wrong correction",
  missed_error: "Missed a mistake",
  changed_meaning: "Changed my meaning",
  bad_tibetan: "Tibetan spelling / grammar is wrong",
  too_slow: "Too slow",
  other: "Other",
};

export interface Draft {
  entry: Entry;
  /** The card a "Wrong suggestion?" is about. */
  card?: Card;
  issues: FeedbackIssue[];
  comment: string;
  expected: string;
  sending: boolean;
  failed: boolean;
}

export function openDraft(entry: Entry, session: SessionState, card?: Card): Draft {
  return {
    entry,
    card,
    issues: entry === "suggestion" ? ["wrong_correction"] : [],
    comment: "",
    expected: entry === "check" ? session.text.slice(0, MAX_OUTPUT) : "",
    sending: false,
    failed: false,
  };
}

/** The chips offered; the check report puts "Missed a mistake" first. */
export function issueChoices(entry: Entry): FeedbackIssue[] {
  if (entry === "check") return ["missed_error", ...GRAMMAR_ISSUES.filter((i) => i !== "missed_error")];
  return GRAMMAR_ISSUES;
}

export function commentRequired(d: Draft): boolean {
  return d.entry === "check";
}

export function canSend(d: Draft): boolean {
  return !d.sending && (!commentRequired(d) || d.comment.trim().length > 0);
}

export function toggleIssue(d: Draft, issue: FeedbackIssue): Draft {
  const issues = d.issues.includes(issue) ? d.issues.filter((i) => i !== issue) : [...d.issues, issue];
  return { ...d, issues, failed: false };
}

/** The full check's pending fixes as text, the "output" of the check (as on the web): basic fixes are left out. */
export function outputText(cards: Card[]): string {
  return cards.filter((c) => !c.basic).map((c) => `${c.type}: "${c.original}" → "${c.replacement}"`).join("\n") || "(no suggestions)";
}

/** The body of POST /v1/feedback (the Rust side adds platform, anonId and appVersion). */
export function payload(
  session: SessionState,
  cards: Card[],
  rating: "up" | "down" | null,
  draft?: Draft,
  suggestions?: SuggestionReport[],
): Record<string, unknown> {
  const body: Record<string, unknown> = {
    feature: "grammar",
    requestId: session.requestId ?? undefined,
    model: session.model ?? undefined,
    provider: session.provider ?? undefined,
    inputText: session.text.slice(0, MAX_INPUT),
    outputText: outputText(cards).slice(0, MAX_OUTPUT),
    rating: rating ?? undefined,
  };
  if (draft) {
    if (draft.issues.length) body.issues = draft.issues;
    if (draft.comment.trim()) body.comment = draft.comment.trim().slice(0, MAX_COMMENT);
    if (draft.expected.trim()) body.expectedText = draft.expected.trim().slice(0, MAX_OUTPUT);
    if (draft.card) {
      body.suggestion = {
        original: draft.card.original.slice(0, 500),
        replacement: draft.card.replacement.slice(0, 500),
        type: draft.card.type,
      };
    }
  }
  if (suggestions?.length) {
    body.suggestions = suggestions.slice(0, 200).map((s) => ({
      original: s.original.slice(0, 500),
      replacement: s.replacement.slice(0, 500),
      type: s.type.slice(0, 40),
      status: s.status,
    }));
  }
  for (const k of Object.keys(body)) if (body[k] === undefined || body[k] === "") delete body[k];
  return body;
}

/**
 * A 👍 or a cancelled 👎 on its own: the rating and the check it is about, but **no text**. The
 * server finds the request by its id. Differs from Desktop, which also sends the text: in a
 * browser a rating is one click with no notice on screen, so it must not carry the user's
 * writing (extension security review M1). Text goes only with the form, which says so.
 */
export function bareRating(session: SessionState, rating: "up" | "down"): Record<string, unknown> {
  const body: Record<string, unknown> = { feature: "grammar", rating, requestId: session.requestId ?? undefined, model: session.model ?? undefined, provider: session.provider ?? undefined };
  for (const k of Object.keys(body)) if (body[k] === undefined) delete body[k];
  return body;
}

/** The rating a sent draft carries: the check report has none; the 👎 form and a wrong suggestion send `down`. */
export function draftRating(d: Draft): "down" | null {
  return d.entry === "check" ? null : "down";
}
