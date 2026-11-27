/**
 * Dashboard screens: the shaping of agg_* rows into the contract (contract.ts), and the routes
 * (staff only, filters checked and sent as parameters, bots for owner/admin, meta on every answer).
 * Fake BigQuery and fake sign-in.
 */
import express, { type NextFunction, type Request, type Response } from 'express';
import request from 'supertest';
import {
  botsFrom,
  errorsFrom,
  funnelFrom,
  meta,
  paymentsFrom,
  retentionFrom,
  rulesVsAiFrom,
  usageFrom,
  whoWhereFrom,
} from '../../../src/analytics/agg/screens';
import { CACHE_MAX_ENTRIES, createScreensRouter, estimateCostUsd, SCREEN_SQL } from '../../../src/modules/analytics-admin/screens.router';
import { errorMiddleware } from '../../../src/middleware/error.middleware';
import { env } from '../../../src/config/env';
import { Warehouse } from '../../../src/analytics/warehouse/warehouse';
import { CFG, fakePort } from '../analytics-jobs/fake-warehouse';

const NOW = new Date('2026-11-27T06:00:00Z');
const stamp = { computed_at: { value: '2026-11-27T05:00:00.000Z' }, sql_version: 'x@1' };

describe('meta', () => {
  it('newest computed_at, its version, the window, stale after 3 h; empty = null and stale', () => {
    expect(meta([stamp], NOW, 'agg_funnel', 7)).toEqual({
      computedAt: '2026-11-27T05:00:00.000Z',
      stale: false,
      sqlVersion: 'x@1',
      window: { from: '2026-11-20T05:00:00.000Z', to: '2026-11-27T05:00:00.000Z' },
      source: 'agg_funnel',
    });
    expect(meta([{ computed_at: '2026-11-27 01:00:00 UTC', sql_version: 'y@2' }], NOW, 's', 7)).toMatchObject({ stale: true, sqlVersion: 'y@2' });
    expect(meta([], NOW, 's', 7)).toMatchObject({ computedAt: null, stale: true, sqlVersion: null });
  });
});

describe('funnel', () => {
  const row = (week: string, platform: string, country: string, visit: number, signup: number) => ({
    week: { value: week }, platform, country, heard_from: 'friend', utm_source: null, visit, signup_started: signup, signed_up: signup,
    first_check: 0, first_accept: 0, active_d2_7: 0, paywall_viewed: 0, purchase_completed: 0, ...stamp,
  });
  const rows = [row('2026-11-16', 'web', 'IN', 600, 60), row('2026-11-23', 'web', 'US', 400, 40), row('2026-11-23', 'android', 'IN', 500, 150)];

  it('sums people per step with labels, counts only', () => {
    const { data, meta: m } = funnelFrom(rows, {}, 28, NOW);
    expect(data.steps[0]).toEqual({ id: 'visit', label: 'Visited', users: 1500 });
    expect(data.steps[1].users).toBe(250);
    expect(data.steps.map((s) => s.id)).toContain('active_d2_7');
    expect(data.experiments).toEqual([]);
    expect(m.source).toBe('agg_funnel');
  });

  it('filters by platform, country, source and week; options come from all rows', () => {
    expect(funnelFrom(rows, { platform: 'web' }, 28, NOW).data.steps[0].users).toBe(1000);
    expect(funnelFrom(rows, { country: 'IN', week: '2026-11-23' }, 28, NOW).data.steps[0].users).toBe(500);
    expect(funnelFrom(rows, { source: 'friend' }, 28, NOW).data.steps[0].users).toBe(1500);
    const { options } = funnelFrom(rows, { platform: 'web' }, 28, NOW).data;
    expect(options).toEqual({ platforms: ['android', 'web'], countries: ['IN', 'US'], sources: ['friend'], weeks: ['2026-11-16', '2026-11-23'] });
  });
});

describe('retention', () => {
  it('sizes counted once, active[i] = week i+1, only weeks that have started', () => {
    const rows = [];
    for (const platform of ['web', 'android']) {
      for (let o = 0; o <= 12; o++) {
        rows.push({ cohort_week: { value: '2026-11-09' }, platform, country: 'IN', source: null, size: 10, week_offset: o, active: o === 0 ? 9 : o === 1 ? 4 : o === 2 ? 2 : 0, ...stamp });
      }
    }
    const [c] = retentionFrom(rows, {}, NOW).data.cohorts;
    expect(c).toEqual({ week: '2026-11-09', size: 20, active: [8, 4] }); // week 3 starts 30 Nov
    expect(retentionFrom(rows, { platform: 'web' }, NOW).data.cohorts[0].size).toBe(10);
  });
});

describe('rules vs AI', () => {
  it('per language with accept rates, per rule with shown/accepted, misses', () => {
    const { data } = rulesVsAiFrom(
      [
        { kind: 'language', day: '2026-11-25', language: 'bo', checks: 10, both_n: 6, rules_only: 2, ai_only: 5, ...stamp },
        { kind: 'language', day: '2026-11-26', language: 'bo', checks: 10, both_n: 2, rules_only: 2, ai_only: 1, ...stamp },
        { kind: 'rule', day: '2026-11-26', language: 'bo', rule_id: 'tsheg', error_type: 'punctuation', both_n: 1, rules_only: 3, ai_only: 0, ...stamp },
        { kind: 'miss', day: '2026-11-26', language: 'bo', error_type: 'spelling', ai_only: 4, ...stamp },
        { kind: 'accept', day: '2026-11-26', language: 'bo', source: 'rules', rule_id: 'tsheg', shown: 10, accepted: 7, ...stamp },
        { kind: 'accept', day: '2026-11-26', language: 'bo', source: 'ai', rule_id: null, shown: 4, accepted: 1, ...stamp },
      ],
      28,
      NOW,
    );
    expect(data.languages).toEqual([{ language: 'bo', checks: 20, both: 8, rulesOnly: 4, aiOnly: 6, acceptRules: 0.7, acceptAi: 0.25 }]);
    expect(data.rules).toEqual([{ language: 'bo', ruleId: 'tsheg', errorType: 'punctuation', both: 1, rulesOnly: 3, shown: 10, accepted: 7 }]);
    expect(data.misses).toEqual([{ language: 'bo', errorType: 'spelling', aiOnly: 4 }]);
  });
});

describe('who and where', () => {
  it('demographics grouped per dimension, latency as 24 hourly medians per country', () => {
    const { data } = whoWhereFrom(
      [
        { kind: 'country', stated: 'IN', ip: 'US', users: 3, ...stamp },
        { kind: 'demographic', dimension: 'gender', dim_value: 'female', users: 5, ...stamp },
        { kind: 'demographic', dimension: 'gender', dim_value: null, users: 2, ...stamp },
        { kind: 'latency', ip: 'IN', hour: 14, requests: 30, p50_ms: 900, p95_ms: 2000, ...stamp },
        { kind: 'latency', ip: 'IN', hour: 2, requests: 10, p50_ms: 700, p95_ms: 1200, ...stamp },
      ],
      28,
      NOW,
    );
    expect(data.statedVsIp).toEqual([{ stated: 'IN', ip: 'US', users: 3 }]);
    expect(data.demographics.find((d) => d.dimension === 'gender')!.buckets).toEqual([
      { label: 'female', users: 5 },
      { label: 'not given', users: 2 },
    ]);
    expect(data.latency[0].requests).toBe(40);
    expect(data.latency[0].p50ByHour).toHaveLength(24);
    expect(data.latency[0].p50ByHour[14]).toBe(900);
    expect(data.latency[0].p50ByHour[0]).toBeNull();
  });
});

describe('bots', () => {
  it('one flag per fired rule, IP subjects by hash, blocked accounts marked', () => {
    const flags = JSON.stringify([
      { rule: 'requests_per_minute', label: 'Too many requests', value: 80, threshold: 30, detail: '80 requests in one minute (limit 30)' },
      { rule: 'datacenter_ip', label: 'Data-centre network', value: 1, threshold: 1, detail: 'Data-centre network' },
    ]);
    const { data, meta: m } = botsFrom(
      [
        { kind: 'ip', subject: 'abcdef0123456789', score: 50, flags, ip_country: 'US', asn_org: 'AWS', is_datacenter: true, requests: 100, accounts: 2, first_seen: '2026-11-26T08:00:00Z', last_seen: '2026-11-27T04:00:00Z', ...stamp },
        { kind: 'account', subject: 'u2', score: 20, flags: JSON.stringify([{ rule: 'api_without_app', label: 'API without an app', value: 1, threshold: 1, detail: 'x' }]), requests: 9, accounts: 1, ...stamp },
      ],
      (kind, id) => kind === 'account' && id === 'u2',
      NOW,
    );
    expect(data.flags).toHaveLength(3);
    expect(data.flags[0]).toMatchObject({
      rule: 'requests_per_minute',
      score: 50,
      blocked: false,
      subject: { kind: 'ip', id: 'abcdef0123456789', label: 'IP abcdef01… (US, AWS)', isDatacenter: true },
      firstSeen: '2026-11-26T08:00:00.000Z',
    });
    expect(data.flags[2]).toMatchObject({ subject: { kind: 'account', id: 'u2' }, blocked: true });
    expect(m.source).toBe('safety.agg_risk');
  });
});

describe('usage, payments, errors', () => {
  it('usage: words and checks per day, cost per day and plan from the price list, near-limit users', () => {
    expect(estimateCostUsd('gpt-4o-mini', 1_000_000)).toBe(0.75);
    expect(estimateCostUsd('unknown-model', 1_000_000)).toBeNull();
    const { data } = usageFrom(
      [
        { kind: 'day', day: '2026-11-26', tier: 'paid', feature: 'grammar', platform: null, requests: 5, checks: 5, users: 2, chars: 900, words: 150, ...stamp },
        { kind: 'model', day: '2026-11-26', tier: 'paid', model: 'gpt-4o-mini', provider: 'openai', requests: 5, tokens: 1_000_000, ...stamp },
        { kind: 'plan_users', window_days: 28, tier: 'paid', users: 2, ...stamp },
        { kind: 'heavy', uid: 'u1', tier: 'starter', words_period: 190_000, word_limit: 200_000, share: 0.95, ...stamp },
        { kind: 'day', day: '2026-09-01', tier: 'free', feature: 'tone', platform: 'web', requests: 9, checks: 0, users: 1, chars: 0, words: 99, ...stamp },
      ],
      28,
      estimateCostUsd,
      NOW,
    );
    expect(data.daily).toEqual([{ day: '2026-11-26', words: 150, checks: 5, costUsd: 0.75 }]);
    expect(data.byPlan).toEqual([{ plan: 'premium', users: 2, words: 150, costUsd: 0.75 }]);
    expect(data.byPlatform).toEqual([{ platform: 'server', words: 150, requests: 5 }]);
    expect(data.nearLimit).toEqual([{ uid: 'u1', email: null, displayName: null, plan: 'starter', words: 190_000, limit: 200_000 }]);
  });

  it('payments: not wired yet, client events counted', () => {
    const { data } = paymentsFrom(
      [
        { kind: 'payment', day: '2026-11-26', feature: 'purchase_failed', platform: 'android', requests: 2, ...stamp },
        { kind: 'payment', day: '2026-11-25', feature: 'purchase_failed', platform: 'android', requests: 1, ...stamp },
      ],
      7,
      NOW,
    );
    expect(data).toEqual({ status: 'not_wired', clientEvents: [{ event: 'purchase_failed', platform: 'android', count: 3 }] });
  });

  it('errors: daily series and the chosen window only', () => {
    const { data } = errorsFrom(
      [
        { kind: 'daily', day: '2026-11-26', client: 3, ai: 1, server_5xx: 0, ...stamp },
        { kind: 'client', window_days: 7, event: 'error_shown', code: 'network', platform: 'ios', app_version: '1.2', screen: 'check', n: 3, users: 2, ...stamp },
        { kind: 'client', window_days: 28, event: 'error_shown', code: 'network', platform: 'ios', app_version: '1.2', screen: 'check', n: 9, users: 5, ...stamp },
        { kind: 'server_5xx', window_days: 7, feature: 'grammar', status: 502, n: 1, ...stamp },
      ],
      7,
      NOW,
    );
    expect(data.daily).toEqual([{ day: '2026-11-26', client: 3, ai: 1, server5xx: 0 }]);
    expect(data.client).toEqual([{ code: 'network', screen: 'check', platform: 'ios', appVersion: '1.2', count: 3, users: 2 }]);
    expect(data.server).toEqual([{ endpoint: 'grammar', status: 502, count: 1 }]);
  });
});

describe('screen routes', () => {
  function appWith(role: 'analyst' | 'admin' | 'owner', port = fakePort(() => [stamp]).port, warehouse: Warehouse | null = new Warehouse(port, CFG)) {
    const app = express();
    app.use((req: Request, _res: Response, next: NextFunction) => {
      req.staff = { uid: 's1', email: null, role };
      next();
    });
    app.use(createScreensRouter({ getWarehouse: () => warehouse, isBlocked: async () => false, clock: () => NOW }));
    app.use(errorMiddleware);
    return app;
  }

  it.each(['/overview', '/funnel', '/retention', '/health', '/rules-vs-ai', '/who-where', '/usage', '/errors', '/payments'])(
    '%s answers { meta, data } with freshness',
    async (path) => {
      const res = await request(appWith('analyst')).get(path);
      expect(res.status).toBe(200);
      expect(res.body.data.meta).toMatchObject({ computedAt: '2026-11-27T05:00:00.000Z', sqlVersion: 'x@1', stale: false });
      expect(res.body.data.data).toBeDefined();
    },
  );

  it('values travel as parameters; the SQL text never changes', async () => {
    const { port, calls } = fakePort(() => []);
    const res = await request(appWith('analyst', port)).get('/rules-vs-ai?days=7&language=bo');
    expect(res.status).toBe(200);
    expect(calls.query[0].params).toEqual({ now: NOW, days: 7, language: 'bo' });
    expect(calls.query[0].query).toBe(SCREEN_SQL.rulesVsAi.replace('{{agg_rules_vs_ai}}', '`yigly-checker.analytics.agg_rules_vs_ai`'));
  });

  it('a missing language filter is a typed null', async () => {
    const { port, calls } = fakePort(() => []);
    await request(appWith('analyst', port)).get('/rules-vs-ai');
    expect(calls.query[0].params).toEqual({ now: NOW, days: 28, language: null });
    expect(calls.query[0].types).toEqual({ language: 'STRING' });
  });

  it.each([
    ['/funnel?platform=web%27%20OR%201%3D1%20--'],
    ['/funnel?days=365'],
    ['/funnel?country=india'],
    ['/funnel?week=last'],
    ['/rules-vs-ai?language=bo%3B%20DROP'],
    ['/health?limit=100000'],
    ['/overview?x=1'],
  ])('refuses bad input %s with 422 before any query', async (url) => {
    const { port, calls } = fakePort(() => []);
    const res = await request(appWith('owner', port)).get(url);
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(calls.query).toHaveLength(0);
  });

  it('bots: owner/admin only, read from the safety dataset', async () => {
    const analyst = await request(appWith('analyst')).get('/bots');
    expect(analyst.status).toBe(403);
    expect(analyst.body.error.code).toBe('ROLE_REQUIRED');
    const { port, calls } = fakePort(() => []);
    expect((await request(appWith('admin', port)).get('/bots?limit=10')).status).toBe(200);
    expect(calls.query[0].query).toContain('`yigly-checker.safety.agg_risk`');
    expect(calls.query[0].params).toEqual({ limit: 10 });
  });

  it('a table the job has not built yet reads as empty, not as an error', async () => {
    const { port } = fakePort();
    (port.query as jest.Mock).mockRejectedValue(Object.assign(new Error('Not found: Table x:analytics.agg_errors'), { code: 404 }));
    const res = await request(appWith('analyst', port)).get('/errors');
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ meta: { computedAt: null, stale: true }, data: { client: [], daily: [] } });
  });

  it('other BigQuery errors are a 500, not shown to the client in detail in production', async () => {
    const { port } = fakePort();
    (port.query as jest.Mock).mockRejectedValue(new Error('Query exceeded limit for bytes billed: 5000000000'));
    const saved = env.NODE_ENV;
    env.NODE_ENV = 'production';
    try {
      const res = await request(appWith('analyst', port)).get('/usage');
      expect(res.status).toBe(500);
      expect(JSON.stringify(res.body)).not.toContain('bytes billed');
    } finally {
      env.NODE_ENV = saved;
    }
  });

  it('503 when BigQuery is not configured; answers are cached for a few minutes', async () => {
    expect((await request(appWith('analyst', undefined, null)).get('/overview')).status).toBe(503);
    const { port, calls } = fakePort(() => []);
    const app = appWith('analyst', port);
    await request(app).get('/who-where?days=7');
    await request(app).get('/who-where?days=7');
    expect(calls.query).toHaveLength(1);
    await request(app).get('/who-where?days=28');
    expect(calls.query).toHaveLength(2);
  });

  it('the cache keeps at most CACHE_MAX_ENTRIES filter sets', async () => {
    const { port, calls } = fakePort(() => []);
    const app = appWith('analyst', port);
    for (let i = 0; i < CACHE_MAX_ENTRIES + 1; i++) await request(app).get(`/funnel?source=s${i}`);
    const before = calls.query.length;
    await request(app).get('/funnel?source=s0'); // the oldest was evicted: read again
    expect(calls.query.length).toBe(before + 1);
    await request(app).get(`/funnel?source=s${CACHE_MAX_ENTRIES}`); // the newest is still cached
    expect(calls.query.length).toBe(before + 1);
  });
});
