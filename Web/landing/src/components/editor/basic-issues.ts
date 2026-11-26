// Turns an instant (basic) check's answer into the suggestions the editor keeps per paragraph.
// Pure, so it is tested without a browser (basic-issues.test.ts).

import type { BasicAnswer } from "@/lib/basic-check";
import type { IssueType } from "@/lib/writing-scores";

/** One suggestion, relative to its paragraph (same shape useReview keeps for AI results). */
export interface StoredIssue {
  type: IssueType;
  s: number;
  e: number;
  o: string;
  r: string;
  x: string;
  /** Possible issue (a rule is unsure): its options; empty = advice only. */
  alt?: string[];
}

const TYPES: ReadonlySet<string> = new Set(["spelling", "grammar", "honorific", "punctuation", "word_choice"]);

function asType(t: string | undefined): IssueType {
  return t && TYPES.has(t) ? (t as IssueType) : "grammar";
}

/**
 * The suggestions of a basic check of `text`. Anything whose offsets do not match the text is dropped
 * (better silent than wrong); a possible issue keeps its options.
 */
export function basicToStored(text: string, answer: BasicAnswer): StoredIssue[] {
  const out: StoredIssue[] = [];
  const fits = (s: number | undefined, e: number | undefined, original: string | undefined): boolean =>
    typeof s === "number" && typeof e === "number" && typeof original === "string" && s >= 0 && e <= text.length && s <= e && text.slice(s, e) === original;
  for (const c of answer.corrections) {
    if (!fits(c.start_index, c.end_index, c.original) || c.replacement === c.original) continue;
    out.push({ type: asType(c.error_type), s: c.start_index!, e: c.end_index!, o: c.original!, r: c.replacement ?? "", x: c.explanation ?? "" });
  }
  for (const p of answer.possibleIssues ?? []) {
    if (!fits(p.start_index, p.end_index, p.original)) continue;
    const options = p.options ?? [];
    out.push({ type: asType(p.error_type), s: p.start_index!, e: p.end_index!, o: p.original!, r: options[0] ?? p.original!, x: p.explanation ?? "", alt: options });
  }
  return out.sort((a, b) => a.s - b.s);
}
