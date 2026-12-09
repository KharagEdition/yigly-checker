// ============================================
// Writing scores — rule-based, from the issues the checker found.
// Same text + same issues = same score; fixing an issue always raises it.
//
//   Correctness = 100 · e^(−D/8), D = weighted spelling/grammar/punctuation/honorific issues per 100 words
//   Clarity     = 100 · e^(−W/8) · (1 − 0.5 · L), W = word-choice issues per 100 words,
//                 L = share of very long sentences
//   Readability = Flesch Reading Ease (English) or average syllables per sentence (Tibetan) — shown, not scored
//
// Texts shorter than 30 words (about 50 Tibetan syllables) get no score: too little text to judge.
// The divisor 8 and the length limits are starting values to tune on real documents.
// ============================================

import { countWords, TIBETAN_CHAR } from "./words";

export type IssueType = "spelling" | "grammar" | "punctuation" | "honorific" | "word_choice";
export type Severity = "high" | "medium" | "low";

export interface ScoredIssue {
  type: IssueType;
  severity?: Severity;
}

export interface Readability {
  level: "easy" | "standard" | "hard";
  /** Flesch reading ease (English) or average syllables per sentence (Tibetan). */
  kind: "flesch" | "syllables";
  value: number;
}

export interface WritingScores {
  /** null when the text is too short to score. */
  correctness: number | null;
  clarity: number | null;
  readability: Readability | null;
  /** Why scores are missing, when they are. */
  note?: string;
}

const WEIGHT: Record<Severity, number> = { high: 3, medium: 2, low: 1 };
const CORRECTNESS_TYPES: IssueType[] = ["spelling", "grammar", "punctuation", "honorific"];
const MIN_WORDS = 30;
const MIN_TIBETAN_SYLLABLES = 50;
const LONG_ENGLISH_SENTENCE = 25;
const LONG_TIBETAN_SENTENCE = 40;

function weighted(issues: ScoredIssue[], types: IssueType[]): number {
  return issues.filter((i) => types.includes(i.type)).reduce((sum, i) => sum + WEIGHT[i.severity ?? "medium"], 0);
}

function englishSentences(text: string): string[] {
  return text.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
}

function tibetanSentences(text: string): string[] {
  return text.split(/[།༎\n]+/).map((s) => s.trim()).filter((s) => TIBETAN_CHAR.test(s));
}

/** Rough English syllable count for Flesch: vowel groups, minus a silent final e. */
function englishSyllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!w) return 0;
  if (w.length <= 3) return 1;
  const groups = w.replace(/e$/, "").match(/[aeiouy]+/g);
  return Math.max(1, groups?.length ?? 1);
}

function readability(text: string, tibetan: boolean): WritingScores["readability"] {
  if (tibetan) {
    const sentences = tibetanSentences(text);
    if (!sentences.length) return null;
    const avg = countWords(text).tibetanSyllables / sentences.length;
    return { level: avg <= 15 ? "easy" : avg <= 30 ? "standard" : "hard", kind: "syllables", value: Math.round(avg) };
  }
  const sentences = englishSentences(text);
  const words = text.split(/\s+/).filter((w) => /[a-z]/i.test(w));
  if (!sentences.length || !words.length) return null;
  const syllables = words.reduce((n, w) => n + englishSyllables(w), 0);
  const ease = 206.835 - 1.015 * (words.length / sentences.length) - 84.6 * (syllables / words.length);
  return { level: ease >= 70 ? "easy" : ease >= 50 ? "standard" : "hard", kind: "flesch", value: Math.round(ease) };
}

export function scoreWriting(text: string, issues: ScoredIssue[]): WritingScores {
  const count = countWords(text);
  const tibetan = count.tibetanSyllables > count.words;
  const n = tibetan ? count.tibetanSyllables : count.words;

  if (tibetan ? n < MIN_TIBETAN_SYLLABLES : n < MIN_WORDS) {
    return {
      correctness: null,
      clarity: null,
      readability: null,
      note: tibetan
        ? `Scores appear after about ${MIN_TIBETAN_SYLLABLES} syllables — short texts give unreliable numbers.`
        : `Scores appear after ${MIN_WORDS} words — short texts give unreliable numbers.`,
    };
  }

  const d = (100 * weighted(issues, CORRECTNESS_TYPES)) / n;
  const w = (100 * weighted(issues, ["word_choice"])) / n;

  const sentences = tibetan ? tibetanSentences(text) : englishSentences(text);
  const longLimit = tibetan ? LONG_TIBETAN_SENTENCE : LONG_ENGLISH_SENTENCE;
  const long = sentences.filter((s) => {
    const c = countWords(s);
    return (tibetan ? c.tibetanSyllables : c.words) > longLimit;
  }).length;
  const longShare = sentences.length ? long / sentences.length : 0;

  return {
    correctness: Math.round(100 * Math.exp(-d / 8)),
    clarity: Math.round(100 * Math.exp(-w / 8) * (1 - 0.5 * longShare)),
    readability: readability(text, tibetan),
  };
}
