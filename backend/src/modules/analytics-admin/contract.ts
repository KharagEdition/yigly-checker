/**
 * The analytics dashboard's API contract: every request and response shape of
 * `/v1/admin/analytics/*`. The dashboard (Analytics/) imports this file directly, so it must stay
 * free of imports and runtime dependencies (types and a few constants only).
 *
 * Change it only in a backward-compatible way (add optional fields); for a breaking change bump
 * ANALYTICS_CONTRACT_VERSION and update the dashboard in the same PR.
 *
 * Every response is `{ success: true, data: T }` or `{ success: false, error }` (ApiResponse<T>).
 * Screens that read pre-computed tables carry `freshness` (when the numbers were computed).
 */

export const ANALYTICS_CONTRACT_VERSION = 1;
export const ANALYTICS_API_BASE = '/v1/admin/analytics';

// ─── Envelope ─────────────────────────────────────────────────────────────────

export interface ApiError {
  code: string;
  message: string;
  statusCode: number;
  details?: Record<string, unknown>;
}
export type ApiResponse<T> = { success: true; data: T } | { success: false; error: ApiError };

/**
 * Error codes the dashboard should handle:
 * - INVALID_TOKEN (401): no, expired, revoked or malformed Firebase ID token → sign in again.
 * - FORBIDDEN (403): signed in, but the account's role may not do this.
 * - RATE_LIMIT_EXCEEDED (429): wait a minute.
 * - TEXT_STORE_NOT_READY (501): the encrypted text store is not live yet.
 * - ANALYTICS_UNAVAILABLE (503): BigQuery is not configured on this backend.
 */
export type AnalyticsErrorCode =
  | 'INVALID_TOKEN'
  | 'FORBIDDEN'
  | 'RATE_LIMIT_EXCEEDED'
  | 'VALIDATION_ERROR'
  | 'NOT_FOUND'
  | 'TEXT_STORE_NOT_READY'
  | 'ANALYTICS_UNAVAILABLE';

// ─── Auth ─────────────────────────────────────────────────────────────────────

/**
 * Requests send `Authorization: Bearer <Firebase ID token>` from a Google sign-in
 * (`firebase.auth().currentUser.getIdToken()`). The backend checks the token and the
 * account's role on every request; the X-Admin-Key secret is never used by the dashboard.
 */
export type StaffRole = 'analyst' | 'admin' | 'owner';

/** GET /me */
export interface StaffMe {
  uid: string;
  email: string | null;
  role: StaffRole;
  /** owner/admin: may read one user's text (with a reason) and see risk subjects. */
  canReadText: boolean;
  contractVersion: number;
}

/** POST /texts/:requestId/read — owner/admin only, audited. */
export interface TextReadRequest {
  /** Why the text is read (support ticket, abuse report, …): 10–500 characters, stored in the audit log. */
  reason: string;
}
export interface TextFix {
  ruleId?: string;
  errorType?: string;
  original: string;
  replacement: string;
  start: number;
  end: number;
}
export interface TextReadResult {
  requestId: string;
  ts: string;
  uid: string | null;
  input: string;
  output: string | null;
  rulesFixes: TextFix[];
  aiFixes: TextFix[];
  /** Adult with research consent at the time: may be used to improve rules. */
  researchOk: boolean;
  under18: boolean;
}

// ─── Freshness and filters ────────────────────────────────────────────────────

export interface Freshness {
  /** When the job computed these numbers (ISO), null when the table is empty or missing. */
  computedAt: string | null;
  ageMinutes: number | null;
  /** True when older than the job's schedule allows (hourly jobs: > 3 h). */
  stale: boolean;
  /** Version of the SQL that produced the table, e.g. "funnel@2". */
  sqlVersion: string | null;
}

export type WithFreshness<T> = T & { freshness: Freshness };

/** Common query parameters. `days`: 7, 28 or 90 (default 28). `platform`: web, android, ios, desktop, extension. */
export interface RangeQuery {
  days?: 7 | 28 | 90;
  platform?: string;
}

// ─── Overview ─────────────────────────────────────────────────────────────────

export type KpiKey =
  | 'active_users'
  | 'signups'
  | 'checks'
  | 'words'
  | 'client_errors'
  | 'ai_failures'
  | 'bad_feedback'
  | 'p95_latency_ms';

export interface Kpi {
  key: KpiKey;
  /** Yesterday (UTC). */
  value: number;
  /** Mean of the 7 days before yesterday. */
  baseline: number;
  changePct: number | null;
  /** Last 28 days, oldest first, for a sparkline. */
  series: Array<{ day: string; value: number }>;
}

export interface AttentionItem {
  metric: KpiKey;
  window: 'day' | 'week';
  current: number;
  baseline: number;
  changePct: number | null;
  /** How unusual the change is against the baseline's day-to-day spread (null when too few days). */
  zScore: number | null;
  direction: 'up' | 'down';
  /** Whether the change is good news (e.g. errors down). */
  good: boolean;
  severity: 'info' | 'warn' | 'alert';
  /** One sentence, e.g. "AI failures 42 yesterday vs 8/day the week before (+425%)". */
  why: string;
}

/** GET /overview */
export type OverviewResponse = WithFreshness<{ kpis: Kpi[]; attention: AttentionItem[] }>;

// ─── Funnel ───────────────────────────────────────────────────────────────────

export const FUNNEL_STEPS = [
  'visit',
  'signup_started',
  'signed_up',
  'first_check',
  'first_accept',
  'active_day_2_7',
  'paywall_viewed',
  'purchase_completed',
] as const;
export type FunnelStepKey = (typeof FUNNEL_STEPS)[number];

export interface FunnelStep {
  key: FunnelStepKey;
  people: number;
  /** Share of the previous step (null for the first). */
  fromPrevious: number | null;
  /** Share of the first step. */
  fromStart: number | null;
}

export interface FunnelComparison {
  /** Two segments compared on one step's conversion from the previous step. */
  step: FunnelStepKey;
  a: { segment: string; people: number; converted: number; rate: number };
  b: { segment: string; people: number; converted: number; rate: number };
  /** Two-proportion z-test. */
  z: number | null;
  pValue: number | null;
  verdict: 'a_better' | 'b_better' | 'no_difference' | 'too_early';
}

/** GET /funnel?days=&platform=&segment=platform|country|heard_from|utm_source */
export type FunnelResponse = WithFreshness<{
  steps: FunnelStep[];
  byWeek: Array<{ week: string; steps: FunnelStep[] }>;
  segments: Array<{ segment: string; steps: FunnelStep[] }>;
  /** The two largest segments compared at each step. */
  comparisons: FunnelComparison[];
}>;

// ─── Retention and health ─────────────────────────────────────────────────────

export interface RetentionCohort {
  /** Monday of the sign-up week (YYYY-MM-DD). */
  cohortWeek: string;
  size: number;
  /** active[w] = users with at least one check in week w after sign-up (w = 0…12); null = not reached yet. */
  active: Array<number | null>;
  rates: Array<number | null>;
}

/** GET /retention?platform= */
export type RetentionResponse = WithFreshness<{ cohorts: RetentionCohort[] }>;

export type HealthBand = 'healthy' | 'watch' | 'at_risk';

export type HealthReasonCode =
  | 'usage_drop'
  | 'inactive_days'
  | 'near_word_limit'
  | 'bad_feedback'
  | 'errors_seen'
  | 'failed_payment'
  | 'new_user_no_check';

export interface HealthReason {
  code: HealthReasonCode;
  /** Points taken off 100. */
  points: number;
  /** e.g. "2 checks this week vs 11/week over the 4 weeks before". */
  detail: string;
}

export interface HealthUser {
  /** Only users with analytics consent appear (consent rule D3). */
  uid: string;
  score: number;
  band: HealthBand;
  reasons: HealthReason[];
  tier: string | null;
  lastCheckAt: string | null;
  checksThisWeek: number;
  baselineWeekly: number;
}

/** GET /health?band=&limit= (limit ≤ 200, sorted by score ascending) */
export type HealthResponse = WithFreshness<{
  summary: Record<HealthBand, number> & { total: number };
  users: HealthUser[];
}>;

// ─── Rules vs AI ──────────────────────────────────────────────────────────────

export interface RulesLanguageSummary {
  language: string;
  checks: number;
  both: number;
  rulesOnly: number;
  aiOnly: number;
  /** both / (both + rulesOnly): how often the AI agreed with a rule fix. */
  agreement: number | null;
}

export interface RuleQuality {
  language: string;
  ruleId: string;
  errorType: string | null;
  both: number;
  rulesOnly: number;
  aiOnly: number;
  agreement: number | null;
  /** rulesOnly / (both + rulesOnly): possible false alarms. */
  falseAlarmRate: number | null;
}

export interface AcceptRate {
  language: string;
  source: 'rules' | 'ai';
  shown: number;
  accepted: number;
  rate: number | null;
}

/** GET /rules-vs-ai?days=&language= */
export type RulesVsAiResponse = WithFreshness<{
  languages: RulesLanguageSummary[];
  rules: RuleQuality[];
  /** AI-only fixes grouped by error type: what the rules miss. */
  misses: Array<{ language: string; errorType: string; count: number }>;
  acceptRates: AcceptRate[];
}>;

// ─── Who and where ────────────────────────────────────────────────────────────

/** GET /who-where?days= */
export type WhoWhereResponse = WithFreshness<{
  /** Stated country (profile) vs the country requests come from (IP). Consenting users only. */
  countries: Array<{ stated: string | null; ip: string | null; users: number }>;
  /** dimension: age_group | gender | occupation | tibetan_level | writes_for | heard_from | country_stated */
  demographics: Array<{ dimension: string; value: string | null; users: number }>;
  /** hour: 0–23 UTC. */
  latency: Array<{ ipCountry: string | null; hour: number; requests: number; p50Ms: number | null; p95Ms: number | null }>;
  aiFailures: Array<{ provider: string | null; hour: number; requests: number; failures: number }>;
}>;

// ─── Bots and abuse ───────────────────────────────────────────────────────────

export type RiskRule =
  | 'requests_per_minute'
  | 'faster_than_typing'
  | 'accounts_per_ip'
  | 'datacenter_ip'
  | 'same_text_many_accounts'
  | 'api_without_app'
  | 'signup_burst';

export interface RiskFlag {
  rule: RiskRule;
  value: number;
  threshold: number;
  /** e.g. "14 accounts used this IP in 24 h (limit 5)". */
  detail: string;
}

export interface RiskSubject {
  kind: 'ip' | 'account';
  /** ip: the IP's HMAC hash (raw IPs never leave the safety layer); account: uid. */
  subject: string;
  score: number;
  flags: RiskFlag[];
  ipCountry: string | null;
  asnOrg: string | null;
  requests: number;
  lastSeen: string | null;
}

/** GET /risk?kind=&limit= — owner/admin only (subjects include uids without analytics consent). */
export type RiskResponse = WithFreshness<{ subjects: RiskSubject[] }>;

// ─── Usage and cost ───────────────────────────────────────────────────────────

/** GET /usage?days=&platform= */
export type UsageResponse = WithFreshness<{
  byDay: Array<{ day: string; tier: string | null; feature: string; platform: string | null; requests: number; users: number; chars: number; words: number }>;
  byModel: Array<{ model: string | null; provider: string | null; requests: number; tokens: number; estCostUsd: number | null }>;
  /** Users closest to their plan's word limit this period (consenting users only). */
  heavyUsers: Array<{ uid: string; tier: string | null; wordsPeriod: number; limit: number | null; share: number | null }>;
}>;

// ─── Errors ───────────────────────────────────────────────────────────────────

/** GET /errors?days=&platform= */
export type ErrorsResponse = WithFreshness<{
  client: Array<{ event: string; platform: string | null; appVersion: string | null; screen: string | null; code: string | null; count: number; users: number }>;
  aiFailures: Array<{ provider: string | null; code: string | null; count: number }>;
  server5xx: Array<{ feature: string | null; status: number; count: number }>;
}>;
