import type { ExperimentVariant } from "../../../shared/analytics-contract";

/**
 * Two-proportion z-test for an A/B result, with Krunch's "too early" floor: we do not call a winner
 * until each arm has enough people and conversions, however big the gap looks.
 */

export const MIN_USERS_PER_ARM = 100;
export const MIN_CONVERSIONS_PER_ARM = 10;
export const ALPHA = 0.05;

export type VerdictKind = "too_early" | "no_difference" | "variant_better" | "variant_worse";

export interface AbVerdict {
  kind: VerdictKind;
  control: { name: string; rate: number };
  variant: { name: string; rate: number };
  /** Relative change of the variant vs control (0.15 = +15%); null when control rate is 0. */
  lift: number | null;
  /** Two-sided p-value; null when too early. */
  pValue: number | null;
  /** Plain-English reason shown under the verdict. */
  reason: string;
}

/** Standard normal CDF (Abramowitz–Stegun 7.1.26 erf, error < 1.5e-7). */
export function normalCdf(z: number): number {
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return z >= 0 ? (1 + y) / 2 : (1 - y) / 2;
}

export function twoProportion(a: ExperimentVariant, b: ExperimentVariant): { z: number; pValue: number } {
  const p1 = a.conversions / a.users;
  const p2 = b.conversions / b.users;
  const pooled = (a.conversions + b.conversions) / (a.users + b.users);
  const se = Math.sqrt(pooled * (1 - pooled) * (1 / a.users + 1 / b.users));
  if (se === 0) return { z: 0, pValue: 1 };
  const z = (p2 - p1) / se;
  return { z, pValue: 2 * (1 - normalCdf(Math.abs(z))) };
}

/**
 * Verdict for one variant against the control. `comparisons` = number of variants tested against the
 * same control: the threshold is split between them (Bonferroni), so three variants do not triple the
 * chance of a false winner.
 */
export function abVerdict(control: ExperimentVariant, variant: ExperimentVariant, comparisons = 1): AbVerdict {
  const rate = (v: ExperimentVariant) => (v.users > 0 ? v.conversions / v.users : 0);
  const c = { name: control.name, rate: rate(control) };
  const v = { name: variant.name, rate: rate(variant) };
  const lift = c.rate > 0 ? v.rate / c.rate - 1 : null;
  // The normal approximation needs enough of both outcomes in each arm.
  const small = [control, variant].find(
    (x) => x.users < MIN_USERS_PER_ARM || x.conversions < MIN_CONVERSIONS_PER_ARM || x.users - x.conversions < MIN_CONVERSIONS_PER_ARM,
  );
  if (small) {
    return {
      kind: "too_early",
      control: c,
      variant: v,
      lift,
      pValue: null,
      reason: `Too early: "${small.name}" has ${small.users} people and ${small.conversions} conversions; need at least ${MIN_USERS_PER_ARM} people and ${MIN_CONVERSIONS_PER_ARM} who converted and ${MIN_CONVERSIONS_PER_ARM} who did not, in each arm.`,
    };
  }
  const alpha = ALPHA / Math.max(1, comparisons);
  const { pValue } = twoProportion(control, variant);
  const p = pValue < 0.001 ? "p < 0.001" : `p = ${pValue.toFixed(3)}`;
  if (pValue >= alpha) {
    return { kind: "no_difference", control: c, variant: v, lift, pValue, reason: `No clear difference yet (${p}; we call it below ${+alpha.toFixed(4)}).` };
  }
  const better = v.rate > c.rate;
  return {
    kind: better ? "variant_better" : "variant_worse",
    control: c,
    variant: v,
    lift,
    pValue,
    reason: `"${variant.name}" converts ${better ? "better" : "worse"} than "${control.name}" (${p}).`,
  };
}
