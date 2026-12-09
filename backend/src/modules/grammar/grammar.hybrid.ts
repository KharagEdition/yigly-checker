/**
 * Hybrid grammar resolution — PROTOTYPE.
 *
 * Strategy (cost + precision): for English, run the deterministic LanguageTool
 * engine first. If it finds concrete corrections we can return them with NO LLM
 * call (LanguageTool is free + offline-capable). Text it cannot help with falls
 * through to the existing LLM path.
 *
 * This mirrors how production grammar products layer a fast rule/dictionary
 * engine in front of (or instead of) heavier ML — LanguageTool is itself the
 * open-source engine in that class. Tibetan has no such engine, so the hybrid
 * path is English-only; Tibetan always uses the LLM + server-side diff.
 *
 * Opt-in via LANGUAGETOOL_ENABLED=true. Off by default.
 */

import type { GrammarCorrection } from '../../types';
import { mergeByOverlap } from '../../utils/correction-merge';

export interface HybridDecision {
  corrections: GrammarCorrection[];
  fixedText: string;
}

/**
 * Combine LanguageTool corrections with diff-derived (LLM) corrections,
 * preferring LanguageTool where spans overlap (its rules are higher-precision
 * and carry a real explanation). Used when BOTH engines run.
 */
export function mergeHybrid(
  languageTool: GrammarCorrection[],
  llmDerived: GrammarCorrection[],
): GrammarCorrection[] {
  // LanguageTool wins on overlap.
  return mergeByOverlap(languageTool, llmDerived);
}
