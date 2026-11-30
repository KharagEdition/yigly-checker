/**
 * Whether two texts from the same source are versions of one draft (the later one typed on from,
 * backspaced, or edited), so the safety layer keeps only the last (safety.service `hold`).
 *
 * Clients check while the user types (the rules on every pause, the AI after a longer pause), so
 * "i", "i wnat", "i wnat to go", … arrive one after another; only the final text is stored.
 *
 * Errs towards "different": two texts that are not clearly one draft are both kept (an extra row),
 * never merged (a lost text). A short unrelated text never replaces a long one.
 *
 * Words are split on spaces and punctuation, and Tibetan on the tsheg (་) and shad (།), so a
 * Tibetan sentence is compared syllable by syllable. Pure; the texts stay in memory.
 */

/** Share of the earlier text's words that must still be in the later one. */
const MIN_SHARED = 0.6;
/** Below this many words only a prefix counts (a few common words say nothing). */
const MIN_WORDS = 3;

const SPLIT = /[\s་-༔.,!?;:"'()[\]{}«»“”‘’]+/u;

function norm(t: string): string {
  return t.replace(/\s+/g, ' ').trim().toLowerCase();
}

function words(t: string): string[] {
  return t.split(SPLIT).filter(Boolean);
}

/**
 * How many of `from`'s words are in `to` (as a multiset). The last word of `from` also counts when
 * a word of `to` starts with it (it was still being typed).
 */
function shared(from: string[], to: string[]): number {
  const left = new Map<string, number>();
  for (const w of to) left.set(w, (left.get(w) ?? 0) + 1);
  let n = 0;
  from.forEach((w, i) => {
    const c = left.get(w) ?? 0;
    if (c > 0) {
      left.set(w, c - 1);
      n++;
    } else if (i === from.length - 1 && to.some((t) => t.length > w.length && t.startsWith(w))) {
      n++;
    }
  });
  return n;
}

/** True when `later` is a newer version of `earlier` (same draft). */
export function sameDraft(earlier: string, later: string): boolean {
  const a = norm(earlier);
  const b = norm(later);
  if (!a || !b) return false;
  // Typed on, or backspaced at the end.
  if (b.startsWith(a) || a.startsWith(b)) return true;
  const wa = words(a);
  const wb = words(b);
  if (wa.length < MIN_WORDS || wb.length < MIN_WORDS) return false;
  if (wb.length >= wa.length) {
    // Grew or same size: most of the earlier words are still there (typos fixed, words added).
    return shared(wa, wb) / wa.length >= MIN_SHARED;
  }
  // Shrank: only a trim of the same text (most of the later words come from the earlier one, and at
  // least half of it is left). A short unrelated text never replaces a long one.
  return wb.length * 2 >= wa.length && shared(wb, wa) / wb.length >= MIN_SHARED;
}
