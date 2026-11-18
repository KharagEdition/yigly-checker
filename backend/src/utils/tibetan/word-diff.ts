/**
 * Word-level diff for Tibetan: which word did the model change, and where is it in the original text?
 *
 *  1. Align the two texts character by character (exact; texts are a few hundred characters).
 *  2. Widen every edit to whole-syllable boundaries. An edit that starts or ends inside a syllable, or
 *     that only touches a tsheg / shad, takes the neighbouring syllable with it, so the user is shown the
 *     word ("རེད" -> "རེད།") instead of a fragment ("ད" -> "ད།").
 *  3. Merge edits that overlap after widening, so one wrong word is one correction.
 *
 * Offsets are UTF-16 offsets into the ORIGINAL text: original.slice(start, end) === original span.
 */

import { DEPENDENT_FORMS } from './particles';
import { isSyllableChar } from './syllables';

export interface RawEdit {
  start: number;
  end: number;
  original: string;
  replacement: string;
  /** The syllable that precedes the edit (the one a particle would agree with), when there is one. */
  context: { text: string; start: number; end: number } | null;
}

interface Span {
  s: number;
  e: number;
  j1: number;
  j2: number;
}

/** Past this many table cells the exact alignment is skipped and the whole middle is one edit. */
const MAX_CELLS = 6_000_000;

function alignChars(a: string, b: string): Span[] {
  let pre = 0;
  while (pre < a.length && pre < b.length && a[pre] === b[pre]) pre++;
  let suf = 0;
  while (suf < a.length - pre && suf < b.length - pre && a[a.length - 1 - suf] === b[b.length - 1 - suf]) suf++;
  const n = a.length - pre - suf;
  const m = b.length - pre - suf;
  if (n === 0 && m === 0) return [];
  if (n * m > MAX_CELLS) return [{ s: pre, e: a.length - suf, j1: pre, j2: b.length - suf }];

  const A = a.slice(pre, a.length - suf);
  const B = b.slice(pre, b.length - suf);
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  }

  const spans: Span[] = [];
  let i = 0;
  let j = 0;
  let cur: { i1: number; i2: number; j1: number; j2: number } | null = null;
  const flush = (): void => {
    if (cur) spans.push({ s: pre + cur.i1, e: pre + cur.i2, j1: pre + cur.j1, j2: pre + cur.j2 });
    cur = null;
  };
  while (i < n || j < m) {
    if (i < n && j < m && A[i] === B[j]) {
      flush();
      i++;
      j++;
      continue;
    }
    cur = cur ?? { i1: i, i2: i, j1: j, j2: j };
    if (j < m && (i >= n || dp[i][j + 1] >= dp[i + 1][j])) {
      j++;
      cur.j2 = j;
    } else {
      i++;
      cur.i2 = i;
    }
  }
  flush();
  return spans.map((sp) => slide(a, b, sp));
}

/** Put a pure insertion / deletion in its canonical (leftmost) position so equal-looking diffs merge. */
function slide(a: string, b: string, sp: Span): Span {
  let { s, e, j1, j2 } = sp;
  if (j1 === j2) {
    // the deletion moves left in BOTH texts, or the replacement no longer lines up with the span
    while (s > 0 && j1 > 0 && a[s - 1] === a[e - 1] && b[j1 - 1] === a[s - 1]) {
      s--;
      e--;
      j1--;
      j2--;
    }
  } else if (s === e) {
    if (attachesLeft(b.slice(j1, j2))) {
      // an inserted particle belongs to the word before it (ཁོང → ཁོང་གིས)
      while (j1 > 0 && s > 0 && b[j1 - 1] === b[j2 - 1] && a[s - 1] === b[j1 - 1]) {
        s--;
        e--;
        j1--;
        j2--;
      }
    } else {
      // any other inserted word belongs to the word after it (ཚེ → སྐུ་ཚེ)
      while (e < a.length && j2 < b.length && b[j1] === b[j2] && a[s] === b[j2]) {
        s++;
        e++;
        j1++;
        j2++;
      }
    }
  }
  return { s, e, j1, j2 };
}

/**
 * Is this inserted text only particles (or only punctuation)? Split on tsheg, shad and whitespace
 * (audit 2026-11-17 API-9 fixed `[་།s]`, which split on the letter "s" and not on spaces).
 * Exported for tests.
 */
export function attachesLeft(inserted: string): boolean {
  return inserted.split(/[་།\s]+/).filter(Boolean).every((syllable) => DEPENDENT_FORMS.has(syllable));
}

function expandStart(t: string, s: number): number {
  while (s > 0 && isSyllableChar(t[s - 1])) s--;
  return s;
}

function expandEnd(t: string, e: number): number {
  if (e > 0 && isSyllableChar(t[e - 1]) && isSyllableChar(t[e])) {
    while (isSyllableChar(t[e])) e++;
  }
  return e;
}

/** Widen one edit until both texts agree it starts and ends on a syllable boundary. */
function widen(a: string, b: string, sp: Span): Span {
  let { s, e, j1, j2 } = sp;
  for (let guard = 0; guard < 20; guard++) {
    let changed = false;
    // a word inserted in front of another names that word (ཚེ → སྐུ་ཚེ), not an empty spot
    if (s === e && isSyllableChar(a[s]) && !isSyllableChar(a[s - 1])) {
      let E = e;
      while (isSyllableChar(a[E])) E++;
      j2 += E - e;
      e = E;
      changed = true;
    }
    const S = expandStart(a, s);
    const E = expandEnd(a, e);
    if (S < s) {
      j1 -= s - S;
      s = S;
      changed = true;
    }
    if (E > e) {
      j2 += E - e;
      e = E;
      changed = true;
    }
    const S2 = expandStart(b, j1);
    const E2 = expandEnd(b, j2);
    if (S2 < j1) {
      s -= j1 - S2;
      j1 = S2;
      changed = true;
    }
    if (E2 > j2) {
      e += E2 - j2;
      j2 = E2;
      changed = true;
    }
    if (!changed) break;
  }
  return { s, e, j1, j2 };
}

/** Word-level edits that turn `original` into `fixed`. */
export function diffWords(original: string, fixed: string): RawEdit[] {
  if (original === fixed) return [];
  let items = alignChars(original, fixed);
  for (;;) {
    const wide = items.map((it) => widen(original, fixed, it));
    let merged = false;
    for (let i = 0; i + 1 < wide.length; i++) {
      if (wide[i].e >= wide[i + 1].s || wide[i].j2 >= wide[i + 1].j1) {
        // a merged block may now be slidable (an insertion made of two touching ones), so canonicalise again
        const joined = slide(original, fixed, { s: items[i].s, e: items[i + 1].e, j1: items[i].j1, j2: items[i + 1].j2 });
        items = [...items.slice(0, i), joined, ...items.slice(i + 2)];
        merged = true;
        break;
      }
    }
    if (!merged) {
      items = wide;
      break;
    }
  }

  const out: RawEdit[] = [];
  for (const it of items) {
    const orig = original.slice(it.s, it.e);
    const repl = fixed.slice(it.j1, it.j2);
    if (orig === repl) continue;
    let k = it.s - 1;
    while (k >= 0 && !isSyllableChar(original[k])) k--;
    let context: RawEdit['context'] = null;
    if (k >= 0) {
      const st = expandStart(original, k + 1);
      context = { text: original.slice(st, k + 1), start: st, end: k + 1 };
    }
    out.push({ start: it.s, end: it.e, original: orig, replacement: repl, context });
  }
  return out;
}
