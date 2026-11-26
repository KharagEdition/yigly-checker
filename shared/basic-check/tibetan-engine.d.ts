// Types of tibetan-engine.js: the part of the backend's Tibetan engine the extension uses. They mirror
// backend/src/utils/tibetan/engine.ts, rules/types.ts, grammar-diff.ts, language.detector.ts and
// types/index.ts (GrammarCorrection). Keep them in step when those signatures change.

// `clarity` mirrors the backend type (main #276); the Tibetan rules never produce it.
export type IssueType = "spelling" | "grammar" | "punctuation" | "honorific" | "word_choice" | "clarity";

/** One rule result. Spans are UTF-16 offsets. */
export interface RuleFinding {
  ruleId: string;
  action: "auto" | "flag";
  start: number;
  end: number;
  replacement: string;
  options?: string[];
  type: IssueType;
  subtype: string;
  explanation: string;
}

export interface EngineResult {
  /** The text with every safe (auto) fix applied. */
  text: string;
  applied: RuleFinding[];
  /** Possible issues in the returned text (spans index `text`). */
  flags: RuleFinding[];
}

export interface GrammarCorrection {
  error_type: IssueType;
  original: string;
  replacement: string;
  start_index: number;
  end_index: number;
  explanation: string;
  confidence: number;
  group_id?: string;
}

export function runTibetanRules(text: string): EngineResult;

/** All findings of one pass over `text`, without overlaps, never inside a protected span. */
export function detectRuleFindings(text: string): RuleFinding[];

export function flagsForOriginal(
  flags: RuleFinding[],
  corrections: ReadonlyArray<{ start_index: number; end_index: number; replacement: string }>,
  original: string,
  fixed: string,
): RuleFinding[];

export function computeCorrections(original: string, fixed: string, language: string): GrammarCorrection[];

/** Whether the text is mostly Tibetan (the server's test for its Tibetan path). */
export function isTibetan(text: string): boolean;
