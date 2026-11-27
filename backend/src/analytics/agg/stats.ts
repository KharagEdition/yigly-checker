/** Small statistics helpers for the analytics aggregates. Pure, unit-tested. */

/** Standard normal CDF (Abramowitz and Stegun 7.1.26, error under 1.5e-7). */
export function normalCdf(z: number): number {
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const poly = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  const erf = 1 - poly * Math.exp(-x * x);
  return z >= 0 ? (1 + erf) / 2 : (1 - erf) / 2;
}

/** People each side needs before two rates are compared at all: the z-test is unreliable below this. */
export const MIN_PER_ARM = 100;
export const CONFIDENCE_NEEDED = 0.95;

export interface TwoProportionResult {
  rateA: number | null;
  rateB: number | null;
  z: number | null;
  pValue: number | null;
  verdict: 'a_better' | 'b_better' | 'no_difference' | 'too_early';
}

/** Two-sided two-proportion z-test of A's conversion against B's ("too early" below MIN_PER_ARM). */
export function twoProportionTest(hitsA: number, nA: number, hitsB: number, nB: number, minPerArm = MIN_PER_ARM): TwoProportionResult {
  const rateA = ratio(hitsA, nA);
  const rateB = ratio(hitsB, nB);
  if (nA < minPerArm || nB < minPerArm) return { rateA, rateB, z: null, pValue: null, verdict: 'too_early' };
  const pooled = (hitsA + hitsB) / (nA + nB);
  const se = Math.sqrt(pooled * (1 - pooled) * (1 / nA + 1 / nB));
  if (se === 0) return { rateA, rateB, z: 0, pValue: 1, verdict: 'no_difference' };
  const z = (hitsA / nA - hitsB / nB) / se;
  const pValue = Math.min(1, 2 * (1 - normalCdf(Math.abs(z))));
  const verdict = 1 - pValue >= CONFIDENCE_NEEDED ? (z > 0 ? 'a_better' : 'b_better') : 'no_difference';
  return { rateA, rateB, z: round(z, 3), pValue: round(pValue, 4), verdict };
}

/** part / whole, or null when whole is 0. Rounded to 4 decimals. */
export function ratio(part: number, whole: number): number | null {
  return whole > 0 ? round(part / whole, 4) : null;
}

/** Percent change from `before` to `now`, null when before is 0. */
export function changePct(now: number, before: number): number | null {
  return before > 0 ? round(((now - before) / before) * 100, 1) : null;
}

export function mean(xs: readonly number[]): number {
  return xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0;
}

/** Sample standard deviation (n − 1); 0 for fewer than two values. */
export function stdDev(xs: readonly number[]): number {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1));
}

export function round(v: number, digits = 2): number {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}
