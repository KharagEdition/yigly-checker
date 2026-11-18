/**
 * Clean the text a client sent for the model, and map positions in the cleaned text back to the
 * text the client sent (audit 2026-11-17, API-1).
 *
 * The model gets a cleaned copy: trimmed, without null bytes and control characters, NFC. Every
 * offset the server computes (corrections, possible issues) is in that copy. Clients apply those
 * offsets to the text THEY sent, so a leading space, a removed control character or a Tibetan
 * vowel that NFC splits in two (U+0F73 → U+0F71 U+0F72) put a fix on the wrong letter. This module
 * keeps, for every piece of the cleaned text, where it came from in the sent text, so responses
 * can be given in the sent text's UTF-16 offsets.
 *
 * How: the sent text is cut into clusters (one base character plus the combining marks after it).
 * NFC only ever composes or splits inside such a cluster, so each cluster is normalised alone and
 * its start and end in both texts are kept. Offsets at a cluster edge map exactly; an offset inside
 * a cluster (rare: a fix on one mark of a vowel stack) widens to the whole cluster, and the
 * replacement is widened with the same cleaned characters so applying it gives the same result.
 */

import { AppError } from '../middleware/error.middleware';

/** Removed outright: null and the C0 controls except tab, LF, CR, VT, FF; and DEL. */
// eslint-disable-next-line no-control-regex -- stripping control chars is the point
const REMOVED = /^[\x00-\x08\x0E-\x1F\x7F]$/;
/** Word's soft line break (VT) and a form feed separate words; they become a newline, not nothing. */
// eslint-disable-next-line no-control-regex -- matching these two control chars is the point
const AS_NEWLINE = /^[\x0B\x0C]$/;
/** Characters that join the cluster before them (combining marks, Hangul medial and final jamo). */
const JOINS_PREVIOUS = /^[\p{M}ᅠ-ᇿힰ-퟿]$/u;

interface Cluster {
  rawStart: number;
  rawEnd: number;
  cleanStart: number;
  cleanEnd: number;
}

export interface RawSpan {
  start: number;
  end: number;
  /** Cleaned characters before the asked start that the widened span now also covers. */
  prefix: string;
  /** Cleaned characters after the asked end that the widened span now also covers. */
  suffix: string;
}

export interface SentText {
  /** Exactly what the client sent. */
  raw: string;
  /** What the model sees. */
  cleaned: string;
  /** Map a [start, end) span of `cleaned` to the sent text (UTF-16 offsets). */
  toRaw(start: number, end: number): RawSpan;
  /** `fixed` (a corrected version of `cleaned`) with the sent text's leading and trailing whitespace. */
  withEdges(fixed: string): string;
}

/**
 * Clean `raw` for the model. Throws INVALID_INPUT, like sanitizeForAi, when the cleaned text is
 * longer than `maxLength`.
 */
export function cleanSentText(raw: string, maxLength: number): SentText {
  // Clusters of kept characters, in order, with their place in `raw`.
  const pieces: { rawStart: number; rawEnd: number; text: string }[] = [];
  let i = 0;
  while (i < raw.length) {
    const cp = raw.codePointAt(i)!;
    const ch = String.fromCodePoint(cp);
    const next = i + ch.length;
    if (REMOVED.test(ch)) {
      i = next;
      continue;
    }
    const kept = AS_NEWLINE.test(ch) ? '\n' : ch;
    const last = pieces[pieces.length - 1];
    if (last && JOINS_PREVIOUS.test(ch)) {
      // A removed character between the base and its mark stays inside the cluster's raw span.
      last.rawEnd = next;
      last.text += kept;
    } else {
      pieces.push({ rawStart: i, rawEnd: next, text: kept });
    }
    i = next;
  }

  // Trim: drop whitespace-only clusters at both ends (after removal, so " \x07 a" trims to "a").
  let first = 0;
  let last = pieces.length;
  while (first < last && /^\s+$/.test(pieces[first].text)) first++;
  while (last > first && /^\s+$/.test(pieces[last - 1].text)) last--;

  const clusters: Cluster[] = [];
  let cleaned = '';
  for (let k = first; k < last; k++) {
    const p = pieces[k];
    const norm = p.text.normalize('NFC');
    clusters.push({ rawStart: p.rawStart, rawEnd: p.rawEnd, cleanStart: cleaned.length, cleanEnd: cleaned.length + norm.length });
    cleaned += norm;
  }

  if (cleaned.length > maxLength) {
    throw new AppError(
      'INVALID_INPUT',
      `Text exceeds maximum length of ${maxLength} characters. Provided: ${cleaned.length} characters.`,
      400,
    );
  }

  const leadEnd = clusters.length ? clusters[0].rawStart : raw.length - raw.trimStart().length;
  const trailStart = clusters.length ? clusters[clusters.length - 1].rawEnd : leadEnd;

  /** Index of the cluster that holds cleaned offset `pos` (cleanStart <= pos < cleanEnd), by binary search. */
  function clusterAt(pos: number): number {
    let lo = 0;
    let hi = clusters.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (clusters[mid].cleanStart <= pos) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  function startOf(pos: number): { raw: number; prefix: string } {
    if (pos >= cleaned.length) return { raw: trailStart, prefix: '' };
    const c = clusters[clusterAt(Math.max(0, pos))];
    return { raw: c.rawStart, prefix: cleaned.slice(c.cleanStart, pos) };
  }

  function endOf(pos: number): { raw: number; suffix: string } {
    if (pos <= 0) return { raw: leadEnd, suffix: '' };
    // The cluster holding the last character of the span.
    const c = clusters[clusterAt(Math.min(pos, cleaned.length) - 1)];
    return { raw: c.rawEnd, suffix: cleaned.slice(pos, c.cleanEnd) };
  }

  return {
    raw,
    cleaned,
    toRaw(start: number, end: number): RawSpan {
      const s = startOf(start);
      if (end <= start) {
        // An insertion: one point. Inside a cluster it moves to the cluster start, carrying the
        // cluster's leading characters (prefix) and, to keep the rest, its trailing ones (suffix).
        if (s.prefix === '') return { start: s.raw, end: s.raw, prefix: '', suffix: '' };
        const e = endOf(start);
        return { start: s.raw, end: e.raw, prefix: s.prefix, suffix: e.suffix };
      }
      const e = endOf(end);
      return { start: s.raw, end: e.raw, prefix: s.prefix, suffix: e.suffix };
    },
    withEdges(fixed: string): string {
      return raw.slice(0, leadEnd) + fixed + raw.slice(trailStart);
    },
  };
}
