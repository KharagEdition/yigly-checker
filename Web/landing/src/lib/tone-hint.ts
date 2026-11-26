// ============================================
// A rough guess at how a text sounds, to suggest tones to try.
// Simple word signals, not a model: it only picks which Rewrite styles to offer first.
// ============================================

import type { ToneType } from "./api-types";
import { countWords, TIBETAN_CHAR } from "./words";

export type ToneGuess = "casual" | "formal" | "neutral";

const CASUAL = /\b(hi|hey|hello|yeah|ok|okay|gonna|wanna|lol|thanks|btw)\b|n't\b|'(m|re|ll|ve|d)\b|!/i;
const FORMAL = /\b(therefore|furthermore|regarding|sincerely|hereby|accordingly|kindly|please find)\b/i;

export interface ToneHint {
  /** null for Tibetan, where word signals like these don't apply. */
  guess: ToneGuess | null;
  suggestions: ToneType[];
}

export function toneHint(text: string): ToneHint {
  const words = countWords(text);
  const tibetan = TIBETAN_CHAR.test(text) && words.tibetanSyllables > words.words;
  const long = words.words + words.tibetanSyllables / 1.7 > 120;

  if (tibetan) return { guess: null, suggestions: ["formal", "simple", long ? "shorter" : "standard"] };

  const casual = CASUAL.test(text) || /(^|[.!?]\s+)[a-z]/.test(text.trim());
  const formal = FORMAL.test(text);
  const guess: ToneGuess = casual && !formal ? "casual" : formal && !casual ? "formal" : "neutral";

  const suggestions: ToneType[] =
    guess === "casual" ? ["formal", "standard", long ? "shorter" : "academic"]
    : guess === "formal" ? ["simple", "standard", long ? "shorter" : "friendly"]
    : ["formal", "simple", long ? "shorter" : "longer"];
  return { guess, suggestions };
}
