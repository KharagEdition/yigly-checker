/**
 * Explainable health / churn score per user (plan §6; idea from Kuration's customer health).
 * Starts at 100; every point taken off is a deduction with a label and the evidence, which the
 * dashboard prints as is, so the score is never a black box. Pure, unit-tested; the features come
 * from sql/health-features.sql.ts.
 */
import type { HealthDeduction } from '../../modules/analytics-admin/contract';

export interface HealthFeatures {
  uid: string;
  plan: string | null;
  platform: string | null;
  country: string | null;
  /** Days since the account was created (null = unknown). */
  tenureDays: number | null;
  checksThisWeek: number;
  /** Checks per week, mean of the 4 weeks before this one. */
  baselineWeekly: number;
  /** Days since the last check (null = no check in the window). */
  daysSinceLastCheck: number | null;
  lastCheckAt: string | null;
  /** Words used this period / the plan's limit (null = unlimited or unknown). */
  wordShare: number | null;
  badFeedback30d: number;
  errorsSeen14d: number;
  failedPayments30d: number;
  paying: boolean;
}

export type HealthBand = 'healthy' | 'watch' | 'at_risk';

export interface ScoredHealth {
  uid: string;
  score: number;
  band: HealthBand;
  deductions: HealthDeduction[];
  plan: string | null;
  platform: string | null;
  country: string | null;
  lastCheckAt: string | null;
  checksThisWeek: number;
  baselineWeekly: number;
}

export const HEALTHY_MIN = 80;
export const WATCH_MIN = 60;
/** A usage drop counts only when the baseline is at least this many checks a week. */
export const MIN_BASELINE_WEEKLY = 2;

const LABELS: Record<string, string> = {
  checks_down: 'Checks down',
  inactive_days: 'Inactive',
  new_user_no_check: 'No first check',
  near_word_limit: 'Near word limit',
  bad_feedback: 'Bad feedback',
  errors_seen: 'Errors seen',
  payment_failed: 'Payment failed',
};

const pct = (r: number) => `${Math.round(Math.abs(r) * 100)}%`;
const round1 = (v: number) => Math.round(v * 10) / 10;

export function scoreHealth(f: HealthFeatures): ScoredHealth {
  const deductions: HealthDeduction[] = [];
  const add = (code: string, points: number, detail: string) => deductions.push({ code, label: LABELS[code], points, detail });
  const seasoned = f.tenureDays === null || f.tenureDays >= 14;

  if (seasoned && f.baselineWeekly >= MIN_BASELINE_WEEKLY) {
    const drop = 1 - f.checksThisWeek / f.baselineWeekly;
    const detail = `${f.checksThisWeek} checks this week vs usual ${round1(f.baselineWeekly)}/week (−${pct(drop)})`;
    if (drop >= 0.7) add('checks_down', 30, detail);
    else if (drop >= 0.4) add('checks_down', 15, detail);
  }

  if (f.daysSinceLastCheck !== null && f.daysSinceLastCheck >= 14) {
    add('inactive_days', f.paying ? 25 : 15, `No check for ${f.daysSinceLastCheck} days`);
  } else if (f.daysSinceLastCheck !== null && f.daysSinceLastCheck >= 7) {
    add('inactive_days', f.paying ? 10 : 5, `No check for ${f.daysSinceLastCheck} days`);
  }

  if (!seasoned && f.daysSinceLastCheck === null && f.tenureDays !== null && f.tenureDays >= 2) {
    add('new_user_no_check', 20, `Signed up ${f.tenureDays} days ago, no check yet`);
  }
  if (f.wordShare !== null && f.wordShare >= 0.9) {
    add('near_word_limit', 10, `Used ${pct(f.wordShare)} of the plan's words this period`);
  }
  if (f.badFeedback30d > 0) {
    add('bad_feedback', Math.min(20, 10 * f.badFeedback30d), `${f.badFeedback30d} thumbs-down in 30 days`);
  }
  if (f.errorsSeen14d >= 3) {
    add('errors_seen', Math.min(15, 5 * Math.floor(f.errorsSeen14d / 3)), `${f.errorsSeen14d} errors in 14 days`);
  }
  if (f.failedPayments30d > 0) {
    add('payment_failed', 20, `${f.failedPayments30d} failed payment${f.failedPayments30d > 1 ? 's' : ''} in 30 days`);
  }

  deductions.sort((a, b) => b.points - a.points);
  const score = Math.max(0, 100 - deductions.reduce((s, d) => s + d.points, 0));
  return {
    uid: f.uid,
    score,
    band: bandOf(score),
    deductions,
    plan: f.plan,
    platform: f.platform,
    country: f.country,
    lastCheckAt: f.lastCheckAt,
    checksThisWeek: f.checksThisWeek,
    baselineWeekly: round1(f.baselineWeekly),
  };
}

export function bandOf(score: number): HealthBand {
  return score >= HEALTHY_MIN ? 'healthy' : score >= WATCH_MIN ? 'watch' : 'at_risk';
}
