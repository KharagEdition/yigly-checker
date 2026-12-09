import type { Cohort, RulesVsAiLanguage, RulesVsAiRule, StatedVsIp } from "../../../shared/analytics-contract";

// ---------- retention ----------

export const RETENTION_WEEKS = 12;

export interface RetentionRow {
  week: string;
  size: number;
  /** Share of the cohort active in week i+1 after sign-up; null when that week has not happened yet. */
  rates: (number | null)[];
}

export function retentionMatrix(cohorts: readonly Cohort[]): RetentionRow[] {
  return cohorts.map((c) => ({
    week: c.week,
    size: c.size,
    rates: Array.from({ length: RETENTION_WEEKS }, (_, i) => {
      const a = c.active[i];
      return a === undefined || c.size <= 0 ? null : Math.min(1, Math.max(0, a / c.size));
    }),
  }));
}

/**
 * Average retention curve, weighted by cohort size, using for each week only the cohorts old enough
 * to have it (so young cohorts do not drag late weeks down to zero).
 */
export function averageCurve(cohorts: readonly Cohort[]): (number | null)[] {
  return Array.from({ length: RETENTION_WEEKS }, (_, i) => {
    let users = 0;
    let active = 0;
    for (const c of cohorts) {
      const a = c.active[i];
      if (a === undefined || c.size <= 0) continue;
      users += c.size;
      active += Math.min(a, c.size);
    }
    return users ? active / users : null;
  });
}

// ---------- heatmaps ----------

/** Bucket 0..steps-1 for a sequential colour scale; null stays null (no data, drawn empty). */
export function heatLevel(value: number | null, min: number, max: number, steps = 5): number | null {
  if (value === null || !Number.isFinite(value)) return null;
  if (max <= min) return steps - 1;
  const t = (value - min) / (max - min);
  return Math.min(steps - 1, Math.max(0, Math.floor(t * steps)));
}

export function finiteRange(values: readonly (number | null)[]): [number, number] {
  const xs = values.filter((v): v is number => v !== null && Number.isFinite(v));
  return xs.length ? [Math.min(...xs), Math.max(...xs)] : [0, 0];
}

// ---------- rules vs AI ----------

const ratio = (a: number, b: number) => (b > 0 ? a / b : null);

export interface LanguageRates {
  /** Of the fixes the rules made, share the AI also made. */
  agreement: number | null;
  /** Of the fixes the AI made, share the rules also caught. */
  coverage: number | null;
  /** Of the fixes the rules made, share the AI did not (possible false alarms). */
  falseAlarm: number | null;
}

export function languageRates(l: RulesVsAiLanguage): LanguageRates {
  const rules = l.both + l.rulesOnly;
  return { agreement: ratio(l.both, rules), coverage: ratio(l.both, l.both + l.aiOnly), falseAlarm: ratio(l.rulesOnly, rules) };
}

export interface RuleRow extends RulesVsAiRule {
  fired: number;
  agreement: number | null;
  falseAlarm: number | null;
  accept: number | null;
  /** Enough data to judge (fired ≥ MIN_FIRED). */
  judged: boolean;
}

export const MIN_FIRED = 30;

/** Rules to look at first: judged ones by false-alarm share (worst first), then the rest by volume. */
export function rulesForReview(rules: readonly RulesVsAiRule[]): RuleRow[] {
  return rules
    .map((r) => {
      const fired = r.both + r.rulesOnly;
      return { ...r, fired, agreement: ratio(r.both, fired), falseAlarm: ratio(r.rulesOnly, fired), accept: ratio(r.accepted, r.shown), judged: fired >= MIN_FIRED };
    })
    .sort((a, b) => Number(b.judged) - Number(a.judged) || (b.falseAlarm ?? 0) - (a.falseAlarm ?? 0) || b.fired - a.fired);
}

// ---------- who & where ----------

/** People whose stated country differs from their IP country (or is missing), biggest groups first. */
export function mismatches(rows: readonly StatedVsIp[]): StatedVsIp[] {
  return rows.filter((r) => r.stated !== r.ip).sort((a, b) => b.users - a.users);
}

export function matchShare(rows: readonly StatedVsIp[]): number | null {
  const total = rows.reduce((a, r) => a + r.users, 0);
  const same = rows.filter((r) => r.stated !== null && r.stated === r.ip).reduce((a, r) => a + r.users, 0);
  return total ? same / total : null;
}

// ---------- shares ----------

/** Adds each bucket's share of the total (0..1) and of the largest (for bar length). */
export function withShares<T extends { label: string }>(items: readonly T[], value: (t: T) => number): (T & { share: number; ofMax: number })[] {
  const total = items.reduce((a, t) => a + Math.max(0, value(t)), 0);
  const max = Math.max(0, ...items.map(value));
  return items.map((t) => ({ ...t, share: total ? Math.max(0, value(t)) / total : 0, ofMax: max ? Math.max(0, value(t)) / max : 0 }));
}
