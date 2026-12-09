// The on-device model answers with the whole corrected text (as the benchmark's prompt does); the editor
// needs corrections with offsets. This turns (original, corrected) into word-level corrections.

import type { Correction } from "@/lib/api-types";

/** Words (letters, digits, apostrophes), runs of spaces, or one other character each. */
const TOKEN = /\s+|[\p{L}\p{N}\p{M}'’]+|[^\s\p{L}\p{N}\p{M}]/gu;

function tokens(text: string): string[] {
  return text.match(TOKEN) ?? [];
}

/** Over this many tokens per side the diff is not tried (the device check is for short texts). */
const MAX_TOKENS = 1500;

/**
 * The Proofreader / Prompt API sometimes drops the final `.`, `?` or `!` (benchmark nano-endfix.mjs):
 * put it back when the original had it and the answer has none.
 */
export function putBackFinalMark(original: string, fixed: string): string {
  const end = original.trimEnd().slice(-1);
  if (!".?!".includes(end) || !end) return fixed;
  const f = fixed.trimEnd();
  if (/[.?!…"'”’)\]]$/.test(f)) return fixed;
  return f + end + fixed.slice(f.length);
}

function editDistance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 3) return 99;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length]!;
}

/** spelling, punctuation or grammar, from what changed. */
export function errorTypeOf(original: string, replacement: string): Correction["error_type"] {
  const letters = (s: string) => s.replace(/[^\p{L}\p{N}]/gu, "");
  if (letters(original) === letters(replacement)) return "punctuation";
  const o = original.trim();
  const r = replacement.trim();
  const oneWord = (s: string) => /^[\p{L}'’]+$/u.test(s);
  if (oneWord(o) && oneWord(r) && o.toLowerCase() !== r.toLowerCase() && editDistance(o.toLowerCase(), r.toLowerCase()) <= 2) return "spelling";
  return "grammar";
}

export interface DiffResult {
  corrections: Correction[];
  /** Share of the original's tokens that changed (0..1): a high share means the model rewrote the text. */
  changedShare: number;
}

/**
 * Word-level corrections that turn `original` into `fixed` (longest common subsequence of tokens).
 * A pure insertion is attached to the word before it ("word" → "word,") so the card shows a word.
 * Null when the texts are too long to compare.
 */
export function correctionsFromFixedText(original: string, fixedAnswer: string): DiffResult | null {
  // The text's own leading and trailing spaces are kept: the model often drops them, which is no fix.
  const fixed = (original.match(/^\s*/)![0] ?? "") + fixedAnswer.trim() + (original.match(/\s*$/)![0] ?? "");
  const a = tokens(original);
  const b = tokens(fixed);
  if (a.length > MAX_TOKENS || b.length > MAX_TOKENS) return null;
  // LCS table, from the end.
  const w = b.length + 1;
  const lcs = new Uint16Array((a.length + 1) * w);
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i * w + j] = a[i] === b[j] ? lcs[(i + 1) * w + j + 1]! + 1 : Math.max(lcs[(i + 1) * w + j]!, lcs[i * w + j + 1]!);
    }
  }
  // Offsets of each original token.
  const starts: number[] = [];
  let at = 0;
  for (const t of a) {
    starts.push(at);
    at += t.length;
  }
  starts.push(at);

  const hunks: Array<{ i0: number; i1: number; ins: string }> = [];
  let i = 0;
  let j = 0;
  let open: { i0: number; i1: number; ins: string } | null = null;
  const close = () => {
    if (open) hunks.push(open);
    open = null;
  };
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      close();
      i++;
      j++;
    } else if (j < b.length && (i === a.length || lcs[i * w + j + 1]! >= lcs[(i + 1) * w + j]!)) {
      open ??= { i0: i, i1: i, ins: "" };
      open.ins += b[j];
      j++;
    } else {
      open ??= { i0: i, i1: i, ins: "" };
      open.i1 = i + 1;
      i++;
    }
  }
  close();

  let changed = 0;
  const corrections: Correction[] = [];
  for (const h of hunks) {
    let { i0, i1, ins } = h;
    changed += Math.max(i1 - i0, 1);
    if (i0 === i1) {
      // Insertion: show it on the word before (or after, at the very start).
      if (i0 > 0 && !/^\s+$/.test(a[i0 - 1]!)) {
        ins = a[i0 - 1] + ins;
        i0--;
      } else if (i1 < a.length && !/^\s+$/.test(a[i1]!)) {
        ins += a[i1];
        i1++;
      }
    }
    const start = starts[i0]!;
    const end = starts[i1]!;
    const originalText = original.slice(start, end);
    if (originalText === ins) continue;
    // Spaces only (the model often drops leading or doubled spaces): not a writing mistake.
    if (!originalText.trim() && !ins.trim()) continue;
    corrections.push({ error_type: errorTypeOf(originalText, ins), original: originalText, replacement: ins, start_index: start, end_index: end, explanation: "", confidence: 0.7 });
  }
  const words = a.filter((t) => !/^\s+$/.test(t)).length || 1;
  return { corrections, changedShare: Math.min(1, changed / words) };
}
