/**
 * Server-side grammar correction diffing.
 *
 * WHY THIS EXISTS
 * ───────────────
 * Previously the LLM was asked to emit the entire `corrections[]` array
 * (error_type, original, replacement, start_index, end_index, explanation,
 * confidence per item). That is the single biggest output-token cost in the
 * grammar feature — output scales with (corrected text) + (N errors × prose).
 *
 * Instead we now ask the model only for `fixed_text` (+ honorific_register,
 * which cannot be derived locally) and reconstruct the corrections here with a
 * deterministic diff. This is the same approach as the original Python
 * `/grammar-check-short` endpoint, but using a proper Myers O(ND) diff (the
 * algorithm behind git and Python's difflib) over a language-aware token
 * stream so it works for both English (word/whitespace) and Tibetan
 * (tsheg ་ / shad ། delimited syllables).
 *
 * GUARANTEES
 * ──────────
 * - start_index / end_index are UTF-16 code-unit offsets into the ORIGINAL
 *   (sanitized) text, so `original.slice(start, end) === correction.original`.
 * - Corrections are derived solely from (original, fixed_text); they are always
 *   consistent with the text the model actually produced.
 */

import type { GrammarCorrection, IssueType } from '../types';

/** Confidence assigned to deterministically-derived corrections. */
const DERIVED_CONFIDENCE = 0.9;

/**
 * If the token-level edit distance exceeds this, the diff falls back to a
 * single whole-text replacement instead of fine-grained corrections. This
 * bounds the worst-case cost of the Myers trace for pathological inputs
 * (e.g. a near-total rewrite) while keeping precise output for normal grammar
 * edits, which have a small edit distance.
 */
const MAX_EDIT_DISTANCE = 2000;

// ── Tibetan delimiters ──────────────────────────────────────────────────────
// tsheg (intersyllabic), shads (sentence/clause), and their variants.
const TIBETAN_DELIMITERS = new Set([
  '་', // ་ tsheg
  '༌', // ༌ non-breaking tsheg
  '།', // ། shad
  '༎', // ༎ nyis shad
  '༏', // ༏
  '༐', // ༐
  '༑', // ༑ rin chen spungs shad
  '༒', // ༒
  '༔', // ༔
]);

const TIBETAN_RANGE = /[ༀ-࿿]/;

/** High-register (honorific) Tibetan syllables — used to classify register shifts. */
const HONORIFIC_SYLLABLES = ['སྐུ', 'ཞལ', 'ཕྱག', 'གསུང', 'ཐུགས', 'དགོངས', 'ཆིབས'];

interface Tokenized {
  tokens: string[];
  /** starts[i] = UTF-16 offset where tokens[i] begins in the source string. */
  starts: number[];
}

const isMark = (ch: string): boolean => /\p{M}/u.test(ch);
const isLatinWordChar = (ch: string): boolean =>
  /[\p{L}\p{M}\p{Nd}]/u.test(ch) || ch === "'" || ch === '’' || ch === '-';

/**
 * Split text into a contiguous token stream. Every character belongs to exactly
 * one token, so tokens can be re-joined to reconstruct the source and offsets
 * map back exactly.
 *
 * English / Latin tokens:
 *  - a maximal run of word characters (letters, digits, intra-word ' and -),
 *  - a maximal run of whitespace,
 *  - any other single character on its own.
 *
 * Tibetan tokens (grapheme-cluster granularity):
 *  - one base consonant/vowel + its trailing combining marks and subjoined
 *    letters (all category \p{M}) → one cluster,
 *  - tsheg (་) / shad (།) and other delimiters as their own single token,
 *  - whitespace runs as one token.
 *
 * WHY GRAPHEME CLUSTERS FOR TIBETAN: Tibetan has no inter-word spaces, and the
 * most common error is a *missing tsheg*, which glues two syllables into one
 * "word". Syllable-level tokens therefore cannot align across a missing tsheg
 * and the diff cascades into garbage. Cluster-level granularity aligns the
 * shared syllables and isolates the real edit (an inserted tsheg or a changed
 * vowel), matching how diff-match-patch operates on scripts without word
 * boundaries.
 */
function tokenize(text: string, isTibetan: boolean): Tokenized {
  const tokens: string[] = [];
  const starts: number[] = [];

  let i = 0;
  const n = text.length;
  while (i < n) {
    const ch = text[i];

    // Whitespace run.
    if (/\s/.test(ch)) {
      const start = i;
      while (i < n && /\s/.test(text[i])) i++;
      tokens.push(text.slice(start, i));
      starts.push(start);
      continue;
    }

    if (isTibetan && TIBETAN_RANGE.test(ch) && !TIBETAN_DELIMITERS.has(ch) && !isMark(ch)) {
      // Tibetan base char + trailing combining marks / subjoined letters.
      const start = i;
      i++;
      while (i < n && isMark(text[i])) i++;
      tokens.push(text.slice(start, i));
      starts.push(start);
      continue;
    }

    if (!isTibetan && isLatinWordChar(ch)) {
      const start = i;
      while (i < n && isLatinWordChar(text[i])) i++;
      tokens.push(text.slice(start, i));
      starts.push(start);
      continue;
    }

    // Standalone punctuation / delimiter / other character.
    tokens.push(ch);
    starts.push(i);
    i++;
  }

  return { tokens, starts };
}

type Tag = 'equal' | 'replace' | 'delete' | 'insert';

interface OpCode {
  tag: Tag;
  i1: number;
  i2: number; // half-open range into A (original) tokens
  j1: number;
  j2: number; // half-open range into B (fixed) tokens
}

/**
 * Myers O(ND) diff producing grouped opcodes (difflib-style).
 * Returns `null` when the edit distance exceeds MAX_EDIT_DISTANCE.
 */
function diffOpcodes(a: string[], b: string[]): OpCode[] | null {
  const N = a.length;
  const M = b.length;

  if (N === 0 && M === 0) return [];
  if (N === 0) return [{ tag: 'insert', i1: 0, i2: 0, j1: 0, j2: M }];
  if (M === 0) return [{ tag: 'delete', i1: 0, i2: N, j1: 0, j2: 0 }];

  const max = N + M;
  if (max > MAX_EDIT_DISTANCE * 2) {
    // Quick guard before even allocating: input far too large to diff finely.
    return null;
  }

  const offset = max;
  const v = new Int32Array(2 * max + 1);
  const trace: Int32Array[] = [];

  let editDistance = -1;
  outer: for (let d = 0; d <= max && d <= MAX_EDIT_DISTANCE; d++) {
    trace.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      let x: number;
      if (k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1])) {
        x = v[offset + k + 1]; // move down → insertion from B
      } else {
        x = v[offset + k - 1] + 1; // move right → deletion from A
      }
      let y = x - k;
      while (x < N && y < M && a[x] === b[y]) {
        x++;
        y++;
      }
      v[offset + k] = x;
      if (x >= N && y >= M) {
        editDistance = d;
        break outer;
      }
    }
  }

  if (editDistance === -1) return null; // exceeded MAX_EDIT_DISTANCE

  // ── Backtrack to a flat move list ──
  const moves: { tag: 'equal' | 'delete' | 'insert' }[] = [];
  let x = N;
  let y = M;
  for (let d = trace.length - 1; d > 0; d--) {
    const vPrev = trace[d];
    const k = x - y;
    let prevK: number;
    if (k === -d || (k !== d && vPrev[offset + k - 1] < vPrev[offset + k + 1])) {
      prevK = k + 1;
    } else {
      prevK = k - 1;
    }
    const prevX = vPrev[offset + prevK];
    const prevY = prevX - prevK;

    while (x > prevX && y > prevY) {
      moves.push({ tag: 'equal' });
      x--;
      y--;
    }
    if (x === prevX) {
      moves.push({ tag: 'insert' });
    } else {
      moves.push({ tag: 'delete' });
    }
    x = prevX;
    y = prevY;
  }
  // Leading diagonal (d === 0 path).
  while (x > 0 && y > 0) {
    moves.push({ tag: 'equal' });
    x--;
    y--;
  }
  moves.reverse();

  // ── Group moves into opcodes ──
  const ops: OpCode[] = [];
  let ai = 0;
  let bj = 0;
  let cur: (OpCode & { del: number; ins: number }) | null = null;

  const flush = () => {
    if (cur) {
      cur.tag = cur.del > 0 && cur.ins > 0 ? 'replace' : cur.del > 0 ? 'delete' : 'insert';
      ops.push({ tag: cur.tag, i1: cur.i1, i2: cur.i2, j1: cur.j1, j2: cur.j2 });
      cur = null;
    }
  };

  for (const move of moves) {
    if (move.tag === 'equal') {
      flush();
      ai++;
      bj++;
    } else {
      if (!cur) cur = { tag: 'replace', i1: ai, i2: ai, j1: bj, j2: bj, del: 0, ins: 0 };
      if (move.tag === 'delete') {
        ai++;
        cur.i2 = ai;
        cur.del++;
      } else {
        bj++;
        cur.j2 = bj;
        cur.ins++;
      }
    }
  }
  flush();

  return ops;
}

// ── Classification ───────────────────────────────────────────────────────────

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  let prev = new Array<number>(n + 1);
  let curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    [prev, curr] = [curr, prev];
  }
  return prev[n];
}

const hasLetterOrDigit = (s: string): boolean => /[\p{L}\p{Nd}]/u.test(s);
const isSingleWord = (s: string): boolean => /^[\p{L}\p{M}\p{Nd}'’-]+$/u.test(s.trim());

function classifyTibetan(original: string, replacement: string): IssueType {
  const stripDelims = (s: string) =>
    [...s].filter((ch) => !TIBETAN_DELIMITERS.has(ch) && !/\s/.test(ch)).join('');

  const o = stripDelims(original);
  const r = stripDelims(replacement);

  // Same syllables, only tsheg/shad/whitespace changed → punctuation.
  if (o === r) return 'punctuation';

  // Register shift: one side is exactly an honorific syllable, the other isn't.
  // Exact match (not substring) avoids false positives from realigned stacks.
  const isHonorific = (s: string) => HONORIFIC_SYLLABLES.includes(s);
  if (isHonorific(o) !== isHonorific(r)) return 'honorific';

  if (o === '' || r === '') return 'grammar';
  return 'spelling';
}

function classifyLatin(original: string, replacement: string): IssueType {
  const o = original.trim();
  const r = replacement.trim();

  // Neither side has letters/digits → it's a punctuation/spacing change.
  if (!hasLetterOrDigit(o) && !hasLetterOrDigit(r)) return 'punctuation';

  // Pure capitalization change.
  if (o.toLowerCase() === r.toLowerCase() && o !== r) return 'grammar';

  // Inserted or removed word(s).
  if (o === '' || r === '') return 'grammar';

  // Single word swapped for a close-edit single word → likely a misspelling.
  if (isSingleWord(o) && isSingleWord(r)) {
    const distance = levenshtein(o.toLowerCase(), r.toLowerCase());
    const maxLen = Math.max(o.length, r.length);
    if (distance <= Math.max(2, Math.ceil(maxLen * 0.4))) return 'spelling';
    return 'word_choice';
  }

  return 'word_choice';
}

function classify(original: string, replacement: string, isTibetan: boolean): IssueType {
  if (isTibetan) return classifyTibetan(original, replacement);
  return classifyLatin(original, replacement);
}

const EXPLANATIONS: Record<IssueType, string> = {
  spelling: 'Spelling correction.',
  grammar: 'Grammar correction.',
  punctuation: 'Punctuation correction.',
  honorific: 'Honorific register adjustment.',
  word_choice: 'Improved word choice.',
};

function explain(type: IssueType, original: string, replacement: string): string {
  if (type === 'grammar') {
    if (original.trim() === '') return 'Missing word added.';
    if (replacement.trim() === '') return 'Removed unnecessary word.';
    if (original.toLowerCase() === replacement.toLowerCase()) return 'Capitalization correction.';
  }
  return EXPLANATIONS[type];
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Compute grammar corrections by diffing the original text against the model's
 * corrected text. Offsets are into `original`.
 *
 * @param original  The (sanitized) input text — corrections index into this.
 * @param fixed     The model's corrected text.
 * @param language  Detected language code (e.g. 'bo', 'en'). Only 'bo' enables
 *                  Tibetan-aware tokenization/classification.
 */
export function computeCorrections(
  original: string,
  fixed: string,
  language: string,
): GrammarCorrection[] {
  if (original === fixed) return [];

  const isTibetan = language === 'bo';
  const a = tokenize(original, isTibetan);
  const b = tokenize(fixed, isTibetan);

  const ops = diffOpcodes(a.tokens, b.tokens);

  // Fallback: edit distance too large — emit one coarse correction.
  if (ops === null) {
    return [
      buildCorrection(0, original.length, original, fixed, isTibetan),
    ].filter((c): c is GrammarCorrection => c !== null);
  }

  const corrections: GrammarCorrection[] = [];
  for (const op of ops) {
    if (op.tag === 'equal') continue;

    // Original span / text.
    let startIndex: number;
    let endIndex: number;
    if (op.i2 > op.i1) {
      startIndex = a.starts[op.i1];
      endIndex = a.starts[op.i2 - 1] + a.tokens[op.i2 - 1].length;
    } else {
      // Pure insertion: anchor at the boundary in the original text.
      startIndex = op.i1 < a.starts.length ? a.starts[op.i1] : original.length;
      endIndex = startIndex;
    }

    const originalStr = original.slice(startIndex, endIndex);
    const replacementStr = b.tokens.slice(op.j1, op.j2).join('');

    const correction = buildCorrection(
      startIndex,
      endIndex,
      originalStr,
      replacementStr,
      isTibetan,
    );
    if (correction) corrections.push(...splitTrailingPunctuation(correction, isTibetan));
  }

  return corrections;
}

/** Sentence-final punctuation we peel off a merged word+punctuation edit. */
const TRAILING_PUNCT = /[.,!?;:།༎]+$/u;

/**
 * When a word edit and an adjacent punctuation insertion get merged into one
 * opcode (e.g. "ct" → "cat." with no equal token between the word and the new
 * period), split them back into a word correction + a punctuation correction.
 * This matches how reviewers/products report them as distinct issues.
 */
function splitTrailingPunctuation(
  c: GrammarCorrection,
  isTibetan: boolean,
): GrammarCorrection[] {
  const match = c.replacement.match(TRAILING_PUNCT);
  if (!match) return [c];

  const punct = match[0];
  if (c.original.endsWith(punct)) return [c];

  const core = c.replacement.slice(0, c.replacement.length - punct.length);
  // Nothing meaningful left after peeling → it's already a pure punctuation edit.
  if (core.trim() === '') return [c];

  const out: GrammarCorrection[] = [];
  const wordEdit = buildCorrection(c.start_index, c.end_index, c.original, core, isTibetan);
  if (wordEdit) out.push(wordEdit);
  const punctEdit = buildCorrection(c.end_index, c.end_index, '', punct, isTibetan);
  if (punctEdit) out.push(punctEdit);

  return out.length > 0 ? out : [c];
}

function buildCorrection(
  startIndex: number,
  endIndex: number,
  original: string,
  replacement: string,
  isTibetan: boolean,
): GrammarCorrection | null {
  // Skip no-op and whitespace-only shuffles — not user-meaningful.
  if (original === replacement) return null;
  if (original.trim() === '' && replacement.trim() === '') return null;

  const error_type = classify(original, replacement, isTibetan);
  return {
    error_type,
    original,
    replacement,
    start_index: startIndex,
    end_index: endIndex,
    explanation: explain(error_type, original, replacement),
    confidence: DERIVED_CONFIDENCE,
    group_id: original.toLowerCase().trim().replace(/\s+/g, '') || `ins_${startIndex}`,
  };
}
