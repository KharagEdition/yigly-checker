// Where the pill and the cards go on screen. Port of Desktop/src-tauri/src/placement.rs (field
// pill, pill card, word card). The Desktop's docked pill (dragged to a screen edge) is an OS-window
// feature and is not ported. Here `area` is the viewport, in CSS pixels.

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

export const GAP = 4;
/** Fields taller than this are documents: the pill follows the caret line instead of the corner. */
export const TALL_FIELD = 240;

export function right(r: Rect): number {
  return r.x + r.width;
}

export function bottom(r: Rect): number {
  return r.y + r.height;
}

/** The part of both rectangles, if they overlap. */
export function intersect(a: Rect, b: Rect): Rect | null {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const r = Math.min(right(a), right(b));
  const btm = Math.min(bottom(a), bottom(b));
  return r > x && btm > y ? { x, y, width: r - x, height: btm - y } : null;
}

function clampInto(x: number, y: number, size: Size, area: Rect): Point {
  return {
    x: Math.max(Math.min(x, right(area) - size.width), area.x),
    y: Math.max(Math.min(y, bottom(area) - size.height), area.y),
  };
}

/**
 * The pill at the field's bottom-right corner. A one-line field gets it just below its corner
 * (inside would cover the text); a document gets it at the right edge beside the caret line.
 */
export function pill(field: Rect, caret: Rect | null, size: Size, area: Rect): Point {
  const h = size.height;
  const visible = intersect(field, area) ?? area;
  const x = right(visible) - size.width - GAP;
  let y: number;
  if (field.height < h * 2) {
    y = bottom(field) + GAP;
  } else if (visible.height > TALL_FIELD) {
    const c = caret && caret.y >= visible.y && bottom(caret) <= bottom(visible) ? caret : null;
    y = c ? bottom(c) + GAP : bottom(visible) - h - GAP;
  } else {
    y = bottom(visible) - h - GAP;
  }
  return clampInto(x, y, size, area);
}

/** The small card for one underlined word: just below the word (above it when there is no room), left edges aligned. */
export function cardAtWord(word: Rect, size: Size, area: Rect): Point {
  const below = bottom(word) + GAP;
  const y = below + size.height <= bottom(area) ? below : word.y - size.height - GAP;
  return clampInto(word.x, y, size, area);
}

/** Whether point (x, y) is in `r` grown by `pad` on every side. */
export function contains(r: Rect, x: number, y: number, pad: number): boolean {
  return x >= r.x - pad && x < right(r) + pad && y >= r.y - pad && y < bottom(r) + pad;
}

/** The card above the pill when it fits, otherwise below it; right edges aligned. */
export function card(pillRect: Rect, size: Size, area: Rect): Point {
  const x = right(pillRect) - size.width;
  const above = pillRect.y - size.height - GAP;
  const y = above >= area.y ? above : bottom(pillRect) + GAP;
  return clampInto(x, y, size, area);
}
