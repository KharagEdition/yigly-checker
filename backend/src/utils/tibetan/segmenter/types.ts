/** Public types of the Tibetan word segmenter. */

export type TokenKind = 'word' | 'particle' | 'unknown' | 'punctuation' | 'number' | 'space' | 'other';

/** A particle written inside the last syllable of its host word (འི ས ར འམ འང འོ). */
export interface Affix {
  /** The particle as written, without tsheg: འི, ས, ར, འམ, འང or འོ. */
  text: string;
  /** UTF-16 offset in the input where the particle starts (inside the token). */
  start: number;
  /** UTF-16 offset in the input where the particle ends (before the token's trailing tsheg). */
  end: number;
}

export interface Token {
  /** Exact slice of the input. Joining every token's text gives the input back. */
  text: string;
  /** UTF-16 offsets into the input: text === input.slice(start, end). */
  start: number;
  end: number;
  /**
   * word: a dictionary word.  particle: a grammatical particle standing alone (གི, ལ, ནས, དང …).
   * unknown: Tibetan letters that are not in the dictionary (a misspelling, a name, a missing tsheg).
   * punctuation: tsheg / shad / other marks.  number: Tibetan or ASCII digits.  space: whitespace.
   * other: any other script (Latin, Chinese, emoji …).
   */
  kind: TokenKind;
  /** True when the word (without its fused particle) is in the dictionary. */
  known: boolean;
  /** Set when the last syllable carries a fused particle: དེའི་ → affix འི. */
  affix?: Affix;
}

export interface SegmentOptions {
  /**
   * false (default): a word and its fused particle are ONE token with an `affix` field (ངའི་ → ངའི་ + affix འི).
   * true: the fused particle becomes its own `particle` token (ང + འི་). Still lossless.
   */
  splitAffixes?: boolean;
}

/** The loaded dictionary: what the search needs and nothing else. */
export interface Model {
  /** Word (syllables joined by ་, no final tsheg) → cost (smaller = more likely). */
  cost: Map<string, number>;
  /** First syllable → the longest dictionary word, in syllables, that starts with it. */
  maxLen: Map<string, number>;
  /** Cost of a syllable that is not a word. */
  unknownCost: number;
  /** Cost of each fused particle (keys: འི ས ར འམ འང འོ). */
  affixCost: Map<string, number>;
  /** Syllable → row in `emit`. Every syllable seen in a dictionary word or in training text. */
  syllables: Map<string, number>;
  /**
   * For words that are not in the dictionary: 3 costs per syllable row, for the syllable standing
   * first / in the middle / last in a word of two or more syllables.
   */
  emit: Float32Array;
  /** The same three costs for a syllable that has no row. */
  unseenEmit: [number, number, number];
  /** Extra cost of guessing a word of k syllables that is not in the dictionary (index k; Infinity = not allowed). */
  guessCost: number[];
  /**
   * Words added with `withWords` (personal dictionary, names, new terms), kept apart so the built-in
   * maps above are shared, never copied. The search reads these only when they are present. Their new
   * syllables have rows appended to `emit`.
   */
  extra?: ExtraWords;
}

/** Added words: lower cost wins over `Model.cost`, higher length wins over `Model.maxLen`. */
export interface ExtraWords {
  cost: Map<string, number>;
  /** First syllable of every added word (one-syllable words too) → the longest added word starting with it. */
  maxLen: Map<string, number>;
  /** Only syllables that `Model.syllables` does not have. */
  syllables: Map<string, number>;
}
