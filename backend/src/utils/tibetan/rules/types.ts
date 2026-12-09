/**
 * The Tibetan rule engine: shared types.
 *
 * A rule looks at one text and returns FINDINGS. It never changes the text itself; the engine
 * (../engine.ts) decides what to apply:
 *   - action 'auto': safe. The engine writes the replacement into the text; the user sees it as a normal
 *     correction (still one click to accept).
 *   - action 'flag': correct text can look the same, so the text is NOT changed. The user sees a
 *     "possible issue" with the options.
 * Design rules for rule authors (docs/ai-models/TIBETAN-GRAMMAR-RULES.md):
 *   - a rule that can hit correct Tibetan must be 'flag', or have a guard that removes those cases;
 *   - every rule has tests with correct text that must not be touched;
 *   - general rule first, exceptions (look-alike words) listed next to it.
 */
import type { IssueType } from '../../../types';

export type RuleAction = 'auto' | 'flag';
export type RuleGroup = 'orth' | 'punct' | 'particle' | 'number' | 'case' | 'verb' | 'honorific' | 'order' | 'sentence';

export interface RuleFinding {
  /** Catalogue id, e.g. 'VERB-CONN-02'. */
  ruleId: string;
  action: RuleAction;
  /** UTF-16 span in the checked text that the finding replaces (start === end inserts). */
  start: number;
  end: number;
  /** auto: the fix. flag: the best option ('' when there is nothing to offer). */
  replacement: string;
  /** flag: one to three replacements for the span, best first. */
  options?: string[];
  type: IssueType;
  /** Detailed kind, as in the benchmark data: 'verb_connective', 'ergative_intransitive', … */
  subtype: string;
  /** One plain-English sentence shown to the user. */
  explanation: string;
}

/** One syllable of the text with what surrounds it. */
export interface Syl {
  /** The syllable as written (no tsheg). */
  t: string;
  /** UTF-16 span of the syllable in the text. */
  s: number;
  e: number;
  /** Position in RuleContext.syls. */
  i: number;
  /** What follows it: a tsheg, a shad, whitespace, another character, or the end of the text. */
  sep: 'tsheg' | 'shad' | 'space' | 'other' | 'end';
  /** Index of its clause (clauses are split at shad and line breaks). */
  clause: number;
  /** Last syllable of its clause. */
  clauseEnd: boolean;
  /** Inside a protected span (quotation, mantra, non-Tibetan): rules must not touch it. */
  guarded: boolean;
}

export interface RuleContext {
  text: string;
  syls: Syl[];
  /** Syllables i..j (inclusive) joined with tsheg, e.g. to match multi-syllable words. */
  join(i: number, j: number): string;
  /** Does the word `w` (tsheg-joined syllables) start at syllable i, within one clause, tsheg-separated? */
  wordAt(i: number, w: string): boolean;
  /** The syllable n places after / before i in the same clause and tsheg-linked, or null. */
  next(i: number, n?: number): Syl | null;
  prev(i: number, n?: number): Syl | null;
}

export interface TibetanRule {
  id: string;
  group: RuleGroup;
  detect(ctx: RuleContext): RuleFinding[];
}
