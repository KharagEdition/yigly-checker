/**
 * Turns agg_* rows into the dashboard's response shapes (modules/analytics-admin/contract.ts).
 * Pure and unit-tested; the router only fetches rows. Counts only: verdicts (A/B), retention
 * percentages and deltas are computed by the dashboard.
 */
import type {
  AnalyticsResponse,
  AtRiskUser,
  BotFlag,
  Bots,
  DemographicBreakdown,
  Errors,
  Funnel,
  FunnelStep,
  FunnelStepId,
  HealthDeduction,
  HealthList,
  LatencyRow,
  Overview,
  Payments,
  Plan,
  Platform,
  ResponseMeta,
  Retention,
  RulesVsAi,
  SegmentFilters,
  Usage,
  VisitChannel,
  VisitCounts,
  VisitSources,
  WhoWhere,
} from '../../modules/analytics-admin/contract';
import { VISIT_TOP } from '../../modules/analytics-admin/contract';
import { addDays, buildKpis, type KpiDay, type Metric } from './attention';
import type { FiredRule } from './risk';
import { channelOf, VISIT_CHANNELS } from './visit-sources';

type Row = Record<string, unknown>;

/** BigQuery gives DATE/TIMESTAMP as objects with .value, INT64 as numbers or strings. */
export function plain(v: unknown): string | number | boolean | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'object' && 'value' in (v as object)) return String((v as { value: unknown }).value);
  if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return v;
  return String(v);
}
export const num = (v: unknown): number => Number(plain(v) ?? 0) || 0;
const numOrNull = (v: unknown): number | null => (plain(v) === null ? null : Number(plain(v)));
export const str = (v: unknown): string | null => (plain(v) === null ? null : String(plain(v)));
const day = (v: unknown): string => String(plain(v) ?? '').slice(0, 10);
/** ISO text ("…T…Z") or BigQuery's "YYYY-MM-DD HH:MM:SS[.fff] UTC". */
export function toIso(v: unknown): string | null {
  const s = str(v);
  if (!s) return null;
  for (const candidate of [s, s.replace(' UTC', 'Z').replace(' ', 'T')]) {
    const d = new Date(candidate);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  return null;
}
export function json<T>(v: unknown, fallback: T): T {
  if (v === null || v === undefined) return fallback;
  if (typeof v === 'string') {
    try {
      return JSON.parse(v) as T;
    } catch {
      return fallback;
    }
  }
  return v as T;
}
function groupBy<K>(rows: readonly Row[], key: (r: Row) => K): Map<K, Row[]> {
  const m = new Map<K, Row[]>();
  for (const r of rows) {
    const k = key(r);
    const list = m.get(k);
    if (list) list.push(r);
    else m.set(k, [r]);
  }
  return m;
}
const sum = (rows: readonly Row[], col: string) => rows.reduce((s, r) => s + num(r[col]), 0);

/** Stored tier → contract plan ('paid' is the old name of premium). */
export function planOf(tier: unknown): Plan {
  const t = str(tier);
  return t === 'premium' || t === 'paid' ? 'premium' : t === 'starter' ? 'starter' : 'free';
}
/** Server-side rows without a client platform count as "server". */
const platformOf = (v: unknown): Platform => (str(v) ?? 'server') as Platform;

// ─── Meta (freshness) ─────────────────────────────────────────────────────────

/** Hourly job: numbers older than this are flagged stale. */
export const STALE_AFTER_MINUTES = 180;

export function meta(rows: readonly Row[], now: Date, source: string, windowDays: number | null, windowHours?: number): ResponseMeta {
  let latest: string | null = null;
  let version: string | null = null;
  for (const r of rows) {
    const at = toIso(r.computed_at);
    if (at && (!latest || at > latest)) {
      latest = at;
      version = str(r.sql_version);
    }
  }
  const to = latest ?? now.toISOString();
  const spanMs = windowHours ? windowHours * 3_600_000 : (windowDays ?? 0) * 86_400_000;
  const stale = !latest || now.getTime() - new Date(latest).getTime() > STALE_AFTER_MINUTES * 60_000;
  return {
    computedAt: latest,
    stale,
    sqlVersion: version,
    window: { from: new Date(new Date(to).getTime() - spanMs).toISOString(), to },
    source,
  };
}

const wrap = <T>(m: ResponseMeta, data: T): AnalyticsResponse<T> => ({ meta: m, data });

// ─── Overview ─────────────────────────────────────────────────────────────────

export function overviewFrom(kpiRows: readonly Row[], attentionRows: readonly Row[], days: number, now: Date): AnalyticsResponse<Overview> {
  const m = meta([...kpiRows, ...attentionRows], now, 'agg_kpis_daily', days);
  const rows: KpiDay[] = kpiRows.map((r) => ({ day: day(r.day), metric: String(plain(r.metric)) as Metric, value: num(r.value) }));
  // KPIs end with the last complete day before the job ran.
  const lastDay = addDays((m.computedAt ?? now.toISOString()).slice(0, 10), -1);
  const attention = [...attentionRows]
    .sort((a, b) => num(a.rank) - num(b.rank))
    .map((r) => json<Overview['attention'][number] | null>(r.item, null))
    .filter((x): x is Overview['attention'][number] => x !== null);
  return wrap(m, { kpis: buildKpis(rows, lastDay, days), attention });
}

// ─── Funnel ───────────────────────────────────────────────────────────────────

export const FUNNEL_STEP_IDS: FunnelStepId[] = [
  'visit',
  'signup_started',
  'signed_up',
  'first_check',
  'first_accept',
  'active_d2_7',
  'paywall_viewed',
  'purchase_completed',
];
const STEP_LABELS: Record<FunnelStepId, string> = {
  visit: 'Visited',
  signup_started: 'Started sign-up',
  signed_up: 'Signed up',
  first_check: 'First check',
  first_accept: 'First accepted fix',
  active_d2_7: 'Active on day 2–7',
  paywall_viewed: 'Saw the paywall',
  purchase_completed: 'Bought a plan',
};

function matches(r: Row, f: SegmentFilters, weekCol: string, sourceCols: string[]): boolean {
  if (f.platform && str(r.platform) !== f.platform) return false;
  if (f.country && str(r.country) !== f.country) return false;
  if (f.source && !sourceCols.some((c) => str(r[c]) === f.source)) return false;
  if (f.week && day(r[weekCol]) !== f.week) return false;
  return true;
}

function distinctSorted(rows: readonly Row[], col: string, asDay = false): string[] {
  return [...new Set(rows.map((r) => (asDay ? day(r[col]) : str(r[col]))).filter((v): v is string => !!v))].sort();
}

export function funnelFrom(rows: readonly Row[], f: SegmentFilters, days: number, now: Date): AnalyticsResponse<Funnel> {
  const kept = rows.filter((r) => matches(r, f, 'week', ['utm_source', 'heard_from']));
  const steps: FunnelStep[] = FUNNEL_STEP_IDS.map((id) => ({ id, label: STEP_LABELS[id], users: sum(kept, id) }));
  return wrap(meta(rows, now, 'agg_funnel', days), {
    steps,
    options: {
      platforms: distinctSorted(rows, 'platform') as Platform[],
      countries: distinctSorted(rows, 'country'),
      sources: [...new Set([...distinctSorted(rows, 'utm_source'), ...distinctSorted(rows, 'heard_from')])].sort(),
      weeks: distinctSorted(rows, 'week', true),
    },
    // No experiment assignments are recorded yet; the dashboard shows none.
    experiments: [],
  });
}

// ─── Retention ────────────────────────────────────────────────────────────────

const WEEK_MS = 7 * 86_400_000;

export function retentionFrom(rows: readonly Row[], f: SegmentFilters, now: Date): AnalyticsResponse<Retention> {
  const kept = rows.filter((r) => matches(r, f, 'cohort_week', ['source']));
  const cohorts = [...groupBy(kept, (r) => day(r.cohort_week)).entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([week, rs]) => {
      // Each segment's size repeats on its 13 offset rows: count it once.
      const size = sum(rs.filter((r) => num(r.week_offset) === 0), 'size');
      const start = new Date(`${week}T00:00:00Z`).getTime();
      const active: number[] = [];
      // active[i] = week i+1 after sign-up, only weeks that have started.
      for (let o = 1; o <= 12 && start + o * WEEK_MS <= now.getTime(); o++) {
        active.push(sum(rs.filter((r) => num(r.week_offset) === o), 'active'));
      }
      return { week, size, active };
    });
  return wrap(meta(rows, now, 'agg_retention', 13 * 7), { cohorts });
}

// ─── Health ───────────────────────────────────────────────────────────────────

export function healthFrom(rows: readonly Row[], now: Date): AnalyticsResponse<HealthList> {
  const users: AtRiskUser[] = rows.map((r) => ({
    uid: String(plain(r.uid)),
    email: null,
    displayName: null,
    plan: planOf(r.plan),
    score: num(r.score),
    deductions: json<HealthDeduction[]>(r.deductions, []),
    lastCheckAt: toIso(r.last_check_at),
    checksThisWeek: num(r.checks_this_week),
    checksBaseline: num(r.baseline_weekly),
    platform: str(r.platform) as Platform | null,
    country: str(r.country),
  }));
  return wrap(meta(rows, now, 'agg_health', 35), { users });
}

// ─── Rules vs AI ──────────────────────────────────────────────────────────────

export function rulesVsAiFrom(rows: readonly Row[], days: number, now: Date): AnalyticsResponse<RulesVsAi> {
  const k = groupBy(rows, (r) => str(r.kind));
  const accept = k.get('accept') ?? [];
  const rate = (rs: Row[]) => {
    const shown = sum(rs, 'shown');
    return shown > 0 ? Math.round((sum(rs, 'accepted') / shown) * 10_000) / 10_000 : null;
  };

  const languages = [...groupBy(k.get('language') ?? [], (r) => str(r.language) ?? 'unknown').entries()]
    .map(([language, rs]) => ({
      language,
      checks: sum(rs, 'checks'),
      both: sum(rs, 'both_n'),
      rulesOnly: sum(rs, 'rules_only'),
      aiOnly: sum(rs, 'ai_only'),
      acceptRules: rate(accept.filter((a) => str(a.language) === language && str(a.source) === 'rules')),
      acceptAi: rate(accept.filter((a) => str(a.language) === language && str(a.source) === 'ai')),
    }))
    .sort((a, b) => b.checks - a.checks);

  const rules = [...groupBy(k.get('rule') ?? [], (r) => `${str(r.language)}\u0000${str(r.rule_id)}`).values()]
    .map((rs) => {
      const language = str(rs[0].language) ?? 'unknown';
      const ruleId = String(plain(rs[0].rule_id));
      const shownRows = accept.filter((a) => str(a.language) === language && str(a.rule_id) === ruleId && str(a.source) === 'rules');
      return {
        language,
        ruleId,
        errorType: str(rs[0].error_type) ?? 'other',
        both: sum(rs, 'both_n'),
        rulesOnly: sum(rs, 'rules_only'),
        shown: sum(shownRows, 'shown'),
        accepted: sum(shownRows, 'accepted'),
      };
    })
    // Most possible false alarms first: the rules to look at.
    .sort((a, b) => b.rulesOnly - a.rulesOnly || b.both - a.both);

  const misses = [...groupBy(k.get('miss') ?? [], (r) => `${str(r.language)}\u0000${str(r.error_type)}`).values()]
    .map((rs) => ({ language: str(rs[0].language) ?? 'unknown', errorType: str(rs[0].error_type) ?? 'other', aiOnly: sum(rs, 'ai_only') }))
    .sort((a, b) => b.aiOnly - a.aiOnly);

  return wrap(meta(rows, now, 'agg_rules_vs_ai', days), { languages, rules, misses });
}

// ─── Who and where ────────────────────────────────────────────────────────────

const DIMENSIONS: DemographicBreakdown['dimension'][] = ['age_group', 'gender', 'occupation', 'tibetan_level', 'writes_for', 'heard_from'];

export function whoWhereFrom(rows: readonly Row[], days: number, now: Date): AnalyticsResponse<WhoWhere> {
  const k = groupBy(rows, (r) => str(r.kind));
  const demo = k.get('demographic') ?? [];
  const latency: LatencyRow[] = [...groupBy(k.get('latency') ?? [], (r) => str(r.ip) ?? 'unknown').entries()]
    .map(([country, rs]) => {
      const p50ByHour: Array<number | null> = Array.from({ length: 24 }, () => null);
      for (const r of rs) {
        const h = num(r.hour);
        if (h >= 0 && h < 24) p50ByHour[h] = numOrNull(r.p50_ms);
      }
      return { country, p50ByHour, requests: sum(rs, 'requests') };
    })
    .sort((a, b) => b.requests - a.requests);
  return wrap(meta(rows, now, 'agg_who_where', days), {
    statedVsIp: (k.get('country') ?? []).map((r) => ({ stated: str(r.stated), ip: str(r.ip), users: num(r.users) })).sort((a, b) => b.users - a.users),
    demographics: DIMENSIONS.map((dimension) => ({
      dimension,
      buckets: demo
        .filter((r) => str(r.dimension) === dimension)
        .map((r) => ({ label: str(r.dim_value) ?? 'not given', users: num(r.users) }))
        .sort((a, b) => b.users - a.users),
    })),
    latency,
    aiFailures: (k.get('ai_failures') ?? []).map((r) => ({ provider: str(r.provider), hour: num(r.hour), requests: num(r.requests), failures: num(r.failures) })),
  });
}

// ─── Bots ─────────────────────────────────────────────────────────────────────

/** One BotFlag per fired rule of each flagged subject (agg_risk has one row per subject). */
export function botsFrom(rows: readonly Row[], isBlocked: (kind: string, id: string) => boolean, now: Date): AnalyticsResponse<Bots> {
  const flags: BotFlag[] = [];
  for (const r of rows) {
    const kind = str(r.kind) === 'ip' ? 'ip' : 'account';
    const id = String(plain(r.subject));
    const country = str(r.ip_country);
    const asnOrg = str(r.asn_org);
    const subject = {
      kind,
      id,
      label: kind === 'ip' ? `IP ${id.slice(0, 8)}… (${[country, asnOrg].filter(Boolean).join(', ') || 'unknown network'})` : `Account ${id}`,
      country,
      asnOrg,
      isDatacenter: plain(r.is_datacenter) === true,
    } as const;
    for (const fired of json<FiredRule[]>(r.flags, [])) {
      flags.push({
        rule: fired.rule,
        label: fired.label,
        detail: fired.detail,
        firstSeen: toIso(r.first_seen) ?? toIso(r.last_seen) ?? '',
        lastSeen: toIso(r.last_seen) ?? '',
        subject,
        score: num(r.score),
        requests: num(r.requests),
        accounts: num(r.accounts),
        blocked: isBlocked(kind, id),
      });
    }
  }
  return wrap(meta(rows, now, 'safety.agg_risk', null, 24), { flags });
}

// ─── Usage, payments ──────────────────────────────────────────────────────────

export function usageFrom(rows: readonly Row[], days: number, costOf: (model: string, tokens: number) => number | null, now: Date): AnalyticsResponse<Usage> {
  const m = meta(rows, now, 'agg_usage', days);
  const since = addDays((m.computedAt ?? now.toISOString()).slice(0, 10), -days);
  const k = groupBy(rows, (r) => str(r.kind));
  const inWindow = (r: Row) => day(r.day) >= since;
  const dayRows = (k.get('day') ?? []).filter(inWindow);
  const modelRows = (k.get('model') ?? []).filter(inWindow);
  const cost = (rs: Row[]) => {
    let total = 0;
    for (const r of rs) total += (str(r.model) && num(r.tokens) ? costOf(String(plain(r.model)), num(r.tokens)) : 0) ?? 0;
    return Math.round(total * 100) / 100;
  };

  const daily = [...groupBy(dayRows, (r) => day(r.day)).entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([d, rs]) => ({ day: d, words: sum(rs, 'words'), checks: sum(rs, 'checks'), costUsd: cost(modelRows.filter((x) => day(x.day) === d)) }));

  const planUsers = (k.get('plan_users') ?? []).filter((r) => num(r.window_days) === days);
  const byPlan = [...groupBy(dayRows, (r) => planOf(r.tier)).entries()].map(([plan, rs]) => ({
    plan,
    users: sum(planUsers.filter((p) => planOf(p.tier) === plan), 'users'),
    words: sum(rs, 'words'),
    costUsd: cost(modelRows.filter((x) => planOf(x.tier) === plan)),
  }));

  return wrap(m, {
    daily,
    byPlan,
    byFeature: [...groupBy(dayRows, (r) => str(r.feature) ?? 'unknown').entries()]
      .map(([feature, rs]) => ({ feature, words: sum(rs, 'words'), requests: sum(rs, 'requests') }))
      .sort((a, b) => b.requests - a.requests),
    byPlatform: [...groupBy(dayRows, (r) => platformOf(r.platform)).entries()]
      .map(([platform, rs]) => ({ platform, words: sum(rs, 'words'), requests: sum(rs, 'requests') }))
      .sort((a, b) => b.requests - a.requests),
    nearLimit: (k.get('heavy') ?? [])
      .map((r) => ({ uid: String(plain(r.uid)), email: null, displayName: null, plan: planOf(r.tier), words: num(r.words_period), limit: num(r.word_limit) }))
      .sort((a, b) => b.words / (b.limit || 1) - a.words / (a.limit || 1)),
  });
}

export function paymentsFrom(rows: readonly Row[], days: number, now: Date): AnalyticsResponse<Payments> {
  const m = meta(rows, now, 'agg_usage', days);
  const since = addDays((m.computedAt ?? now.toISOString()).slice(0, 10), -days);
  const pay = rows.filter((r) => str(r.kind) === 'payment' && day(r.day) >= since);
  const clientEvents = [...groupBy(pay, (r) => `${str(r.feature)}\u0000${str(r.platform)}`).values()]
    .map((rs) => ({ event: String(plain(rs[0].feature)), platform: platformOf(rs[0].platform), count: sum(rs, 'requests') }))
    .sort((a, b) => b.count - a.count);
  return wrap(m, { status: 'not_wired', clientEvents });
}

// ─── Errors ───────────────────────────────────────────────────────────────────

export function errorsFrom(rows: readonly Row[], days: number, now: Date): AnalyticsResponse<Errors> {
  const m = meta(rows, now, 'agg_errors', days);
  const since = addDays((m.computedAt ?? now.toISOString()).slice(0, 10), -days);
  const k = groupBy(rows, (r) => str(r.kind));
  const inWindow = (r: Row) => num(r.window_days) === days;
  const byCount = <T extends { count: number }>(xs: T[]) => xs.sort((a, b) => b.count - a.count);
  return wrap(m, {
    daily: (k.get('daily') ?? [])
      .filter((r) => day(r.day) >= since)
      .map((r) => ({ day: day(r.day), client: num(r.client), ai: num(r.ai), server5xx: num(r.server_5xx) }))
      .sort((a, b) => a.day.localeCompare(b.day)),
    client: byCount(
      (k.get('client') ?? []).filter(inWindow).map((r) => ({
        code: str(r.code) ?? String(plain(r.event)),
        screen: str(r.screen),
        platform: platformOf(r.platform),
        appVersion: str(r.app_version),
        count: num(r.n),
        users: num(r.users),
      })),
    ),
    ai: byCount((k.get('ai_failures') ?? []).filter(inWindow).map((r) => ({ provider: str(r.provider) ?? 'unknown', errorCode: str(r.code) ?? 'unknown', count: num(r.n) }))),
    server: byCount((k.get('server_5xx') ?? []).filter(inWindow).map((r) => ({ endpoint: str(r.feature) ?? 'unknown', status: num(r.status), count: num(r.n) }))),
  });
}

// ─── Where visitors come from ─────────────────────────────────────────────────

/** Visits and next steps of agg_visit_sources rows. */
function visitCounts(rows: readonly Row[]): VisitCounts {
  return {
    visits: sum(rows, 'sessions'),
    freeTry: sum(rows, 'free_try'),
    freeTryLimit: sum(rows, 'free_try_limit'),
    signupStarted: sum(rows, 'signup_started'),
    signInChosen: sum(rows, 'sign_in_chosen'),
    signedInAtStart: rows.reduce((s, r) => s + (plain(r.signed_in) === true || plain(r.signed_in) === 'true' ? num(r.sessions) : 0), 0),
  };
}

const zeroChannels = (): Record<VisitChannel, number> => Object.fromEntries(VISIT_CHANNELS.map((c) => [c, 0])) as Record<VisitChannel, number>;

/**
 * agg_visit_sources → VisitSources for the last `days` days (the job's day included). `channel`
 * narrows the trend and the top lists; byChannel always compares all channels.
 */
export function visitSourcesFrom(rows: readonly Row[], q: { days: number; channel?: VisitChannel }, now: Date): AnalyticsResponse<VisitSources> {
  const m = meta(rows, now, 'agg_visit_sources', q.days);
  const lastDay = (m.computedAt ?? now.toISOString()).slice(0, 10);
  const firstDay = addDays(lastDay, -(q.days - 1));
  const inWindow = rows.filter((r) => channelOf(r.channel) !== null && day(r.day) >= firstDay && day(r.day) <= lastDay);
  const picked = q.channel ? inWindow.filter((r) => channelOf(r.channel) === q.channel) : inWindow;
  const top = <T extends VisitCounts>(xs: T[]) => xs.sort((a, b) => b.visits - a.visits).slice(0, VISIT_TOP);

  const byDay = new Map<string, Record<VisitChannel, number>>();
  if (m.computedAt) for (let d = firstDay; d <= lastDay; d = addDays(d, 1)) byDay.set(d, zeroChannels());
  for (const r of picked) {
    const counts = byDay.get(day(r.day));
    if (counts) counts[channelOf(r.channel)!] += num(r.sessions);
  }

  return wrap(m, {
    channel: q.channel ?? null,
    byChannel: top(
      [...groupBy(inWindow, (r) => channelOf(r.channel)!).entries()].map(([channel, rs]) => ({ channel, ...visitCounts(rs) })),
    ),
    daily: [...byDay.entries()].map(([d, byChannel]) => ({ day: d, visits: Object.values(byChannel).reduce((a, b) => a + b, 0), byChannel })),
    sources: top(
      [...groupBy(picked, (r) => `${str(r.channel)}\u0000${str(r.source)}`).values()].map((rs) => ({
        source: str(rs[0].source) ?? 'other',
        channel: channelOf(rs[0].channel)!,
        ...visitCounts(rs),
      })),
    ),
    landings: top([...groupBy(picked, (r) => str(r.landing) ?? '(other)').entries()].map(([landing, rs]) => ({ landing, ...visitCounts(rs) }))),
    campaigns: top(
      [...groupBy(picked.filter((r) => str(r.channel) === 'campaign'), (r) => `${str(r.source)}\u0000${str(r.medium)}\u0000${str(r.campaign)}`).values()].map((rs) => ({
        source: str(rs[0].source) ?? 'other',
        medium: str(rs[0].medium),
        campaign: str(rs[0].campaign),
        ...visitCounts(rs),
      })),
    ),
    totals: visitCounts(picked),
  });
}
