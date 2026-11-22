// ============================================
// Selection assist: reading a ranged Fix answer (docs/engineering/SELECTION-ASSIST.md §3.3).
//
// The server returns only the fixes inside the range it used and that range (`selection`). Here they
// become FixItems: offsets into the used range's text. Each fix is checked against the text that was
// sent, as the normal review does (useReview applyResult): one whose words are not where it says is
// dropped. So is a fix that would span two paragraphs.
// ============================================

import type { GrammarCheckResponse } from "@/lib/api-types";
import { isValidRange } from "./snap";
import type { FixItem } from "./state";

export interface FixAnswer {
  /** The range used, in the sent text. */
  start: number;
  end: number;
  items: FixItem[];
}

let nextId = 0;

/** The fixes of a ranged answer for the text that was sent, or null when the answer does not fit it. */
export function readFixResponse(sent: string, res: Pick<GrammarCheckResponse, "selection" | "corrections" | "possibleIssues">): FixAnswer | null {
  const used = res.selection;
  if (!used || !isValidRange(sent, used) || sent.slice(used.start, used.end) !== used.original) return null;
  const found: FixItem[] = [];
  const take = (s: number, e: number, original: string, item: Omit<FixItem, "id" | "start" | "end" | "original">) => {
    if (!Number.isInteger(s) || !Number.isInteger(e) || s < used.start || e > used.end || e < s) return;
    if (sent.slice(s, e) !== original) return;
    if (original.includes("\n\n")) return;
    found.push({ id: `s${++nextId}`, start: s - used.start, end: e - used.start, original, ...item });
  };
  for (const c of res.corrections ?? []) {
    if (c.original === c.replacement) continue;
    take(c.start_index, c.end_index, c.original, { suggestion: c.replacement, type: c.error_type ?? "grammar", explanation: c.explanation ?? "" });
  }
  for (const p of res.possibleIssues ?? []) {
    take(p.start_index, p.end_index, p.original, { suggestion: p.options[0] ?? p.original, type: p.error_type ?? "grammar", explanation: p.explanation ?? "", possible: true, options: p.options });
  }
  // In text order; one that overlaps an earlier one is dropped, so all can be applied together.
  found.sort((a, b) => a.start - b.start);
  const items: FixItem[] = [];
  let cursor = 0;
  for (const f of found) {
    if (f.start < cursor) continue;
    items.push(f);
    cursor = f.end;
  }
  return { start: used.start, end: used.end, items };
}
