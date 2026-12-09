/**
 * Merge two correction lists, deduping by character-span overlap.
 *
 * `primary` wins: any `secondary` correction whose [start,end) overlaps a
 * primary correction is dropped. Non-overlapping secondary corrections are
 * kept. Result is sorted by start_index.
 */

import type { GrammarCorrection } from '../types';

function overlaps(a: GrammarCorrection, b: GrammarCorrection): boolean {
  // Treat zero-width (pure insertion) spans as touching if they share a point.
  const aStart = a.start_index;
  const aEnd = Math.max(a.end_index, a.start_index);
  const bStart = b.start_index;
  const bEnd = Math.max(b.end_index, b.start_index);
  return aStart < bEnd && bStart < aEnd
    // also catch coincident insertion points
    || aStart === bStart;
}

export function mergeByOverlap(
  primary: GrammarCorrection[],
  secondary: GrammarCorrection[],
): GrammarCorrection[] {
  const kept = [...primary];
  for (const s of secondary) {
    if (!primary.some((p) => overlaps(p, s))) {
      kept.push(s);
    }
  }
  return kept.sort((a, b) => a.start_index - b.start_index);
}
