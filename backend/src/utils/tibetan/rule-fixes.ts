/**
 * Repairs that need no model: particle agreement and the shad / tsheg rules.
 *
 * Used as a safety net on a model's corrected text. Measured on 66 reviewed cases across seven models,
 * adding these raised the share of fixed errors by 8 to 51 points and the share of exactly-right answers
 * by 9 to 24 points (docs/ai-models/TIBETAN-GRAMMAR-ENGINE.md). Only the SAFE tier is applied: a rule that is ambiguous with an ordinary word
 * (see ParticleIssue.risky) is left alone.
 */

import { runTibetanRules } from './engine';

/**
 * Change this whenever the rules give a different result on any text. Clients key their saved results by
 * it (via meta.cacheVersion), so a rule change reaches users at once instead of after their copy expires.
 * tests/unit/tibetan-rules-version.test.ts fails when the rules' output changes and this was not bumped.
 */
export const TIBETAN_RULES_VERSION = '2026-12-04e';

export interface RuleFixResult {
  text: string;
  /** How many repairs were made: punctuation (shad) and everything else (particles). */
  applied: { particles: number; shad: number };
}

export function applyTibetanRuleFixes(text: string): RuleFixResult {
  const { text: out, applied } = runTibetanRules(text);
  const shad = applied.filter((f) => f.type === 'punctuation').length;
  return { text: out, applied: { particles: applied.length - shad, shad } };
}
