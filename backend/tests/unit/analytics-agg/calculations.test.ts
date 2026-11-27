/**
 * The pure calculations behind the dashboard (plan §6): statistics, the explainable health score,
 * risk flags and the attention list.
 */
import { changePct, normalCdf, ratio, stdDev, twoProportionTest } from '../../../src/analytics/agg/stats';
import { bandOf, scoreHealth, type HealthFeatures } from '../../../src/analytics/agg/health';
import { MIN_REQUESTS, scoreRisk, type RiskMetrics } from '../../../src/analytics/agg/risk';
import { buildAttention, buildKpis, type KpiDay } from '../../../src/analytics/agg/attention';

describe('stats', () => {
  it('normal CDF', () => {
    expect(normalCdf(0)).toBeCloseTo(0.5, 6);
    expect(normalCdf(1.96)).toBeCloseTo(0.975, 3);
    expect(normalCdf(-1.96)).toBeCloseTo(0.025, 3);
  });

  it('two-proportion test: too early, no difference, a clear winner', () => {
    expect(twoProportionTest(10, 50, 5, 50).verdict).toBe('too_early');
    const close = twoProportionTest(120, 1000, 100, 1000);
    expect(close.verdict).toBe('no_difference');
    expect(close.z).toBeCloseTo(1.43, 1);
    expect(close.pValue).toBeCloseTo(0.152, 2);
    const clear = twoProportionTest(200, 1000, 100, 1000);
    expect(clear.verdict).toBe('a_better');
    expect(twoProportionTest(100, 1000, 200, 1000).verdict).toBe('b_better');
    expect(twoProportionTest(0, 200, 0, 200)).toMatchObject({ verdict: 'no_difference', pValue: 1 });
  });

  it('ratio, change and spread', () => {
    expect(ratio(1, 3)).toBe(0.3333);
    expect(ratio(1, 0)).toBeNull();
    expect(changePct(150, 100)).toBe(50);
    expect(changePct(5, 0)).toBeNull();
    expect(stdDev([2, 4, 4, 4, 5, 5, 7, 9])).toBeCloseTo(2.138, 3);
    expect(stdDev([5])).toBe(0);
  });
});

function features(over: Partial<HealthFeatures> = {}): HealthFeatures {
  return {
    uid: 'u1',
    plan: 'free',
    platform: 'android',
    country: 'IN',
    tenureDays: 60,
    checksThisWeek: 10,
    baselineWeekly: 10,
    daysSinceLastCheck: 1,
    lastCheckAt: '2026-11-26T10:00:00.000Z',
    wordShare: 0.2,
    badFeedback30d: 0,
    errorsSeen14d: 0,
    failedPayments30d: 0,
    paying: false,
    ...over,
  };
}

describe('health score', () => {
  it('a steady user is healthy with no reasons', () => {
    expect(scoreHealth(features())).toMatchObject({ score: 100, band: 'healthy', deductions: [], platform: 'android', country: 'IN' });
  });

  it('a big drop against the own baseline costs 30, a medium one 15, with the numbers in the reason', () => {
    const big = scoreHealth(features({ checksThisWeek: 2, baselineWeekly: 11 }));
    expect(big.deductions[0]).toEqual({ code: 'checks_down', label: 'Checks down', points: 30, detail: '2 checks this week vs usual 11/week (−82%)' });
    expect(scoreHealth(features({ checksThisWeek: 5, baselineWeekly: 10 })).deductions[0].points).toBe(15);
    // A tiny baseline is noise.
    expect(scoreHealth(features({ checksThisWeek: 0, baselineWeekly: 1 })).deductions).toEqual([]);
  });

  it('inactivity weighs more for paying users', () => {
    expect(scoreHealth(features({ daysSinceLastCheck: 20 })).deductions[0]).toMatchObject({ code: 'inactive_days', points: 15 });
    expect(scoreHealth(features({ daysSinceLastCheck: 20, paying: true })).deductions[0].points).toBe(25);
    expect(scoreHealth(features({ daysSinceLastCheck: 8 })).deductions[0].points).toBe(5);
  });

  it('a new user without a first check', () => {
    const h = scoreHealth(features({ tenureDays: 3, daysSinceLastCheck: null, checksThisWeek: 0, baselineWeekly: 0 }));
    expect(h.deductions).toEqual([expect.objectContaining({ code: 'new_user_no_check', points: 20 })]);
  });

  it('adds up reasons, sorted by weight, and bands the score', () => {
    const h = scoreHealth(
      features({ checksThisWeek: 0, baselineWeekly: 10, daysSinceLastCheck: 15, paying: true, wordShare: 0.95, badFeedback30d: 3, errorsSeen14d: 7, failedPayments30d: 1 }),
    );
    expect(h.deductions.map((r) => r.code)).toEqual(['checks_down', 'inactive_days', 'bad_feedback', 'payment_failed', 'near_word_limit', 'errors_seen']);
    expect(h.score).toBe(0); // 30+25+20+20+10+10 = 115, floored at 0
    expect(h.band).toBe('at_risk');
    expect([bandOf(80), bandOf(79), bandOf(60), bandOf(59)]).toEqual(['healthy', 'watch', 'watch', 'at_risk']);
  });
});

function metrics(over: Partial<RiskMetrics> = {}): RiskMetrics {
  return {
    kind: 'ip',
    subject: 'hash1',
    requests: 50,
    maxPerMinute: 3,
    maxCharsPerSecond: 20,
    accounts: 1,
    isDatacenter: false,
    sameTextAccounts: 1,
    apiWithoutApp: false,
    signupsMaxHour: 0,
    ipCountry: 'IN',
    asnOrg: 'Jio',
    firstSeen: '2026-11-26T08:00:00.000Z',
    lastSeen: '2026-11-27T00:00:00.000Z',
    ...over,
  };
}

describe('risk flags', () => {
  it('a normal subject has no flags', () => {
    expect(scoreRisk(metrics())).toBeNull();
  });

  it('a data-centre IP alone is not flagged, but adds weight to a real flag', () => {
    expect(scoreRisk(metrics({ isDatacenter: true }))).toBeNull();
    const s = scoreRisk(metrics({ isDatacenter: true, maxPerMinute: 45 }))!;
    expect(s.flags.map((f) => f.rule)).toEqual(['requests_per_minute', 'datacenter_ip']);
    expect(s.score).toBe(50);
    expect(s.flags[0]).toMatchObject({ label: 'Too many requests', detail: '45 requests in one minute (limit 30)' });
    expect(s).toMatchObject({ isDatacenter: true, accounts: 1, firstSeen: '2026-11-26T08:00:00.000Z' });
  });

  it('each rule fires at its threshold and says which rule fired', () => {
    const s = scoreRisk(metrics({ accounts: 9, signupsMaxHour: 4, sameTextAccounts: 5, maxCharsPerSecond: 900 }))!;
    expect(s.flags.map((f) => f.rule).sort()).toEqual(['accounts_per_ip', 'faster_than_typing', 'same_text_many_accounts', 'signup_burst']);
    expect(s.score).toBe(95);
  });

  it('api_without_app only for accounts; request rules need enough requests', () => {
    expect(scoreRisk(metrics({ kind: 'account', apiWithoutApp: true }))!.flags[0].rule).toBe('api_without_app');
    expect(scoreRisk(metrics({ kind: 'ip', apiWithoutApp: true }))).toBeNull();
    expect(scoreRisk(metrics({ requests: MIN_REQUESTS - 1, maxPerMinute: 99 }))).toBeNull();
  });
});

function flatDays(metric: KpiDay['metric'], value: number, n = 35, end = '2026-11-26'): KpiDay[] {
  const out: KpiDay[] = [];
  const e = new Date(`${end}T00:00:00Z`).getTime();
  for (let i = 0; i < n; i++) out.push({ day: new Date(e - i * 86_400_000).toISOString().slice(0, 10), metric, value });
  return out;
}

describe('KPIs and the attention list', () => {
  const today = '2026-11-27';

  it('KPIs over a window vs the window before; null baseline without history', () => {
    const kpis = buildKpis(flatDays('checks', 100, 14), '2026-11-26', 7);
    const checks = kpis.find((k) => k.id === 'checks')!;
    expect(checks).toMatchObject({ label: 'Checks', unit: 'count', value: 700, baseline: 700, baselineLabel: 'previous 7 days' });
    expect(checks.daily).toHaveLength(7);
    expect(checks.daily[6]).toEqual({ day: '2026-11-26', value: 100 });
    expect(kpis.find((k) => k.id === 'new_signups')!).toMatchObject({ value: 0, baseline: null });
    expect(kpis.find((k) => k.id === 'ai_failures')!.higherIsWorse).toBe(true);
  });

  it('active users and latency are per-day means; accept rate is accepted / shown', () => {
    const rows = [...flatDays('active_users', 40, 14), ...flatDays('suggestions_shown', 10, 7), ...flatDays('suggestions_accepted', 4, 7)];
    const kpis = buildKpis(rows, '2026-11-26', 7);
    expect(kpis.find((k) => k.id === 'active_users')!.value).toBe(40);
    expect(kpis.find((k) => k.id === 'accept_rate')!).toMatchObject({ unit: 'rate', value: 0.4, baseline: null });
  });

  it('steady numbers produce no attention items', () => {
    expect(buildAttention([...flatDays('checks', 100), ...flatDays('ai_failures', 10)], today)).toEqual([]);
  });

  it('a spike in AI failures is critical, bad news, with the evidence and the screen to open', () => {
    const rows = flatDays('ai_failures', 8).map((r) => (r.day === '2026-11-26' ? { ...r, value: 42 } : r));
    const [item] = buildAttention(rows, today);
    expect(item).toEqual({
      id: 'ai_failures-day',
      severity: 'critical',
      title: 'AI failures up 425%',
      why: '42 yesterday vs 8/day the week before',
      screen: 'errors',
      since: '2026-11-26',
    });
  });

  it('more sign-ups is marked good; tiny numbers are ignored', () => {
    const up = flatDays('signups', 10).map((r) => (r.day === '2026-11-26' ? { ...r, value: 30 } : r));
    expect(buildAttention(up, today)[0]).toMatchObject({ id: 'signups-day', title: 'Sign-ups up 200% (good)', screen: 'funnel' });
    const tiny = flatDays('bad_feedback', 0).map((r) => (r.day === '2026-11-26' ? { ...r, value: 2 } : r));
    expect(buildAttention(tiny, today)).toEqual([]);
  });
});
