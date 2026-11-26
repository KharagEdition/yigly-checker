// Scoring rules for measuring a linter's fixes against a benchmark case (input → expected).
// Used by tests/unit/bg/harper-fresh-cases.test.ts; the rules are written up in
// docs/ai-models/HARPER-SPELLING-FRESH-CASES.md §2.

/** Words (letters, digits, inner apostrophes) and single punctuation marks. Whitespace is ignored. */
export function tokens(text: string): string[] {
  return text.match(/[\p{L}\p{N}]+(?:['’][\p{L}]+)*|[^\s\p{L}\p{N}]/gu) ?? [];
}

/** Levenshtein distance between two token lists (insert, delete, replace each cost 1). */
export function tokenDistance(a: string[], b: string[]): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length]!;
}

/**
 * A fix is right when applying it alone to the input brings the text closer to the expected text:
 * the token distance to `expected` goes down. A fix that leaves the distance the same (a correct word
 * changed into another correct-looking word, or a wrong word into another wrong one) or raises it is
 * wrong.
 */
export function isRightFix(input: string, fixed: string, expected: string): boolean {
  const want = tokens(expected);
  return tokenDistance(tokens(fixed), want) < tokenDistance(tokens(input), want);
}

/**
 * Errors that errorSpots cannot place: `wrong` empty, not found in the input (for example written
 * against the text after an earlier fix), or found more than once (errorSpots takes the first, which
 * may be the wrong one). One message per problem; empty when every error is placed.
 */
export function errorLocationProblems(input: string, errors: { wrong: string }[]): string[] {
  const out: string[] = [];
  errors.forEach(({ wrong }, i) => {
    if (!wrong) {
      out.push(`error ${i + 1}: empty wrong text`);
      return;
    }
    const first = input.indexOf(wrong);
    if (first < 0) out.push(`error ${i + 1}: "${wrong}" is not in the input`);
    else if (input.indexOf(wrong, first + 1) >= 0) out.push(`error ${i + 1}: "${wrong}" occurs more than once in the input`);
  });
  return out;
}

/**
 * Where each error really is in the original input: the part of `wrong` that differs from `right`
 * (common start and end dropped), widened to whole words. "Dawa win" → "Dawa won" is the word "win",
 * not the name before it, so a flag on "Dawa" counts as a flag on correct text.
 */
export function errorSpots(input: string, errors: { wrong: string; right: string }[]): [number, number][] {
  const out: [number, number][] = [];
  const isWord = (ch: string | undefined) => ch !== undefined && /[\p{L}\p{N}'’]/u.test(ch);
  for (const { wrong, right } of errors) {
    const at = wrong ? input.indexOf(wrong) : -1;
    if (at < 0) continue;
    let p = 0;
    while (p < wrong.length && p < right.length && wrong[p] === right[p]) p++;
    let s = 0;
    while (s < wrong.length - p && s < right.length - p && wrong[wrong.length - 1 - s] === right[right.length - 1 - s]) s++;
    let start = at + p;
    let end = at + wrong.length - s;
    const insertion = start === end;
    // Widen to whole words: back if the change starts inside a word, forward if it ends inside one.
    // An insertion (a missing comma or apostrophe) touches the word before it (and after, inside a word).
    if (insertion || isWord(input[start])) while (start > 0 && isWord(input[start - 1])) start--;
    if (insertion || isWord(input[end - 1])) while (end < input.length && isWord(input[end])) end++;
    if (end === start) start = Math.max(0, start - 1);
    out.push([start, end]);
  }
  return out;
}

/** Ranges of whole-word occurrences of each protected word (names, places, foods) in `text`. */
export function protectedSpots(text: string, words: string[]): { word: string; at: [number, number] }[] {
  const out: { word: string; at: [number, number] }[] = [];
  for (const word of words) {
    const re = new RegExp(`(?<![\\p{L}])${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}])`, "gu");
    for (const m of text.matchAll(re)) out.push({ word, at: [m.index, m.index + word.length] });
  }
  return out;
}

export const overlaps = (a: [number, number], b: [number, number]): boolean => a[0] < b[1] && b[0] < a[1];
