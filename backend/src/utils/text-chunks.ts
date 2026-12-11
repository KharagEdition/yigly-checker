/**
 * Split a long text into chunks that can be sent to the model one by one (in parallel), and put the
 * answers back together (backend/docs/LONG-TEXT-CHUNKING.md).
 *
 * Rules, in order of preference:
 *   1. Cut between paragraphs (a blank line).
 *   2. Else between lines (a single newline: lists, chat messages, verse).
 *   3. Else between sentences: English . ! ? … (with closing quotes or brackets) followed by a space;
 *      Tibetan shad ། and double shad ༎ (and the other shad marks), with any spaces and repeated shads after.
 *   4. Never inside a sentence, except a single "sentence" longer than `hardMaxUnits` (a text with no
 *      punctuation at all): it is cut at a space or a tsheg, never inside a word or a syllable.
 *
 * The chunks cover the text exactly and in order: `chunks.map(c => c.text).join('') === text`, and each chunk
 * keeps the separator after it (its trailing spaces and newlines), so a chunk's start is its offset in `text`.
 *
 * Size is counted in units: one non-Tibetan word or one Tibetan syllable (utils/word-count.ts, unweighted).
 */

import { countWords } from './word-count';

export interface TextChunk {
  /** Offset of the chunk in the whole text (UTF-16). */
  start: number;
  /** End offset (exclusive). */
  end: number;
  /** `text.slice(start, end)`. */
  text: string;
  /** Words + Tibetan syllables in the chunk. */
  units: number;
}

export interface ChunkOptions {
  /** Aim: a chunk holds at most this many units (unless one sentence alone is longer). */
  maxUnits: number;
  /** A sentence longer than this is cut at a space or tsheg. Default 2 × maxUnits. */
  hardMaxUnits?: number;
  /** A cut is only made where the chunk already has at least this share of maxUnits. Default 0.5. */
  minFill?: number;
}

/** Strength of the boundary before a segment: higher = a better place to cut. */
const PARAGRAPH = 3;
const LINE = 2;
const SENTENCE = 1;
const WORD = 0;

interface Segment {
  start: number;
  end: number;
  units: number;
  /** Boundary strength before this segment (the first segment's is unused). */
  before: number;
}

/** Words and Tibetan syllables. */
export function textUnits(text: string): number {
  const c = countWords(text);
  return c.words + c.tibetanSyllables;
}

/** Abbreviations that end with a full stop but do not end a sentence (lower-case, without the dot). */
const ABBREVIATIONS = new Set([
  'mr', 'mrs', 'ms', 'dr', 'prof', 'sr', 'jr', 'st', 'mt', 'vs', 'etc', 'e.g', 'i.e', 'eg', 'ie', 'u.s', 'u.k',
  'a.m', 'p.m', 'no', 'fig', 'approx', 'dept', 'est', 'govt', 'inc', 'ltd', 'co', 'rs', 'ft', 'vol', 'pp', 'cf',
]);

/**
 * Sentence ends inside a paragraph: the offsets where the next sentence starts.
 * English: [.!?…] (+ closing quotes/brackets) followed by whitespace, not after an abbreviation or a single
 * capital initial. Tibetan: a run of shad marks (། ༎ ༏ ༐ ༑ ༔), with the spaces and further shads after it.
 */
// The look-behind makes a match start only at the first mark of a run, so a long run of dots is scanned once
// (without it every position inside the run is retried: quadratic).
const ENGLISH_END = /(?<![.!?…])[.!?…]+["'”’)\]]*(?=\s)/g;
/** Longest abbreviation + dots is well under this; the look-back for one never reads further. */
const ABBREVIATION_LOOKBACK = 24;
const TIBETAN_END = /[།༎༏༐༑༔](?:[ \t\u00a0]*[།༎༏༐༑༔])*[ \t\u00a0]*/g;

function sentenceStarts(text: string, from: number, to: number): number[] {
  const part = text.slice(from, to);
  const starts: number[] = [];
  for (const m of part.matchAll(ENGLISH_END)) {
    const endAt = m.index! + m[0].length;
    if (m[0].startsWith('.') && m[0].replace(/["'”’)\]]+$/, '') === '.') {
      // The word before the dot: an abbreviation or an initial ("J.") is not a sentence end. Only a short
      // window before the dot is read (reading the whole line for every dot made long lines quadratic).
      const before = part.slice(Math.max(0, m.index! - ABBREVIATION_LOOKBACK), m.index!).match(/([A-Za-z.]+)$/);
      const raw = before?.[1] ?? '';
      // An initial is one capital letter; "I" ("so did I.") is a word, not an initial.
      if (ABBREVIATIONS.has(raw.toLowerCase()) || (/^[A-Z]$/.test(raw) && raw !== 'I')) continue;
    }
    // Skip the whitespace after the end: it stays with the sentence before.
    let next = endAt;
    while (next < part.length && /[ \t\u00a0]/.test(part[next])) next++;
    if (next < part.length) starts.push(from + next);
  }
  for (const m of part.matchAll(TIBETAN_END)) {
    const next = m.index! + m[0].length;
    if (next < part.length) starts.push(from + next);
  }
  return [...new Set(starts)].sort((a, b) => a - b);
}

/** Cut text into segments (sentences and lines), each with the strength of the boundary before it. */
function segment(text: string): Segment[] {
  // Line ends: the offset after a newline run; a blank line (two or more newlines) is a paragraph end.
  const cuts = new Map<number, number>();
  // Only the end of the match and its newline count are used, so spaces before the newline need not be
  // matched (matching them made a long run of spaces with no newline after it quadratic).
  for (const m of text.matchAll(/\n\s*/g)) {
    const at = m.index! + m[0].length;
    if (at >= text.length) continue;
    const newlines = (m[0].match(/\n/g) ?? []).length;
    cuts.set(at, newlines >= 2 ? PARAGRAPH : LINE);
  }
  // Sentence ends inside each line.
  const lineStarts = [0, ...[...cuts.keys()].sort((a, b) => a - b)];
  for (let i = 0; i < lineStarts.length; i++) {
    const from = lineStarts[i];
    const to = i + 1 < lineStarts.length ? lineStarts[i + 1] : text.length;
    for (const s of sentenceStarts(text, from, to)) if (!cuts.has(s)) cuts.set(s, SENTENCE);
  }
  const points = [...cuts.keys()].sort((a, b) => a - b);
  const segments: Segment[] = [];
  let prev = 0;
  let strength = PARAGRAPH;
  for (const p of [...points, text.length]) {
    if (p <= prev) continue;
    segments.push({ start: prev, end: p, units: textUnits(text.slice(prev, p)), before: strength });
    strength = cuts.get(p) ?? WORD;
    prev = p;
  }
  return segments;
}

/** Cut one over-long segment at spaces or tshegs into pieces of at most `maxUnits` units. */
function splitLongSegment(text: string, seg: Segment, maxUnits: number): Segment[] {
  const pieces: Segment[] = [];
  // Word ends: after whitespace, or after a tsheg (Tibetan has no spaces).
  const re = /(?:\s+|་)/g;
  re.lastIndex = seg.start;
  let pieceStart = seg.start;
  let lastCut = seg.start;
  // Units from pieceStart to lastCut, kept as a running count (recounting the whole piece at every space
  // was quadratic, and without bound when the tokens count zero units, like "- - -").
  let pieceUnits = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) && m.index < seg.end) {
    const at = Math.min(m.index + m[0].length, seg.end);
    const stepUnits = textUnits(text.slice(lastCut, at));
    if (pieceUnits + stepUnits > maxUnits && lastCut > pieceStart) {
      pieces.push({ start: pieceStart, end: lastCut, units: textUnits(text.slice(pieceStart, lastCut)), before: pieces.length ? WORD : seg.before });
      pieceStart = lastCut;
      pieceUnits = 0;
    }
    pieceUnits += stepUnits;
    lastCut = at;
    if (m[0].length === 0) re.lastIndex++;
  }
  if (pieceStart < seg.end) {
    pieces.push({ start: pieceStart, end: seg.end, units: textUnits(text.slice(pieceStart, seg.end)), before: pieces.length ? WORD : seg.before });
  }
  return pieces;
}

/**
 * Split `text` into chunks of about `maxUnits` units, cutting at the best boundary available (see the top of
 * this file). A text of at most `maxUnits` units is one chunk.
 */
export function splitIntoChunks(text: string, options: ChunkOptions): TextChunk[] {
  const maxUnits = Math.max(1, Math.floor(options.maxUnits));
  const hardMax = Math.max(maxUnits, Math.floor(options.hardMaxUnits ?? maxUnits * 2));
  const minFill = options.minFill ?? 0.5;
  if (!text) return [];
  const total = textUnits(text);
  if (total <= maxUnits) return [{ start: 0, end: text.length, text, units: total }];

  const segments = segment(text).flatMap((s) => (s.units > hardMax ? splitLongSegment(text, s, maxUnits) : [s]));

  const chunks: TextChunk[] = [];
  let i = 0;
  while (i < segments.length) {
    // Take segments while they fit; the first always goes in (a long sentence stays whole up to hardMax).
    let units = segments[i].units;
    let j = i + 1;
    while (j < segments.length && units + segments[j].units <= maxUnits) {
      units += segments[j].units;
      j++;
    }
    // Not at the end: move the cut back to the strongest boundary that still fills the chunk enough.
    if (j < segments.length) {
      let best = j;
      let bestStrength = segments[j].before;
      let acc = units;
      for (let k = j - 1; k > i; k--) {
        acc -= segments[k].units;
        if (acc < maxUnits * minFill) break;
        if (segments[k].before > bestStrength) {
          best = k;
          bestStrength = segments[k].before;
        }
      }
      j = best;
    }
    const start = segments[i].start;
    const end = segments[j - 1].end;
    chunks.push({ start, end, text: text.slice(start, end), units: textUnits(text.slice(start, end)) });
    i = j;
  }

  // A small last chunk joins the one before, when the two still fit under the hard limit.
  if (chunks.length > 1) {
    const last = chunks[chunks.length - 1];
    const prev = chunks[chunks.length - 2];
    if (last.units < maxUnits * 0.25 && prev.units + last.units <= hardMax) {
      chunks.splice(chunks.length - 2, 2, {
        start: prev.start,
        end: last.end,
        text: text.slice(prev.start, last.end),
        units: prev.units + last.units,
      });
    }
  }
  return chunks;
}

/** A chunk without its leading and trailing whitespace (what the model gets), and that whitespace. */
export function chunkEdges(text: string): { lead: string; core: string; trail: string } {
  const lead = text.match(/^\s*/)![0];
  if (lead.length === text.length) return { lead: text, core: '', trail: '' };
  // trimEnd uses the same whitespace as \s; /\s*$/ was quadratic on long whitespace runs inside the text.
  const trail = text.slice(text.trimEnd().length);
  return { lead, core: text.slice(lead.length, text.length - trail.length), trail };
}

/**
 * Run `fn` on every item with at most `limit` running at once; results keep the items' order. The first
 * failure rejects (items not started yet are not started; calls already running are not cancelled, the
 * caller must stop them, e.g. with an AbortSignal, and their results are dropped). A limit below 1 (or NaN)
 * runs one at a time.
 */
export async function mapWithLimit<T, R>(items: readonly T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  let failed = false;
  const width = limit >= 1 ? Math.floor(limit) : 1; // NaN, 0 and negatives: one at a time; Infinity: all
  const workers = Array.from({ length: Math.max(1, Math.min(width, items.length)) }, async () => {
    while (!failed && next < items.length) {
      const index = next++;
      try {
        results[index] = await fn(items[index], index);
      } catch (err) {
        failed = true;
        throw err;
      }
    }
  });
  await Promise.all(workers);
  return results;
}
