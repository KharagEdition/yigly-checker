// Puts fixes whose offsets refer to the server's copy of the text onto the text in the field.
// Port of Desktop/src-tauri/src/offsets.rs (itself a port of Android `ServerOffsets.kt`).
//
// The server checks a trimmed, NFC-normalised copy (`original` in the response). NFC splits some
// precomposed letters a keyboard may type, for example Tibetan ཱི (U+0F73) into U+0F71 U+0F72, so
// every such letter before a fix moves it one place. This maps offsets back cluster by cluster.

import type { ReviewIssue } from "./issue";

interface ClusterMap {
  nfc: string;
  clientStarts: number[];
  nfcStarts: number[];
}

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

function clusterMapOf(text: string): ClusterMap | null {
  const clientStarts: number[] = [];
  const nfcStarts: number[] = [];
  let nfc = "";
  let clientAt = 0;
  for (const { segment } of graphemes.segment(text)) {
    clientStarts.push(clientAt);
    nfcStarts.push(nfc.length);
    nfc += segment.normalize("NFC");
    clientAt += segment.length;
  }
  clientStarts.push(clientAt);
  nfcStarts.push(nfc.length);
  // Cluster by cluster must give the same as the whole text, or the map would be wrong.
  if (nfc !== text.normalize("NFC")) return null;
  return { nfc, clientStarts, nfcStarts };
}

/** Index of the cluster that holds NFC offset `n` (the last one starting at or before it). */
/** `list[i]`; the maps are built so that every index used is in range. */
function at(list: number[], i: number): number {
  return list[i] ?? 0;
}

function clusterAt(map: ClusterMap, n: number): number {
  let lo = 0;
  let hi = map.nfcStarts.length - 1;
  while (lo < hi) {
    const mid = Math.floor((lo + hi + 1) / 2);
    if (at(map.nfcStarts, mid) <= n) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

function toClient(map: ClusterMap, issue: ReviewIssue, client: string): ReviewIssue {
  const s = issue.start;
  const e = issue.end;
  // Rust's usize cannot be negative or fractional; JSON numbers can, so they are refused here too.
  if (!Number.isSafeInteger(s) || !Number.isSafeInteger(e) || s < 0) return issue;
  if (e < s || e > map.nfc.length || map.nfc.slice(s, e) !== issue.original) return issue;
  // Widen to whole clusters, so a fix inside a precomposed letter replaces the whole letter.
  const first = clusterAt(map, s);
  const nfcStart = at(map.nfcStarts, first);
  const last = e === s ? first : clusterAt(map, e - 1);
  const nfcEnd = e === s && e === nfcStart ? nfcStart : at(map.nfcStarts, last + 1);
  const start = at(map.clientStarts, first);
  const end = nfcEnd === nfcStart ? start : at(map.clientStarts, last + 1);
  const widen = (r: string): string => map.nfc.slice(nfcStart, s) + r + map.nfc.slice(e, nfcEnd);
  const moved: ReviewIssue = { ...issue, start, end, original: client.slice(start, end), replacement: widen(issue.replacement) };
  if (issue.options) moved.options = issue.options.map(widen);
  return moved;
}

/**
 * `issues` with offsets into `serverText` moved onto `text`. Unchanged when the texts are equal or
 * `serverText` is not `text` normalised (then `anchor` still places each fix).
 */
export function remap(issues: ReviewIssue[], text: string, serverText: string): ReviewIssue[] {
  if (issues.length === 0 || serverText === "" || serverText === text) return issues;
  const map = clusterMapOf(text);
  if (!map || map.nfc !== serverText) return issues;
  return issues.map((i) => toClient(map, i, text));
}

/**
 * Leading whitespace the server's `.trim()` (Zod, i.e. JS `String.prototype.trim`) removed from
 * `part`, in UTF-16 units.
 */
export function trimmedLead(part: string): number {
  return part.length - part.trimStart().length;
}

/**
 * The fixes for `part` (sent from `offset` in the field) placed on the field's text: undo the
 * server's trim, undo NFC, add the window start. A fix whose offsets would not fit is dropped,
 * never wrapped. Callers still run `anchor`, which drops anything that does not match exactly.
 *
 * Deviation from Desktop: Desktop remaps on the untrimmed part, so leading whitespace makes the
 * remap give up and `anchor` finds the fix by drift (up to 40 units). The plan (§5.3) undoes the
 * trim explicitly, which also works for more than 40 leading blanks.
 */
export function toFieldOffsets(issues: ReviewIssue[], part: string, serverText: string, offset: number): ReviewIssue[] {
  // Since audit API-1 the server answers in offsets into exactly the text sent (`original` is the
  // untrimmed part): nothing to undo but the window start. Older answers are trimmed and NFC.
  const exact = serverText === part;
  const lead = exact ? 0 : trimmedLead(part);
  const onPart = exact ? issues : remap(issues, part.trim(), serverText);
  const out: ReviewIssue[] = [];
  for (const i of onPart) {
    const start = i.start + offset + lead;
    const end = i.end + offset + lead;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < 0) continue;
    out.push({ ...i, start, end });
  }
  return out;
}
