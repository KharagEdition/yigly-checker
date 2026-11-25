// Splits a text into runs by script, so that each rule engine only ever reads its own language:
// Tibetan runs go to the Tibetan rule engine, Latin runs to Harper, everything else is not checked.
//
// Pure string logic with no imports, so every client can run it: the backend (here), and the extension,
// web app and desktop app through shared/basic-check/split.ts; a Kotlin and a Swift port later. The
// contract is shared/rule-fixtures/script-split.json; a port must pass the same file.
//
// Offsets are UTF-16 units (JavaScript string indexes), like every other offset in the API.

export type Script = "tibetan" | "latin";

export interface Run {
  script: Script;
  /** [start, end) in the original text. */
  start: number;
  end: number;
  text: string;
}

type CharClass = Script | "other" | "neutral";

const TIBETAN = /[ༀ-࿿]/;
// Latin letters: A–Z, a–z, Latin-1 and Latin Extended letters (no × or ÷), Latin Extended Additional.
const LATIN = /[A-Za-zÀ-ÖØ-öø-ɏḀ-ỿ]/;
// Letters and marks of any other script (Devanagari, Chinese, Arabic, Cyrillic ...): never checked,
// and they end a run. The Tibetan block (U+0F00–0FFF) is tested first, so it is not in here.
const OTHER_LETTER = /[\u0370-\u0EFF\u1000-\u1DFF\u1F00-\u1FFF\u2C00-\uD7FF\uF900-\uFDFF\uFE70-\uFEFF]/;
// Combining marks follow the letter before them.
const COMBINING = /[̀-ͯ]/;
// Punctuation that stays with the word before it, and with the word after it, when two scripts meet.
const CLOSING = new Set([".", ",", ";", ":", "!", "?", ")", "]", "}", '"', "'", "”", "’", "»", "…", "%"]);
const OPENING = new Set(["(", "[", "{", '"', "'", "“", "‘", "«", "¿", "¡", "$", "#", "@"]);

function classOf(ch: string): CharClass {
  if (TIBETAN.test(ch)) return "tibetan";
  if (LATIN.test(ch)) return "latin";
  if (OTHER_LETTER.test(ch)) return "other";
  return "neutral";
}

interface Span {
  script: Script | "other";
  start: number;
  end: number;
}

/**
 * The Tibetan and Latin runs of `text`, in order. A run starts at its first letter and ends at its
 * last, and keeps everything between them (spaces, digits, punctuation). Where two scripts meet, the
 * stretch between them is cut: closing punctuation joins the run before, opening punctuation joins the
 * run after, spaces and the rest belong to neither. Text in other scripts is never in a run.
 */
export function splitByScript(text: string): Run[] {
  // 1. Letter spans: maximal stretches of one script with only neutral characters between letters.
  const spans: Span[] = [];
  for (let i = 0; i < text.length; ) {
    const ch = String.fromCodePoint(text.codePointAt(i)!);
    const next = i + ch.length;
    const last = spans[spans.length - 1];
    if (COMBINING.test(ch)) {
      // A combining mark belongs to the letter just before it.
      if (last && last.end === i) last.end = next;
    } else {
      const cls = classOf(ch);
      if (cls !== "neutral") {
        if (last && last.script === cls && onlyNeutral(text, last.end, i)) last.end = next;
        else spans.push({ script: cls, start: i, end: next });
      }
    }
    i = next;
  }

  // 2. Cut the stretches between spans of different scripts; keep Tibetan and Latin only.
  const runs: Run[] = [];
  spans.forEach((s, k) => {
    if (s.script === "other") return;
    const prev = spans[k - 1];
    const next = spans[k + 1];
    let start = s.start;
    let end = s.end;
    // Opening punctuation just before this run joins it.
    const gapStart = prev ? prev.end : 0;
    while (start > gapStart && OPENING.has(text[start - 1]!)) start--;
    // Closing punctuation just after this run joins it, up to the next letter.
    const gapEnd = next ? next.start : text.length;
    while (end < gapEnd && CLOSING.has(text[end]!)) end++;
    // A mark the run before already took (as closing) is not taken twice.
    const before = runs[runs.length - 1];
    if (before && start < before.end) start = before.end;
    if (end > start) runs.push({ script: s.script, start, end, text: text.slice(start, end) });
  });
  return runs;
}

function onlyNeutral(text: string, from: number, to: number): boolean {
  for (let j = from; j < to; ) {
    const ch = String.fromCodePoint(text.codePointAt(j)!);
    if (!COMBINING.test(ch) && classOf(ch) !== "neutral") return false;
    j += ch.length;
  }
  return true;
}

/** Moves the `start_index` and `end_index` of results found in a run to offsets in the whole text. */
export function shiftToText<T extends { start_index?: number; end_index?: number }>(items: T[], by: number): T[] {
  return items.map((c) => ({ ...c, start_index: (c.start_index ?? 0) + by, end_index: (c.end_index ?? 0) + by }));
}

/** Keeps the earlier of two results that overlap: showing nothing is better than two clashing underlines. */
export function dropOverlaps<T extends { start_index?: number; end_index?: number }>(items: T[]): T[] {
  const sorted = [...items].sort((a, b) => (a.start_index ?? 0) - (b.start_index ?? 0) || (a.end_index ?? 0) - (b.end_index ?? 0));
  const out: T[] = [];
  let edge = -1;
  for (const c of sorted) {
    const s = c.start_index ?? 0;
    if (s < edge) continue;
    out.push(c);
    edge = Math.max(edge, c.end_index ?? s);
  }
  return out;
}

/** Number of Latin words (stretches of letters) in `text`. */
export function latinWords(text: string): number {
  return (text.match(/[A-Za-zÀ-ÖØ-öø-ɏḀ-ỿ]+/g) ?? []).length;
}
