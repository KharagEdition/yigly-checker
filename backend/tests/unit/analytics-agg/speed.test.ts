/**
 * Speed and after-slow screens (Analytics/docs/SPEED-DASHBOARD.md): the SQL's shape (classes,
 * thresholds, no ids or text in the output), the shaping of agg_speed / agg_after_slow rows into the
 * contract, and the two routes. Fake BigQuery and fake sign-in; nothing reaches Google.
 */
import express, { type NextFunction, type Request, type Response } from 'express';
import request from 'supertest';
import { afterSlowFrom, DAILY_TOP_KEYS, speedFrom, statsOf } from '../../../src/analytics/agg/speed';
import { SPEED, SPEED_METRICS } from '../../../src/analytics/agg/sql/speed.sql';
import { AFTER_SLOW, AUTO_EVENTS, RETRY_WINDOW_S, SESSION_GAP_S, SLOW_MS, VERY_SLOW_MS } from '../../../src/analytics/agg/sql/after-slow.sql';
import { createScreensRouter, SCREEN_SQL } from '../../../src/modules/analytics-admin/screens.router';
import { errorMiddleware } from '../../../src/middleware/error.middleware';
import { Warehouse } from '../../../src/analytics/warehouse/warehouse';
import { CLIENT_EVENTS } from '../../../src/analytics/event-names';
import { ERROR_EVENTS } from '../../../src/analytics/agg/sql/common';
import { CFG, fakePort } from '../analytics-jobs/fake-warehouse';

const NOW = new Date('2026-12-10T06:00:00Z');
const stamp = { computed_at: { value: '2026-12-10T05:00:00.000Z' }, sql_version: 'speed@1' };

/** The columns SPEED_METRICS names, in order. */
const metricColumns = [...SPEED_METRICS.matchAll(/ AS ([a-z0-9_]+)/g)].map((m) => m[1]);

function speedRow(kind: string, extra: Record<string, unknown>, n = 10) {
  return {
    kind, window_days: null, day: null, dim: 'all', val: '*', val2: null, hour: null, dow: null,
    n, answered: n - 2, failed: 1, abandoned: 1, refused: 0, le_1s: 3, le_3s: 6, le_10s: 8,
    p50_ms: 1800, p90_ms: 4200, p95_ms: 6000, p99_ms: 12000, wait_p50_ms: 1900, wait_p90_ms: 5000, wait_p99_ms: 20000,
    ai_p50_ms: 1500, ai_p95_ms: 5000, first_n: 0, first_p50_ms: null, first_p95_ms: null,
    chain_n: 0, hedge_fired: 0, hedge_won: 0, fell_back: 0, chain_failed: 0, rules_fallback: 1, cache_hits: 2, auto_retries: 0,
    stream_known: 0, streamed: 0, chunked: 0, chunks: 0, chunk_hits: 0, ttfc_n: 0, ttfc_p50_ms: null, ttfc_p95_ms: null,
    ...stamp, ...extra,
  };
}

describe('speed SQL', () => {
  it('every row carries the same metrics, and statsOf reads each of them', () => {
    const branches = SPEED.sql.split('UNION ALL');
    expect(branches).toHaveLength(4);
    for (const b of branches) expect(b).toContain('COUNT(*) AS n,');
    const read = Object.keys(statsOf(speedRow('window', {})));
    expect(read).toHaveLength(metricColumns.length);
  });

  it('leaves out rules-only /quick requests, and keeps refusals out of the percentiles', () => {
    expect(SPEED.sql).toContain("event = 'api_request'");
    expect(SPEED.sql).toContain("NOT IFNULL(ENDS_WITH(JSON_VALUE(props, '$.path'), '/quick'), FALSE)");
    expect(SPEED.sql).toContain('IF(status < 400, latency_ms, NULL) AS ans_ms');
    expect(SPEED.sql).toContain('IF(status < 400 OR status >= 500 OR status = 499, latency_ms, NULL) AS wait_ms');
  });

  it('a fair-use rules answer (no model tried) is not an AI failure in either aggregate', () => {
    const notFailed = "IF(IFNULL(JSON_VALUE(props, '$.fair_use') = 'true', FALSE), NULL, JSON_VALUE(props, '$.fallback')) AS fallback";
    expect(SPEED.sql).toContain(notFailed);
    expect(AFTER_SLOW.sql).toContain(notFailed);
  });

  it('the daily series has every breakdown the screen accepts as ?by=', () => {
    const daily = SPEED.sql.split('UNION ALL')[0];
    expect(daily).not.toMatch(/dim\s*!=|dim\s+NOT IN|dim\s+IN/);
    expect(SPEED.sql).toContain("STRUCT('first_model', a.first_model, a.first_provider)");
  });

  it('percentiles never fail on an empty group (SAFE_OFFSET)', () => {
    expect(SPEED.sql).not.toMatch(/\[OFFSET\(/);
    expect(AFTER_SLOW.sql).not.toMatch(/\[OFFSET\(/);
  });

  it('reads the later steps\' fields by their recorded names', () => {
    for (const field of ['hedge_fired', 'hedge_won', 'first_model', 'first_provider', 'first_attempt_ms', 'answered_model', 'answered_provider',
      'chunk_count', 'chunk_cache_hits', 'time_to_first_chunk_ms', 'streamed', 'auto_retry', 'detected_language', 'length_bucket']) {
      expect(SPEED.sql).toContain(`'$.${field}'`);
    }
  });

  it('no user id, IP or text reaches the output', () => {
    for (const def of [SPEED, AFTER_SLOW]) {
      // The output columns: each top-level SELECT list, with people counted (never listed) removed.
      const branches = def.sql.slice(def.sql.lastIndexOf('\n)\nSELECT')).split('UNION ALL');
      for (const b of branches) {
        const columns = /SELECT([^]*?)\nFROM /.exec(b)![1]
          .replace('COUNT(DISTINCT user_id)', 'people')
          .replace('COUNTIF(r.user_id IS NOT NULL)', 'people');
        expect(columns).not.toMatch(/user_id|anon_id|ip_hash|\bip\b|text|props/);
      }
    }
    expect(AFTER_SLOW.sql).toContain('COUNT(DISTINCT user_id) AS users');
  });
});

describe('after-slow SQL', () => {
  it('uses the documented thresholds', () => {
    expect(AFTER_SLOW.params).toMatchObject({ slow_ms: SLOW_MS, very_slow_ms: VERY_SLOW_MS, retry_window_s: RETRY_WINDOW_S, session_gap_s: SESSION_GAP_S });
    expect(SLOW_MS).toBe(3000);
    expect(VERY_SLOW_MS).toBe(10_000);
  });

  it('classifies the app\'s own repeat before a person\'s re-run, and skips answers whose next step cannot be known yet', () => {
    const appRetry = AFTER_SLOW.sql.indexOf("THEN 'app_retry'");
    const rerun = AFTER_SLOW.sql.indexOf("THEN 'rerun'");
    expect(appRetry).toBeGreaterThan(0);
    expect(rerun).toBeGreaterThan(appRetry);
    expect(AFTER_SLOW.sql).toContain('ts < TIMESTAMP_SUB(@now, INTERVAL @session_gap_s SECOND)');
  });

  it('a re-run is the same task on a text of the same length, started after the answer ended', () => {
    // The apps check by themselves while people type and split long texts: those change the text.
    expect(AFTER_SLOW.sql).toMatch(/next_ai\.task = task AND next_ai\.text_chars = text_chars\s+AND TIMESTAMP_DIFF\(next_ai\.start_ts, ts, SECOND\) BETWEEN 0 AND @retry_window_s THEN 'rerun'/);
    expect(AFTER_SLOW.sql).toMatch(/next_ai\.task IS DISTINCT FROM task\s+AND TIMESTAMP_DIFF\(next_ai\.start_ts, ts, SECOND\) BETWEEN 0 AND @retry_window_s THEN 'other_task'/);
  });

  it('kept_using needs something the person did: not the app\'s own report of the answer, not a server side event', () => {
    expect(AUTO_EVENTS).toEqual(expect.arrayContaining(['suggestion_shown', 'error_shown', 'client_error', 'feedback_prompt_shown', 'assistant_pill_shown']));
    // Every listed event is a real client event name (or one of the error events the errors screen reads).
    for (const e of AUTO_EVENTS) expect([...CLIENT_EVENTS, ...ERROR_EVENTS]).toContain(e);
    expect(AFTER_SLOW.params.auto_events).toBe(AUTO_EVENTS);
    expect(AFTER_SLOW.sql).toContain("event = 'api_request' OR (source = 'client' AND event NOT IN UNNEST(@auto_events)) AS is_activity");
    expect(AFTER_SLOW.sql).toContain('FIRST_VALUE(IF(is_activity, ts, NULL) IGNORE NULLS)');
    expect(AFTER_SLOW.sql).not.toContain('LEAD(ts)');
    // Same-millisecond events are ordered the same way on every run.
    expect(AFTER_SLOW.sql.match(/ORDER BY ts, event ROWS BETWEEN 1 FOLLOWING/g)).toHaveLength(2);
  });

  it('come-back compares the period before the last week with the last week', () => {
    expect(AFTER_SLOW.sql).toContain('ts < TIMESTAMP_SUB(@now, INTERVAL @return_days DAY)');
    expect(AFTER_SLOW.sql).toMatch(/recent AS \(\s+SELECT DISTINCT user_id\s+FROM acts\s+WHERE ts >= TIMESTAMP_SUB\(@now, INTERVAL @return_days DAY\)/);
  });
});

describe('speedFrom', () => {
  const rows = [
    speedRow('daily', { day: { value: '2026-12-09' } }),
    speedRow('daily', { day: { value: '2026-11-01' } }), // older than the 7-day window
    ...Array.from({ length: DAILY_TOP_KEYS + 2 }, (_, i) => speedRow('daily', { day: { value: '2026-12-09' }, dim: 'task', val: `t${i}` }, 100 - i)),
    speedRow('daily', { day: { value: '2026-12-09' }, dim: 'language', val: 'bo' }), // another breakdown: not asked for
    speedRow('window', { window_days: 7 }),
    speedRow('window', { window_days: 7, dim: 'model', val: 'gemini-2.5-flash', val2: 'google' }, 50),
    speedRow('window', { window_days: 28 }),
    speedRow('window', { window_days: 7, dim: 'bogus' }),
    speedRow('hour', { window_days: 7, hour: 13 }),
    speedRow('hour', { window_days: 7, hour: 2 }),
    speedRow('dow_hour', { window_days: 7, dow: 2, hour: 9 }),
    speedRow('dow_hour', { window_days: 7, dow: 9, hour: 9 }),
  ];

  it('keeps the window, the asked breakdown\'s busiest keys, and maps every metric', () => {
    const { data, meta } = speedFrom(rows, 7, 'task', NOW);
    expect(meta).toMatchObject({ source: 'agg_speed', sqlVersion: 'speed@1', stale: false });
    expect(data.by).toBe('task');
    expect(data.daily.filter((d) => d.dim === 'all')).toHaveLength(1);
    const tasks = data.daily.filter((d) => d.dim === 'task');
    expect(tasks).toHaveLength(DAILY_TOP_KEYS);
    expect(tasks.map((t) => t.key)).not.toContain(`t${DAILY_TOP_KEYS + 1}`);
    expect(data.daily.some((d) => d.dim === 'language')).toBe(false);

    expect(data.groups.map((g) => [g.dim, g.key, g.provider])).toEqual([['model', 'gemini-2.5-flash', 'google'], ['all', '*', null]]);
    expect(data.groups[1]).toMatchObject({ requests: 10, answered: 8, within1s: 3, within3s: 6, within10s: 8, p50Ms: 1800, p99Ms: 12000, waitP99Ms: 20000, rulesFallback: 1, firstAttemptP50Ms: null });
    expect(data.hourly.map((h) => h.hour)).toEqual([2, 13]);
    expect(data.weekHour).toEqual([{ dow: 2, hour: 9, requests: 10, p50Ms: 1800, p95Ms: 6000, abandoned: 1 }]);
  });

  it('no rows: empty lists, "not computed yet" meta', () => {
    const { data, meta } = speedFrom([], 28, 'all', NOW);
    expect(data).toEqual({ by: 'all', daily: [], groups: [], hourly: [], weekHour: [] });
    expect(meta.computedAt).toBeNull();
  });
});

describe('afterSlowFrom', () => {
  const next = (outcome: string, action: string, n: number, extra: Record<string, unknown> = {}) => ({
    kind: 'next', window_days: 28, dim: 'all', val: '*', outcome, next_action: action, bucket: null, n, users: 1, returned: 0, ...stamp, ...extra,
  });
  const back = (bucket: string, users: number, returned: number) => ({
    kind: 'come_back', window_days: 28, dim: 'all', val: '*', outcome: null, next_action: null, bucket, n: users * 3, users, returned, ...stamp,
  });

  it('maps next actions and come-back buckets, drops unknown codes and other windows', () => {
    const { data, meta } = afterSlowFrom(
      [next('slow', 'rerun', 5), next('fast', 'left', 9), next('weird', 'left', 1), next('fast', 'rerun', 2, { window_days: 7 }), back('most', 4, 1), back('none', 10, 8), back('???', 1, 1)],
      28,
      NOW,
    );
    expect(meta.source).toBe('agg_after_slow');
    expect(data.thresholds).toEqual({ slowMs: 3000, verySlowMs: 10_000, retryWindowS: 60, sessionGapS: 1800, returnDays: 7 });
    expect(data.next).toEqual([
      { dim: 'all', key: '*', outcome: 'fast', action: 'left', answers: 9, users: 1 },
      { dim: 'all', key: '*', outcome: 'slow', action: 'rerun', answers: 5, users: 1 },
    ]);
    expect(data.comeBack).toEqual([
      { bucket: 'none', users: 10, returned: 8, answers: 30 },
      { bucket: 'most', users: 4, returned: 1, answers: 12 },
    ]);
  });
});

describe('speed routes', () => {
  function appWith(port = fakePort(() => [stamp]).port) {
    const app = express();
    app.use((req: Request, _res: Response, next: NextFunction) => {
      req.staff = { uid: 's1', email: null, role: 'analyst' };
      next();
    });
    app.use(createScreensRouter({ getWarehouse: () => new Warehouse(port, CFG), isBlocked: async () => false, clock: () => NOW }));
    app.use(errorMiddleware);
    return app;
  }

  it('/speed sends days and the breakdown as parameters (default: by task)', async () => {
    const { port, calls } = fakePort(() => [stamp]);
    const res = await request(appWith(port)).get('/speed?days=7');
    expect(res.status).toBe(200);
    expect(res.body.data.meta).toMatchObject({ sqlVersion: 'speed@1', source: 'agg_speed' });
    expect(calls.query[0].params).toEqual({ now: NOW, days: 7, by: 'task' });
    expect(calls.query[0].query).toBe(SCREEN_SQL.speed.replace('{{agg_speed}}', '`yigly-checker.analytics.agg_speed`'));
  });

  it('/speed refuses an unknown breakdown, window or parameter (422)', async () => {
    const app = appWith();
    expect((await request(app).get('/speed?by=user_id')).status).toBe(422);
    expect((await request(app).get('/speed?days=30')).status).toBe(422);
    expect((await request(app).get('/speed?task=grammar')).status).toBe(422);
  });

  it('/after-slow answers { meta, data } for the window', async () => {
    const { port, calls } = fakePort(() => [stamp]);
    const res = await request(appWith(port)).get('/after-slow?days=90');
    expect(res.status).toBe(200);
    expect(res.body.data.data.thresholds.slowMs).toBe(3000);
    expect(calls.query[0].params).toEqual({ days: 90 });
    expect((await request(appWith()).get('/after-slow?days=1')).status).toBe(422);
  });
});
