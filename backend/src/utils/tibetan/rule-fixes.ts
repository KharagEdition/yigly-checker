/**
 * Repairs that need no model: particle agreement and the shad / tsheg rules.
 *
 * Used as a safety net on a model's corrected text. Measured on 66 reviewed cases across seven models,
 * adding these raised the share of fixed errors by 8 to 51 points and the share of exactly-right answers
 * by 9 to 24 points (docs/ai-models/TIBETAN-GRAMMAR-ENGINE.md). Only the SAFE tier is applied: a rule that is ambiguous with an ordinary word
 * (see ParticleIssue.risky) is left alone.
 */

import { detectParticleErrors } from './particles';

/**
 * Change this whenever the rules give a different result on any text. Clients key their saved results by
 * it (via meta.cacheVersion), so a rule change reaches users at once instead of after their copy expires.
 * tests/unit/tibetan-rules-version.test.ts fails when the rules' output changes and this was not bumped.
 */
export const TIBETAN_RULES_VERSION = '2026-11-10';

const TSHEG = '་';
const SHAD = '།';
const NGA = 'ང';

/** The syllable's last consonant is ང (vowel signs after it do not count): རིང, ངོ, སོང. */
const endsInNga = (syllable: string): boolean => syllable.replace(/[ཱ-྄]+$/, '').endsWith(NGA);

export interface RuleFixResult {
  text: string;
  /** How many repairs were made, by kind. */
  applied: { particles: number; shad: number };
}

export function applyTibetanRuleFixes(text: string): RuleFixResult {
  const applied = { particles: 0, shad: 0 };
  let out = text;

  // Particle agreement. Apply from the end so earlier offsets stay valid.
  const issues = detectParticleErrors(out)
    .filter((i) => !i.risky)
    .sort((a, b) => b.start - a.start);
  for (const issue of issues) {
    out = out.slice(0, issue.start) + issue.suggest + out.slice(issue.end);
    applied.particles++;
  }

  // A tsheg before a shad is wrong, except after a syllable ending in ང (also with a vowel: ངོ་།) ...
  out = out.replace(/([^་།\s]+)་།/g, (match, syllable: string) => {
    if (endsInNga(syllable)) return match;
    applied.shad++;
    return syllable + SHAD;
  });
  // ... and a shad straight after such a syllable needs its tsheg.
  out = out.replace(/ང([ཱ-྄]*)།/g, (_match, vowels: string) => {
    applied.shad++;
    return NGA + vowels + TSHEG + SHAD;
  });

  return { text: out, applied };
}
