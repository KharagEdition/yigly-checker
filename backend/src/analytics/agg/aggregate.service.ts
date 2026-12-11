/**
 * The hourly aggregation job (jobs/analytics-aggregate.ts, plan §6, §10 step 12): runs each
 * versioned SQL in sql/, writes the agg_* tables the dashboard API reads, and post-processes
 * the 'rows' ones (health score, risk flags, attention list) in pure TypeScript.
 *
 * Aggregates run one by one and independently: one failing (e.g. a source table that a later
 * plan step creates) is reported and the rest still run. Re-running replaces every table.
 */
import type { TableField } from '@google-cloud/bigquery';
import type { ParamValue, Warehouse } from '../warehouse/warehouse';
import { buildAttention, type KpiDay, type Metric } from './attention';
import { scoreHealth, type HealthFeatures } from './health';
import { scoreRisk, type RiskMetrics } from './risk';
import { versionOf, type AggDefinition } from './sql/common';
import { plain } from './screens';
import { KPIS_DAILY } from './sql/kpis-daily.sql';
import { FUNNEL } from './sql/funnel.sql';
import { RETENTION } from './sql/retention.sql';
import { HEALTH_FEATURES } from './sql/health-features.sql';
import { RULES_VS_AI } from './sql/rules-vs-ai.sql';
import { WHO_WHERE } from './sql/who-where.sql';
import { RISK_METRICS } from './sql/risk-metrics.sql';
import { USAGE } from './sql/usage.sql';
import { ERRORS } from './sql/errors.sql';
import { VISIT_SOURCES } from './sql/visit-sources.sql';
import { buildVisitRows, VISIT_SOURCES_SCHEMA } from './visit-sources';
import { SPEED } from './sql/speed.sql';
import { AFTER_SLOW } from './sql/after-slow.sql';

export const AGGREGATES: AggDefinition[] = [KPIS_DAILY, FUNNEL, RETENTION, HEALTH_FEATURES, RULES_VS_AI, WHO_WHERE, RISK_METRICS, USAGE, ERRORS, VISIT_SOURCES, SPEED, AFTER_SLOW];

// ─── Tables written from TypeScript ───────────────────────────────────────────

const STAMP: TableField[] = [
  { name: 'computed_at', type: 'TIMESTAMP', mode: 'REQUIRED' },
  { name: 'sql_version', type: 'STRING', mode: 'REQUIRED' },
];

export const KPIS_SCHEMA: TableField[] = [
  { name: 'day', type: 'DATE', mode: 'REQUIRED' },
  { name: 'metric', type: 'STRING', mode: 'REQUIRED' },
  { name: 'value', type: 'FLOAT64', mode: 'REQUIRED' },
  ...STAMP,
];

export const ATTENTION_SCHEMA: TableField[] = [
  { name: 'id', type: 'STRING', mode: 'REQUIRED' },
  { name: 'item', type: 'JSON', mode: 'REQUIRED', description: 'AttentionItem (modules/analytics-admin/contract.ts)' },
  { name: 'rank', type: 'INT64', mode: 'REQUIRED' },
  ...STAMP,
];

export const HEALTH_SCHEMA: TableField[] = [
  { name: 'uid', type: 'STRING', mode: 'REQUIRED' },
  { name: 'score', type: 'INT64', mode: 'REQUIRED' },
  { name: 'band', type: 'STRING', mode: 'REQUIRED' },
  { name: 'plan', type: 'STRING' },
  { name: 'platform', type: 'STRING', description: 'Sign-up platform' },
  { name: 'country', type: 'STRING', description: 'Stated country' },
  { name: 'last_check_at', type: 'TIMESTAMP' },
  { name: 'checks_this_week', type: 'INT64' },
  { name: 'baseline_weekly', type: 'FLOAT64' },
  { name: 'deductions', type: 'JSON', description: 'HealthDeduction[] (contract.ts)' },
  ...STAMP,
];

export const RISK_SCHEMA: TableField[] = [
  { name: 'kind', type: 'STRING', mode: 'REQUIRED' },
  { name: 'subject', type: 'STRING', mode: 'REQUIRED', description: 'IP hash or uid' },
  { name: 'score', type: 'INT64', mode: 'REQUIRED' },
  { name: 'flags', type: 'JSON', description: 'FiredRule[] (agg/risk.ts)' },
  { name: 'ip_country', type: 'STRING' },
  { name: 'asn_org', type: 'STRING' },
  { name: 'is_datacenter', type: 'BOOL' },
  { name: 'requests', type: 'INT64' },
  { name: 'accounts', type: 'INT64' },
  { name: 'first_seen', type: 'TIMESTAMP' },
  { name: 'last_seen', type: 'TIMESTAMP' },
  ...STAMP,
];

// ─── Row conversion (BigQuery → pure inputs) ──────────────────────────────────

const num = (v: unknown): number => Number(plain(v) ?? 0) || 0;
const numOrNull = (v: unknown): number | null => (plain(v) === null ? null : Number(plain(v)));
const str = (v: unknown): string | null => (plain(v) === null ? null : String(plain(v)));
const iso = (v: unknown): string | null => {
  const s = str(v);
  if (!s) return null;
  const d = new Date(s.includes('T') || s.includes(' ') ? s.replace(' ', 'T') : `${s}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

export function toKpiDay(r: Record<string, unknown>): KpiDay {
  return { day: String(plain(r.day)).slice(0, 10), metric: String(plain(r.metric)) as Metric, value: num(r.value) };
}

export function toHealthFeatures(r: Record<string, unknown>): HealthFeatures {
  return {
    uid: String(plain(r.uid)),
    plan: str(r.plan),
    platform: str(r.platform),
    country: str(r.country),
    tenureDays: numOrNull(r.tenure_days),
    checksThisWeek: num(r.checks_this_week),
    baselineWeekly: num(r.baseline_weekly),
    daysSinceLastCheck: numOrNull(r.days_since_last_check),
    lastCheckAt: iso(r.last_check_at),
    wordShare: numOrNull(r.word_share),
    badFeedback30d: num(r.bad_feedback_30d),
    errorsSeen14d: num(r.errors_seen_14d),
    failedPayments30d: num(r.failed_payments_30d),
    paying: plain(r.paying) === true,
  };
}

export function toRiskMetrics(r: Record<string, unknown>): RiskMetrics {
  return {
    kind: plain(r.kind) === 'ip' ? 'ip' : 'account',
    subject: String(plain(r.subject)),
    requests: num(r.requests),
    maxPerMinute: num(r.max_per_minute),
    maxCharsPerSecond: numOrNull(r.max_chars_per_second),
    accounts: numOrNull(r.accounts),
    isDatacenter: plain(r.is_datacenter) === true,
    sameTextAccounts: numOrNull(r.same_text_accounts),
    apiWithoutApp: plain(r.api_without_app) === true,
    signupsMaxHour: numOrNull(r.signups_max_hour),
    ipCountry: str(r.ip_country),
    asnOrg: str(r.asn_org),
    firstSeen: iso(r.first_seen),
    lastSeen: iso(r.last_seen),
  };
}

// ─── Run ──────────────────────────────────────────────────────────────────────

export interface AggRunResult {
  name: string;
  version: string;
  ok: boolean;
  rows?: number;
  error?: string;
  ms: number;
}

/** @now for every query; @sql_version only for 'table' ones (the others are stamped in TypeScript). */
export function paramsFor(def: AggDefinition, now: Date): Record<string, ParamValue> {
  return { ...def.params, now, ...(def.mode === 'table' ? { sql_version: versionOf(def) } : {}) };
}

async function runOne(w: Warehouse, def: AggDefinition, now: Date): Promise<number | undefined> {
  const version = versionOf(def);
  const params = paramsFor(def, now);
  const stamp = { computed_at: now.toISOString(), sql_version: version };

  if (def.mode === 'table') {
    await w.query({ sql: def.sql, params, types: def.types, destinationTable: def.table });
    return undefined;
  }

  const rows = await w.query<Record<string, unknown>>({ sql: def.sql, params, types: def.types });
  if (def === KPIS_DAILY) {
    const days = rows.map(toKpiDay);
    await w.replaceTable('agg_kpis_daily', KPIS_SCHEMA, days.map((d) => ({ ...d, ...stamp })));
    const today = now.toISOString().slice(0, 10);
    const items = buildAttention(days, today);
    await w.replaceTable(
      'agg_attention',
      ATTENTION_SCHEMA,
      items.map((item, rank) => ({ id: item.id, item: JSON.stringify(item), rank, ...stamp })),
    );
    return days.length;
  }
  if (def === HEALTH_FEATURES) {
    const scored = rows.map((r) => scoreHealth(toHealthFeatures(r)));
    await w.replaceTable(
      'agg_health',
      HEALTH_SCHEMA,
      scored.map((h) => ({
        uid: h.uid,
        score: h.score,
        band: h.band,
        plan: h.plan,
        platform: h.platform,
        country: h.country,
        last_check_at: h.lastCheckAt,
        checks_this_week: h.checksThisWeek,
        baseline_weekly: h.baselineWeekly,
        deductions: JSON.stringify(h.deductions),
        ...stamp,
      })),
    );
    return scored.length;
  }
  if (def === RISK_METRICS) {
    const flagged = rows.map((r) => scoreRisk(toRiskMetrics(r))).filter((s): s is NonNullable<typeof s> => s !== null);
    await w.replaceTable(
      'agg_risk',
      RISK_SCHEMA,
      flagged.map((s) => ({
        kind: s.kind,
        subject: s.subject,
        score: s.score,
        flags: JSON.stringify(s.flags),
        ip_country: s.ipCountry,
        asn_org: s.asnOrg,
        is_datacenter: s.isDatacenter,
        requests: s.requests,
        accounts: s.accounts,
        first_seen: s.firstSeen,
        last_seen: s.lastSeen,
        ...stamp,
      })),
      { dataset: 'safety' },
    );
    return flagged.length;
  }
  if (def === VISIT_SOURCES) {
    const visits = buildVisitRows(rows);
    await w.replaceTable('agg_visit_sources', VISIT_SOURCES_SCHEMA, visits.map((v) => ({ ...v, ...stamp })));
    return visits.length;
  }
  throw new Error(`No post-processing for ${def.name}`);
}

export async function runAggregates(w: Warehouse, now = new Date(), only?: string[]): Promise<{ ok: boolean; results: AggRunResult[] }> {
  const results: AggRunResult[] = [];
  for (const def of AGGREGATES.filter((d) => !only?.length || only.includes(d.name))) {
    const started = Date.now();
    try {
      const rows = await runOne(w, def, now);
      results.push({ name: def.name, version: versionOf(def), ok: true, rows, ms: Date.now() - started });
    } catch (err) {
      results.push({ name: def.name, version: versionOf(def), ok: false, error: (err as Error).message.slice(0, 500), ms: Date.now() - started });
    }
  }
  return { ok: results.every((r) => r.ok), results };
}

/**
 * Dry run: BigQuery validates every query and says how many bytes it would bill, without running
 * it or writing anything (free). For the owner to check the SQL after deploy:
 *   node dist/jobs/analytics-aggregate.js --dry-run
 */
export async function dryRunAggregates(w: Warehouse, now = new Date()): Promise<Array<{ name: string; ok: boolean; bytes?: number; error?: string }>> {
  const out: Array<{ name: string; ok: boolean; bytes?: number; error?: string }> = [];
  for (const def of AGGREGATES) {
    try {
      const bytes = await w.dryRun({ sql: def.sql, params: paramsFor(def, now), types: def.types });
      out.push({ name: def.name, ok: true, bytes });
    } catch (err) {
      out.push({ name: def.name, ok: false, error: (err as Error).message.slice(0, 500) });
    }
  }
  return out;
}
