// ============================================
// Selection assist: document positions <-> UTF-16 offsets into the editor's plain text.
//
// The text is exactly what the editor sends elsewhere: editor.getText({ blockSeparator: "\n\n" })
// (tiptap's getTextBetween: a separator before every block node after the first, a line break as
// "\n"). A selection across paragraphs therefore includes the "\n\n" separators in its offsets
// (docs/engineering/SELECTION-ASSIST.md §4.2, §5.2). Offsets are JavaScript string indices, which
// are the UTF-16 code units the server counts.
// ============================================

import type { Node as PMNode } from "@tiptap/pm/model";
import { leafText } from "../useReview";

export const BLOCK_SEPARATOR = "\n\n";

/** A stretch of text that sits at consecutive document positions: [pos, pos + len) is [offset, offset + len). */
interface Run {
  offset: number;
  pos: number;
  len: number;
}

export interface TextMap {
  text: string;
  runs: Run[];
}

/** The plain text of the document and where each piece of it is. */
export function buildTextMap(doc: PMNode): TextMap {
  let text = "";
  const runs: Run[] = [];
  doc.nodesBetween(0, doc.content.size, (node, pos) => {
    if (node.isBlock && pos > 0) text += BLOCK_SEPARATOR;
    if (node.isText) {
      runs.push({ offset: text.length, pos, len: node.text!.length });
      text += node.text!;
      return false;
    }
    if (node.isInline && node.isLeaf) {
      // A line break is "\n" at one position; any other inline leaf adds no text.
      const t = leafText(node);
      if (t.length === 1) {
        runs.push({ offset: text.length, pos, len: 1 });
        text += t;
      }
      return false;
    }
    return true;
  });
  return { text, runs };
}

/**
 * Offset in the text of a document position. A position between pieces of text (at a block
 * boundary) goes to the next text for a range's start ("start") and to the previous one for its end.
 */
export function offsetOfPos(map: TextMap, pos: number, bias: "start" | "end"): number {
  const { runs } = map;
  for (const r of runs) if (pos >= r.pos && pos <= r.pos + r.len) return r.offset + (pos - r.pos);
  if (bias === "start") {
    const next = runs.find((r) => r.pos > pos);
    return next ? next.offset : map.text.length;
  }
  let prev: Run | undefined;
  for (const r of runs) if (r.pos + r.len < pos) prev = r;
  return prev ? prev.offset + prev.len : 0;
}

/**
 * Document position of an offset in the text. An offset inside a separator goes to the start of the
 * next paragraph's text ("start") or the end of the previous one ("end").
 */
export function posOfOffset(map: TextMap, offset: number, bias: "start" | "end"): number {
  const { runs } = map;
  for (const r of runs) if (offset >= r.offset && offset <= r.offset + r.len) return r.pos + (offset - r.offset);
  if (bias === "start") {
    const next = runs.find((r) => r.offset > offset);
    if (next) return next.pos;
    const last = runs[runs.length - 1];
    return last ? last.pos + last.len : 1;
  }
  let prev: Run | undefined;
  for (const r of runs) if (r.offset + r.len < offset) prev = r;
  if (prev) return prev.pos + prev.len;
  return runs[0]?.pos ?? 1;
}

/** Offsets of a document range [from, to). */
export function offsetsOf(map: TextMap, from: number, to: number): { start: number; end: number } {
  return { start: offsetOfPos(map, from, "start"), end: offsetOfPos(map, to, "end") };
}

/** Document range of the offsets [start, end). */
export function rangeOf(map: TextMap, start: number, end: number): { from: number; to: number } {
  if (start === end) {
    const p = posOfOffset(map, start, "end");
    return { from: p, to: p };
  }
  return { from: posOfOffset(map, start, "start"), to: posOfOffset(map, end, "end") };
}

/** The plain text of a document range, as it appears in the text sent to the server. */
export function textOfRange(doc: PMNode, from: number, to: number, map = buildTextMap(doc)): string {
  const { start, end } = offsetsOf(map, from, to);
  return end > start ? map.text.slice(start, end) : "";
}
