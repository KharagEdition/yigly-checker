// The shapes the basic check returns: the same as the server's /v1/grammar/check-v2 answer
// (Extension/src/core/api-types.ts, Web/landing/src/lib/api-types.ts), so a client can show them like
// a server result. Offsets are UTF-16 units into the text that was checked.

export type ErrorType = "spelling" | "grammar" | "punctuation" | "honorific" | "word_choice";

export interface Correction {
  error_type: ErrorType;
  original: string;
  replacement: string;
  start_index: number;
  end_index: number;
  explanation: string;
  confidence: number;
  group_id?: string;
}

/** A place a Tibetan rule is unsure about: nothing was changed; the user picks an option or keeps the text. */
export interface PossibleIssue {
  rule_id: string;
  error_type: ErrorType;
  original: string;
  /** Replacements for the span, best first; empty = advice only. */
  options: string[];
  start_index: number;
  end_index: number;
  explanation: string;
}
