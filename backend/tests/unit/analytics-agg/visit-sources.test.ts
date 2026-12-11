/**
 * "Where visitors come from": the visit_sources SQL (shape only: BigQuery is never called), the
 * checking and merging of its rows (agg/visit-sources.ts), the screen shaping (screens.ts) and the
 * route (staff only, filters checked, values as parameters). Fake BigQuery and fake sign-in.
 */
import express, { type NextFunction, type Request, type Response } from 'express';
import request from 'supertest';
import { VISIT_SOURCES } from '../../../src/analytics/agg/sql/visit-sources.sql';
import { buildVisitRows, landingOf, labelOf, toVisitRow } from '../../../src/analytics/agg/visit-sources';
import { visitSourcesFrom } from '../../../src/analytics/agg/screens';
import { createScreensRouter, SCREEN_SQL } from '../../../src/modules/analytics-admin/screens.router';
import { errorMiddleware } from '../../../src/middleware/error.middleware';
import { Warehouse } from '../../../src/analytics/warehouse/warehouse';
import { VISIT_TOP } from '../../../src/modules/analytics-admin/contract';
import { CFG, fakePort } from '../analytics-jobs/fake-warehouse';

/** One query row: a day, a label set, the four next-step flags and how many visits had them. */
function q(over: Record<string, unknown>) {
  return {
    day: { value: '2026-12-10' }, channel: 'search', source: 'google.com', medium: null, campaign: null, landing: '/', signed_in: false,
    used_free_try: false, hit_free_try_limit: false, started_signup: false, chose_sign_in: false, sessions: 1, ...over,
  };
}

describe('visit_sources SQL', () => {
  const sql = VISIT_SOURCES.sql;

  it('a visit is a web app_opened that started a session and has a channel, one per session', () => {
    expect(sql).toContain("platform = 'web'");
    expect(sql).toContain("JSON_VALUE(props, '$.cold_start') = 'true'");
    expect(sql).toContain("JSON_VALUE(props, '$.channel') IS NOT NULL");
    expect(sql).toMatch(/QUALIFY ROW_NUMBER\(\) OVER \(PARTITION BY COALESCE\(session_id, event_id\) ORDER BY ts, event_id\) = 1/);
  });

  it('next steps come from the same session, from the visit on', () => {
    expect(sql).toContain('e.session_id = v.session_id AND e.ts >= v.started_at');
    for (const event of ['free_try_used', 'free_try_limit_hit', 'signup_started', 'sign_in_method_selected']) expect(sql).toContain(`'${event}'`);
  });

  it('only counts leave the query: no user, anon, session or event id in the output', () => {
    const output = sql.slice(sql.indexOf('SELECT day,'));
    expect(output).not.toMatch(/\b(user_id|anon_id|event_id)\b/);
    // session_id is used only to join the next steps; it is not a column of the result.
    expect(output.replace('ON n.session_id = v.session_id', '')).not.toMatch(/\bsession_id\b/);
    expect(output).toContain('COUNT(*) AS sessions');
  });

  // used_free_try etc. are columns of next_steps AND names in the result. Grouping by such a name in
  // the same SELECT that defines it can be read two ways (BigQuery may refuse it or group by the
  // nullable column), so the final values are made in an inner SELECT and the outer one only groups.
  it('groups by plain columns of an inner SELECT, never by a name that is also a join column', () => {
    const outer = sql.slice(sql.indexOf('SELECT day,'), sql.indexOf('FROM (', sql.indexOf('SELECT day,')));
    expect(outer).not.toMatch(/IFNULL|\bn\.|\bv\./);
    const inner = sql.slice(sql.indexOf('FROM (', sql.indexOf('SELECT day,')), sql.lastIndexOf('GROUP BY'));
    expect(inner).toContain('IFNULL(n.used_free_try, FALSE) AS used_free_try');
    expect(inner).not.toContain('GROUP BY');
    expect(sql.slice(sql.lastIndexOf('GROUP BY'))).toContain('GROUP BY day, channel, source, medium, campaign, landing, signed_in, used_free_try, hit_free_try_limit, started_signup, chose_sign_in');
  });

  it('mode rows, 90 days, stamped visit_sources@1', () => {
    expect(VISIT_SOURCES).toMatchObject({ name: 'visit_sources', version: 1, mode: 'rows', params: { days: 90 } });
  });
});

describe('checking and merging visit rows', () => {
  it('keeps search, ai and direct apart, and drops visits without a known channel', () => {
    const rows = buildVisitRows([
      q({ channel: 'search', source: 'google.com', sessions: 4 }),
      q({ channel: 'ai', source: 'chatgpt.com', sessions: 2 }),
      q({ channel: 'direct', source: 'direct', sessions: 5 }),
      q({ channel: null, sessions: 9 }),
      q({ channel: 'email', sessions: 9 }),
      q({ channel: 'search', sessions: 0 }),
    ]);
    expect(rows.map((r) => [r.channel, r.source, r.sessions])).toEqual([
      ['direct', 'direct', 5],
      ['search', 'google.com', 4],
      ['ai', 'chatgpt.com', 2],
    ]);
  });

  it('sums next steps into counts and merges rows that clean to the same labels', () => {
    const rows = buildVisitRows([
      q({ sessions: 3, used_free_try: true }),
      q({ sessions: 2, used_free_try: true, hit_free_try_limit: true, started_signup: true }),
      q({ sessions: 1, source: 'Google.com', landing: '//', chose_sign_in: true }),
      q({ sessions: 4, signed_in: true }),
    ]);
    expect(rows).toEqual([
      expect.objectContaining({ signed_in: false, sessions: 6, free_try: 5, free_try_limit: 2, signup_started: 2, sign_in_chosen: 1 }),
      expect.objectContaining({ signed_in: true, sessions: 4, free_try: 0 }),
    ]);
  });

  it('a day with a flood of made-up labels keeps its top label sets and counts the rest as "other"', () => {
    const flood = Array.from({ length: 30 }, (_, i) => q({ channel: 'referral', source: `fake${i}.example`, landing: `/p${i}`, sessions: 1, used_free_try: i % 2 === 0 }));
    const rows = buildVisitRows([q({ sessions: 50 }), q({ channel: 'direct', source: 'direct', sessions: 20 }), ...flood, q({ day: { value: '2026-12-09' }, sessions: 7 })], 5);
    const day = rows.filter((r) => r.day === '2026-12-10');
    // 5 kept as sent, plus one "other" row for the channel of the rest.
    expect(day).toHaveLength(6);
    expect(day.slice(0, 2).map((r) => [r.source, r.sessions])).toEqual([['google.com', 50], ['other', 27]]);
    expect(day.find((r) => r.source === 'other')).toMatchObject({ channel: 'referral', landing: '(other)', sessions: 27, medium: null, campaign: null });
    // Nothing is lost: visits and next steps still add up, and other days are untouched.
    expect(day.reduce((s, r) => s + r.sessions, 0)).toBe(100);
    expect(day.reduce((s, r) => s + r.free_try, 0)).toBe(15);
    expect(rows.filter((r) => r.day === '2026-12-09')).toHaveLength(1);
    // Under the limit nothing is merged.
    expect(buildVisitRows(flood).every((r) => r.source.startsWith('fake'))).toBe(true);
  });

  it('labels and paths that are not a known shape are not shown as sent', () => {
    expect(labelOf('Bing.com', 'other')).toBe('bing.com');
    expect(labelOf('pema@example.org', 'other')).toBe('other');
    expect(labelOf('spring sale', null)).toBeNull();
    expect(labelOf('x'.repeat(80), 'other')).toBe('x'.repeat(60));
    expect(landingOf('/tools/grammar-checker/')).toBe('/tools/grammar-checker');
    expect(landingOf('/')).toBe('/');
    expect(landingOf('tools')).toBe('(other)');
    expect(landingOf('/a b')).toBe('(other)');
    expect(landingOf(null)).toBe('(other)');
    expect(toVisitRow(q({ channel: 'direct', source: 'whatever' }))?.source).toBe('direct');
    expect(toVisitRow(q({ day: 'yesterday' }))).toBeNull();
  });
});

describe('visitSourcesFrom', () => {
  const NOW = new Date('2026-12-11T06:00:00Z');
  const stamp = { computed_at: { value: '2026-12-11T05:00:00.000Z' }, sql_version: 'visit_sources@1' };
  const row = (day: string, channel: string, source: string, landing: string, sessions: number, extra: Record<string, unknown> = {}) => ({
    day: { value: day }, channel, source, medium: null, campaign: null, landing, signed_in: false, sessions,
    free_try: 0, free_try_limit: 0, signup_started: 0, sign_in_chosen: 0, ...stamp, ...extra,
  });
  const rows = [
    row('2026-12-11', 'search', 'google.com', '/tools/grammar', 10, { free_try: 6, free_try_limit: 2, signup_started: 1 }),
    row('2026-12-09', 'search', 'bing.com', '/tools/grammar', 2, { free_try: 1 }),
    row('2026-12-09', 'ai', 'chatgpt.com', '/', 3, { sign_in_chosen: 1 }),
    row('2026-12-08', 'direct', 'direct', '/', 4, { signed_in: true }),
    row('2026-12-04', 'search', 'google.com', '/translate', 7), // 8th day back: outside 7, inside 28
    row('2026-12-10', 'campaign', 'newsletter', '/', 5, { medium: 'email', campaign: 'dec_launch', signup_started: 2 }),
    row('2026-12-10', 'bogus', 'x', '/', 99),
  ];

  it('counts visits per channel over the chosen days, with next steps, and ignores unknown channels', () => {
    const { data, meta } = visitSourcesFrom(rows, { days: 7 }, NOW);
    expect(meta).toMatchObject({ source: 'agg_visit_sources', sqlVersion: 'visit_sources@1', stale: false });
    expect(data.channel).toBeNull();
    expect(data.byChannel).toEqual([
      { channel: 'search', visits: 12, freeTry: 7, freeTryLimit: 2, signupStarted: 1, signInChosen: 0, signedInAtStart: 0 },
      { channel: 'campaign', visits: 5, freeTry: 0, freeTryLimit: 0, signupStarted: 2, signInChosen: 0, signedInAtStart: 0 },
      { channel: 'direct', visits: 4, freeTry: 0, freeTryLimit: 0, signupStarted: 0, signInChosen: 0, signedInAtStart: 4 },
      { channel: 'ai', visits: 3, freeTry: 0, freeTryLimit: 0, signupStarted: 0, signInChosen: 1, signedInAtStart: 0 },
    ]);
    expect(data.totals.visits).toBe(24);
  });

  it('a longer range takes in older days; the trend has every day, zero-filled', () => {
    const week = visitSourcesFrom(rows, { days: 7 }, NOW).data;
    expect(week.daily.map((d) => d.day)).toEqual(['2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11']);
    const month = visitSourcesFrom(rows, { days: 28 }, NOW).data;
    expect(month.daily).toHaveLength(28);
    expect(month.totals.visits).toBe(31);
    expect(month.daily.find((d) => d.day === '2026-12-04')).toMatchObject({ visits: 7, byChannel: { search: 7, ai: 0 } });
    expect(month.daily.find((d) => d.day === '2026-12-06')?.visits).toBe(0);
    expect(week.totals.visits).toBe(24);
    expect(visitSourcesFrom(rows.slice(0, 4), { days: 3 }, NOW).data.totals.visits).toBe(15);
  });

  it('top sources and landing pages with their next steps; campaigns only from utm links', () => {
    const { data } = visitSourcesFrom(rows, { days: 28 }, NOW);
    expect(data.sources[0]).toEqual({ source: 'google.com', channel: 'search', visits: 17, freeTry: 6, freeTryLimit: 2, signupStarted: 1, signInChosen: 0, signedInAtStart: 0 });
    expect(data.landings.map((l) => [l.landing, l.visits])).toEqual([['/tools/grammar', 12], ['/', 12], ['/translate', 7]]);
    expect(data.campaigns).toEqual([{ source: 'newsletter', medium: 'email', campaign: 'dec_launch', visits: 5, freeTry: 0, freeTryLimit: 0, signupStarted: 2, signInChosen: 0, signedInAtStart: 0 }]);
  });

  it('a channel narrows the trend and the lists, but byChannel still compares all', () => {
    const { data } = visitSourcesFrom(rows, { days: 28, channel: 'search' }, NOW);
    expect(data.channel).toBe('search');
    expect(data.sources.map((s) => s.source)).toEqual(['google.com', 'bing.com']);
    expect(data.landings.map((l) => l.landing)).toEqual(['/tools/grammar', '/translate']);
    expect(data.campaigns).toEqual([]);
    expect(data.totals.visits).toBe(19);
    expect(data.daily.reduce((s, d) => s + d.byChannel.direct, 0)).toBe(0);
    expect(data.byChannel).toHaveLength(4);
  });

  it(`top lists stop at ${VISIT_TOP}; no rows = not computed yet, empty`, () => {
    const many = Array.from({ length: VISIT_TOP + 5 }, (_, i) => row('2026-12-10', 'referral', `site${i}.org`, `/p${i}`, i + 1));
    const { data } = visitSourcesFrom(many, { days: 7 }, NOW);
    expect(data.sources).toHaveLength(VISIT_TOP);
    expect(data.sources[0].source).toBe(`site${VISIT_TOP + 4}.org`);
    expect(data.landings).toHaveLength(VISIT_TOP);
    const empty = visitSourcesFrom([], { days: 7 }, NOW);
    expect(empty.meta.computedAt).toBeNull();
    expect(empty.data).toMatchObject({ daily: [], byChannel: [], sources: [], totals: { visits: 0 } });
  });
});

describe('GET /visit-sources', () => {
  const NOW = new Date('2026-12-11T06:00:00Z');
  function appWith(port = fakePort(() => []).port) {
    const app = express();
    app.use((req: Request, _res: Response, next: NextFunction) => {
      req.staff = { uid: 's1', email: null, role: 'analyst' };
      next();
    });
    app.use(createScreensRouter({ getWarehouse: () => new Warehouse(port, CFG), isBlocked: async () => false, clock: () => NOW }));
    app.use(errorMiddleware);
    return app;
  }

  it('analysts read it; days travel as a parameter, the channel is never in the SQL', async () => {
    const { port, calls } = fakePort(() => []);
    const res = await request(appWith(port)).get('/visit-sources?days=90&channel=ai');
    expect(res.status).toBe(200);
    expect(res.body.data.data.channel).toBe('ai');
    expect(calls.query[0].params).toEqual({ now: NOW, days: 90 });
    expect(calls.query[0].query).toBe(SCREEN_SQL.visitSources.replace('{{agg_visit_sources}}', '`yigly-checker.analytics.agg_visit_sources`'));
  });

  it.each([
    ['/visit-sources?channel=email'],
    ['/visit-sources?channel=search%27%20OR%201%3D1%20--'],
    ['/visit-sources?days=365'],
    ['/visit-sources?days=7;DROP'],
    ['/visit-sources?source=google.com'],
    ['/visit-sources?landing=/'],
  ])('refuses %s with 422 before any query', async (url) => {
    const { port, calls } = fakePort(() => []);
    const res = await request(appWith(port)).get(url);
    expect(res.status).toBe(422);
    expect(calls.query).toHaveLength(0);
  });
});
