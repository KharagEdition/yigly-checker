// Copied from Desktop/src/lib/labels.ts. Keep in step with it by hand (plan §5.5).
// Words shown in the pill and on the cards (same as the web editor and Android).

import type { Card, IssueType, PillKind } from "./types";

export const TYPE_LABEL: Record<IssueType, string> = {
  spelling: "Spelling",
  grammar: "Grammar",
  punctuation: "Punctuation",
  honorific: "Honorific",
  word_choice: "Word choice",
};

/** Tibetan script: cards use the Tibetan font and line height. */
export function isTibetan(text: string): boolean {
  return /[ༀ-࿿]/.test(text);
}

/** What the pill says. */
export function pillLabel(kind: PillKind, count: number): string {
  switch (kind) {
    case "checking":
      return "Checking";
    case "found":
      return count === 1 ? "1 fix" : `${count} fixes`;
    case "all_good":
      return "All good";
    case "error":
      return "Retry";
    case "signed_out":
      return "Sign in";
    default:
      return "Check";
  }
}

/** How a card shows the change: replace, add or remove. */
export function changeKind(card: Card): "replace" | "add" | "remove" {
  if (!card.word.before.trim() && card.word.after.trim()) return "add";
  if (card.word.before.trim() && !card.word.after.trim()) return "remove";
  return "replace";
}
