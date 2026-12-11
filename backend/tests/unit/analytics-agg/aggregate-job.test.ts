/**
 * The hourly aggregation job and its SQL (plan §10 step 12): parameters only, known tables only,
 * recent partitions only, every aggregate independent. A fake BigQuery, never the real one.
 */
import { AGGREGATES, dryRunAggregates, runAggregates } from '../../../src/analytics/agg/aggregate.service';
import { LATEST_USERS_CTE, versionOf } from '../../../src/analytics/agg/sql/common';
import { RETENTION } from '../../../src/analytics/agg/sql/retention.sql';
import { FUNNEL } from '../../../src/analytics/agg/sql/funnel.sql';
import { HEALTH_FEATURES } from '../../../src/analytics/agg/sql/health-features.sql';
import { renderSql, sqlParamNames, Warehouse } from '../../../src/analytics/warehouse/warehouse';
import { SCREEN_SQL } from '../../../src/modules/analytics-admin/screens.router';
import { CFG, fakePort } from '../analytics-jobs/fake-warehouse';

const NOW = new Date('2026-11-27T05:00:00Z');
/** Tables partitioned by day on ts: every read must filter on recent partitions. */
const PARTITIONED = ['{{events}}', '{{feedback}}', '{{check_results}}', '{{safety_requests}}', '{{safety_signins}}'];

describe('aggregation SQL', () => {
  it.each(AGGREGATES.map((d) => [d.name, d] as const))('%s: renders, and its parameters match exactly', (_name, def) => {
    expect(() => renderSql(def.sql, CFG)).not.toThrow();
    expect(def.sql).not.toContain('${');
    const given = [...Object.keys(def.params), 'now', ...(def.mode === 'table' ? ['sql_version'] : [])].sort();
    expect(sqlParamNames(def.sql)).toEqual(given);
  });

  it.each(AGGREGATES.map((d) => [d.name, d] as const))('%s: reads only recent partitions of the big tables', (_name, def) => {
    for (const table of PARTITIONED) {
      const uses = def.sql.split(table).length - 1;
      if (!uses) continue;
      // Each FROM of a partitioned table is followed by a time filter relative to @now.
      for (const part of def.sql.split(table).slice(1)) {
        expect(part.slice(0, 400)).toMatch(/WHERE (e\.)?ts >= TIMESTAMP_SUB\((TIMESTAMP_TRUNC\()?@now/);
      }
    }
    if (def.sql.includes('{{users_daily}}')) expect(def.sql).toMatch(/day >= DATE_SUB\(DATE\(@now\), INTERVAL 3 DAY\)/);
  });

  it('never selects a raw IP or any text column', () => {
    for (const def of AGGREGATES) {
      expect(def.sql).not.toMatch(/\b(input_enc|output_enc|rules_enc|ai_enc|user_agent|input_text|output_text|comment)\b/);
    }
    // The safety layer is read column by column, and the raw `ip` column is not one of them.
    for (const def of AGGREGATES.filter((d) => d.sql.includes('{{safety_requests}}'))) {
      const select = /SELECT ([^]*?)\s+FROM \{\{safety_requests\}\}/.exec(def.sql)![1];
      const columns = select.split(',').map((c) => c.trim());
      expect(columns).not.toContain('ip');
      expect(columns).not.toContain('*');
    }
  });

  it('the screen queries take values only as parameters', () => {
    for (const sql of Object.values(SCREEN_SQL)) {
      expect(() => renderSql(sql, CFG)).not.toThrow();
      expect(sql).not.toContain('${');
    }
  });

  it('consent withdrawn: only the newest users_daily snapshot counts, so an older uid row cannot come back', () => {
    expect(LATEST_USERS_CTE).toMatch(/day = \(SELECT MAX\(day\) FROM \{\{users_daily\}\}/);
    expect(LATEST_USERS_CTE).not.toMatch(/ROW_NUMBER/);
  });

  it('sign-up times come from the account (user_signed_up has no user id); health counts each check once', () => {
    expect(RETENTION.sql).not.toContain("'user_signed_up'");
    expect(RETENTION.sql).toContain('DATE_TRUNC(created_day, ISOWEEK)');
    expect(FUNNEL.sql).toContain('COALESCE(u.created_at, p.signup_event_ts)');
    expect(HEALTH_FEATURES.sql).not.toContain("check_requested");
  });

  it('versions are stamped name@version and unique', () => {
    const versions = AGGREGATES.map(versionOf);
    expect(new Set(versions).size).toBe(versions.length);
    expect(versions).toContain('funnel@1');
  });
});

describe('runAggregates', () => {
  function rowsFor(query: string): Record<string, unknown>[] {
    if (query.includes("'active_users' AS metric")) return [{ day: { value: '2026-11-26' }, metric: 'checks', value: 10 }];
    if (query.includes('tenure_days')) {
      return [
        { uid: 'u1', plan: 'free', platform: 'web', country: 'IN', tenure_days: 60, checks_this_week: 0, baseline_weekly: 10, days_since_last_check: 20, last_check_at: null, word_share: null, bad_feedback_30d: 0, errors_seen_14d: 0, failed_payments_30d: 0, paying: false },
      ];
    }
    if (query.includes('max_per_minute')) {
      return [
        { kind: 'ip', subject: 'h1', requests: 100, max_per_minute: 80, max_chars_per_second: null, accounts: 1, is_datacenter: true, same_text_accounts: null, api_without_app: false, signups_max_hour: null, ip_country: 'US', asn_org: 'AWS', first_seen: null, last_seen: null },
        { kind: 'account', subject: 'u2', requests: 3, max_per_minute: 1, max_chars_per_second: null, accounts: null, is_datacenter: false, same_text_accounts: null, api_without_app: false, signups_max_hour: null, ip_country: null, asn_org: null, last_seen: null },
      ];
    }
    if (query.includes('free_try_limit_hit')) {
      return [{ day: { value: '2026-11-26' }, channel: 'search', source: 'google.com', medium: null, campaign: null, landing: '/tools/grammar', signed_in: false, used_free_try: true, hit_free_try_limit: false, started_signup: false, chose_sign_in: false, sessions: 3 }];
    }
    return [];
  }

  it('writes every table: SQL ones to their destination, scored ones by load, risk into the safety dataset', async () => {
    const { port, calls } = fakePort(rowsFor);
    const result = await runAggregates(new Warehouse(port, CFG), NOW);
    expect(result.ok).toBe(true);
    expect(result.results.map((r) => r.name)).toEqual(AGGREGATES.map((d) => d.name));

    const destinations = calls.query.filter((q) => q.destination).map((q) => q.destination!.table);
    expect(destinations.sort()).toEqual(['agg_after_slow', 'agg_errors', 'agg_funnel', 'agg_retention', 'agg_rules_vs_ai', 'agg_speed', 'agg_usage', 'agg_who_where']);
    for (const q of calls.query) {
      expect(q.params.now).toEqual(NOW);
      expect(q.maximumBytesBilled).toBe('5000000000');
    }

    const loads = Object.fromEntries(calls.load.map((l) => [`${(l.target as { dataset: string }).dataset}.${(l.target as { table: string }).table}`, l.content]));
    expect(Object.keys(loads).sort()).toEqual(['analytics.agg_attention', 'analytics.agg_health', 'analytics.agg_kpis_daily', 'analytics.agg_visit_sources', 'safety.agg_risk']);
    const visits = JSON.parse(loads['analytics.agg_visit_sources'].trim());
    expect(visits).toMatchObject({ day: '2026-11-26', channel: 'search', source: 'google.com', landing: '/tools/grammar', sessions: 3, free_try: 3, sql_version: 'visit_sources@1' });
    const health = JSON.parse(loads['analytics.agg_health'].trim());
    expect(health).toMatchObject({ uid: 'u1', score: 55, band: 'at_risk', plan: 'free', platform: 'web', country: 'IN', sql_version: 'health@1', computed_at: NOW.toISOString() });
    expect(JSON.parse(health.deductions).map((r: { code: string }) => r.code)).toEqual(['checks_down', 'inactive_days']);
    const risk = loads['safety.agg_risk'].trim().split('\n').map((l) => JSON.parse(l));
    expect(risk).toHaveLength(1); // the quiet account is not flagged
    expect(risk[0]).toMatchObject({ kind: 'ip', subject: 'h1', score: 50, is_datacenter: true });
  });

  it('one failing aggregate (a source table not built yet) does not stop the others', async () => {
    const { port } = fakePort(rowsFor);
    (port.query as jest.Mock).mockImplementation(async (req: { query: string }) => {
      if (req.query.includes('check_results')) throw new Error('Not found: Table yigly-checker:analytics.check_results');
      return rowsFor(req.query);
    });
    const result = await runAggregates(new Warehouse(port, CFG), NOW);
    expect(result.ok).toBe(false);
    const failed = result.results.filter((r) => !r.ok);
    expect(failed.map((r) => r.name)).toEqual(['rules_vs_ai']);
    expect(result.results.filter((r) => r.ok)).toHaveLength(AGGREGATES.length - 1);
  });

  it('--only runs just the named aggregates; --dry-run validates without writing', async () => {
    const { port, calls } = fakePort(rowsFor);
    const only = await runAggregates(new Warehouse(port, CFG), NOW, ['funnel']);
    expect(only.results.map((r) => r.name)).toEqual(['funnel']);

    (port.dryRun as jest.Mock).mockResolvedValue(1234);
    const dry = await dryRunAggregates(new Warehouse(port, CFG), NOW);
    expect(dry.every((d) => d.ok && d.bytes === 1234)).toBe(true);
    expect(calls.load).toHaveLength(0);
  });
});
