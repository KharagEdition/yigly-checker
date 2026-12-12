/**
 * Yigly analytics API contract (DRAFT, plan docs/analytics/ANALYTICS-PLAN.md §6–§7).
 *
 * One file both sides import: the backend's `/v1/admin/analytics/*` routes return these shapes and
 * the staff dashboard (`Analytics/`) reads them. Types only, no runtime code, so any TypeScript
 * project can import it without a bundler change.
 *
 * Drafted by the dashboard session on sample data, adopted by the backend (plan §10 steps 11–12).
 * This file lives in the backend (backend/src/modules/analytics-admin/contract.ts) because the
 * backend compiles only src/; the dashboard imports it from here (or through a re-export in
 * shared/analytics-contract). Change it here, in one place, and both sides follow. Additive
 * changes only; a breaking change bumps ANALYTICS_CONTRACT_VERSION.
 *
 * Conventions
 * - Every response is the backend's usual success envelope `{ success: true, data: AnalyticsResponse<T> }`;
 *   errors use the usual `{ success: false, error: { code, message, statusCode, request_id } }`.
 * - Auth: `Authorization: Bearer <Firebase ID token>` from a Google sign-in with a verified email.
 *   The backend accepts only users whose role is `analyst`, `admin` or `owner` (read fresh on every
 *   request) and who are not suspended. Error codes: see AnalyticsErrorCode.
 * - Times are ISO 8601 strings in UTC. Days are `YYYY-MM-DD`, weeks are the Monday `YYYY-MM-DD`.
 * - Counts are integers. Rates are 0..1 fractions (never percentages). Money is USD as a number.
 * - Countries are ISO 3166-1 alpha-2 (`IN`, `US`), `null` when unknown.
 * - No response ever carries typed user text, except `RevealedText` (owner/admin, audited).
 * - Users who did not consent to analytics have no `uid` in analytics data (plan D3); they appear in
 *   counts only.
 */

export const ANALYTICS_CONTRACT_VERSION = 1;

/**
 * - 401 INVALID_TOKEN: token missing, expired, revoked or invalid → refresh once, then sign out.
 * - 403 NOT_STAFF: not a staff role, suspended, or not a verified Google sign-in.
 * - 403 ROLE_REQUIRED: staff, but the route needs owner/admin (bots, revealText).
 * - 422 VALIDATION_ERROR: a bad or unknown query parameter or body field.
 * - 429 RATE_LIMIT_EXCEEDED.
 * - 501 TEXT_STORE_NOT_READY: the encrypted text store is not live yet (revealText).
 * - 503 ANALYTICS_UNAVAILABLE: BigQuery is not configured on this backend.
 */
export type AnalyticsErrorCode =
  | "INVALID_TOKEN"
  | "NOT_STAFF"
  | "ROLE_REQUIRED"
  | "VALIDATION_ERROR"
  | "RATE_LIMIT_EXCEEDED"
  | "TEXT_STORE_NOT_READY"
  | "ANALYTICS_UNAVAILABLE"
  | "NOT_FOUND";

/**
 * Path of each endpoint, relative to the API base URL. `:uid` / `:requestId` are path params; the
 * backend must validate them (Firebase uid / request id charset) and never accept "." or "..".
 * GET unless noted.
 */
export const ANALYTICS_PATHS = {
  me: "/v1/admin/analytics/me",
  overview: "/v1/admin/analytics/overview",
  funnel: "/v1/admin/analytics/funnel",
  retention: "/v1/admin/analytics/retention",
  health: "/v1/admin/analytics/health",
  /** POST `{ q }` (UserSearchRequest): the query is often an email, so it goes in the body, never the URL (router logs keep URLs). */
  usersSearch: "/v1/admin/analytics/users/search",
  user: "/v1/admin/analytics/users/:uid",
  userTimeline: "/v1/admin/analytics/users/:uid/timeline",
  revealText: "/v1/admin/analytics/users/:uid/texts/:requestId/reveal",
  rulesVsAi: "/v1/admin/analytics/rules-vs-ai",
  whoWhere: "/v1/admin/analytics/who-where",
  /** Owner/admin only (subjects include accounts without analytics consent). */
  bots: "/v1/admin/analytics/bots",
  usage: "/v1/admin/analytics/usage",
  errors: "/v1/admin/analytics/errors",
  payments: "/v1/admin/analytics/payments",
  /** `?days=` and optional `?channel=` (VisitChannel): website visits by where they came from. */
  visitSources: "/v1/admin/analytics/visit-sources",
  /** `?days=` (7, 28, 90) and `?by=` (SpeedDim, the breakdown of the daily series; default "task"). */
  speed: "/v1/admin/analytics/speed",
  /** `?days=` (7, 28, 90). */
  afterSlow: "/v1/admin/analytics/after-slow",
} as const;

export type AnalyticsEndpoint = keyof typeof ANALYTICS_PATHS;

// ---------- common ----------

export type StaffRole = "analyst" | "admin" | "owner";
export type Platform = "web" | "android" | "ios" | "desktop" | "extension" | "server";
export type Plan = "free" | "starter" | "premium";

/** Where a number came from and how old it is (shown on every section, Krunch's freshness label). */
export interface ResponseMeta {
  /** When the `agg_*` result was computed (hourly job), or the query ran (drill-downs). Null when the job has not built the table yet (data is then empty). */
  computedAt: string | null;
  /** True when computedAt is older than the job's schedule allows (hourly jobs: 3 h) or null. */
  stale: boolean;
  /** Version of the SQL that produced the numbers, e.g. "funnel@1". */
  sqlVersion: string | null;
  /** The window the numbers cover. */
  window: { from: string; to: string };
  /** Table or query name, e.g. `agg_funnel_weekly`. Shown to staff, never a secret. */
  source: string;
  /** True when the server answered from sample data (never in production). */
  sample?: boolean;
}

export interface AnalyticsResponse<T> {
  meta: ResponseMeta;
  data: T;
}

/**
 * Query filters shared by Funnel, Retention and others. Missing = all. Unknown parameters are refused
 * (422). `days` (7, 28 or 90; default 28) applies to overview, funnel, rulesVsAi, whoWhere, usage,
 * errors and payments; `language` to rulesVsAi; `limit` (≤ 200) to health and bots.
 */
export interface SegmentFilters {
  days?: 7 | 28 | 90;
  platform?: Platform;
  country?: string;
  /** First-touch source: UTM source or `heard_from` code. */
  source?: string;
  /** Sign-up week (Monday). */
  week?: string;
}

/**
 * A user as staff see them in lists. Only users with analytics consent appear (D3). `email` and
 * `displayName` are null in lists built from aggregates (the analytics tables hold no emails); the
 * user drill-down (step 14) fills them.
 */
export interface UserRef {
  uid: string;
  email: string | null;
  displayName: string | null;
}

// ---------- me ----------

export interface StaffMe {
  uid: string;
  email: string | null;
  role: StaffRole;
  /** Owner/admin only: may call `revealText` (plan §7, text access). */
  canRevealText: boolean;
}

// ---------- overview ----------

export type KpiUnit = "count" | "rate" | "words" | "usd" | "ms";

export interface Kpi {
  id: "active_users" | "new_signups" | "checks" | "accept_rate" | "words" | "ai_cost" | string;
  label: string;
  unit: KpiUnit;
  /** Value over the current window (e.g. last 7 days). */
  value: number;
  /** Same measure over the baseline window, `null` when there is no baseline yet. */
  baseline: number | null;
  /** Names the baseline, e.g. "previous 7 days". */
  baselineLabel: string;
  /** Daily values, oldest first, for the sparkline (same window as `value`, may be longer). */
  daily: { day: string; value: number }[];
  /** True when a rise is bad (errors, cost); flips the delta wording. */
  higherIsWorse?: boolean;
}

export type AttentionSeverity = "critical" | "warn" | "info";

export interface AttentionItem {
  id: string;
  severity: AttentionSeverity;
  /** One line: what changed. */
  title: string;
  /** Why it matters / compared with what, e.g. "12 today vs usual 3–5 (last 28 days)". */
  why: string;
  /** Dashboard screen that explains it. */
  screen: "funnel" | "retention" | "users" | "rules" | "where" | "bots" | "usage" | "errors" | "payments";
  /** Optional query for that screen, e.g. `{ platform: "android" }`. */
  params?: Record<string, string>;
  since: string;
}

export interface Overview {
  kpis: Kpi[];
  attention: AttentionItem[];
}

// ---------- funnel ----------

export type FunnelStepId =
  | "visit"
  | "signup_started"
  | "signed_up"
  | "first_check"
  | "first_accept"
  | "active_d2_7"
  | "paywall_viewed"
  | "purchase_completed";

export interface FunnelStep {
  id: FunnelStepId;
  label: string;
  /** Distinct people (anon id before sign-up, merged through `identities`) who reached this step. */
  users: number;
}

export interface ExperimentVariant {
  name: string;
  /** People who entered the experiment's first step. */
  users: number;
  /** People who reached the experiment's goal step. */
  conversions: number;
}

/**
 * An A/B test. The server returns counts; the dashboard computes the verdict (two-proportion z-test
 * with a "too early" floor, Krunch's rule) so the maths is unit-tested in one place.
 */
export interface Experiment {
  id: string;
  name: string;
  /** Goal step, e.g. `first_accept`. */
  goal: FunnelStepId;
  startedAt: string;
  /** First variant is the control. */
  variants: ExperimentVariant[];
}

export interface Funnel {
  steps: FunnelStep[];
  /** Values the filters can take (for the dropdowns). */
  options: { platforms: Platform[]; countries: string[]; sources: string[]; weeks: string[] };
  experiments: Experiment[];
}

// ---------- retention & health ----------

export interface Cohort {
  /** Sign-up week (Monday). */
  week: string;
  size: number;
  /** `active[i]` = users of the cohort with at least one check in week i+1 after sign-up (i = 0..11). Shorter for young cohorts. */
  active: number[];
}

export interface Retention {
  cohorts: Cohort[];
}

/** One reason a user lost health points. `code` is stable; `label` is staff-readable. */
export interface HealthDeduction {
  code:
    | "checks_down"
    | "inactive_days"
    | "near_word_limit"
    | "bad_feedback"
    | "errors_seen"
    | "payment_failed"
    | string;
  label: string;
  points: number;
  /** The evidence, e.g. "3 checks this week vs usual 14". */
  detail: string;
}

export interface AtRiskUser extends UserRef {
  plan: Plan;
  /** 100 = healthy; each deduction subtracts its points (floor 0). */
  score: number;
  deductions: HealthDeduction[];
  lastCheckAt: string | null;
  checksThisWeek: number;
  /** User's own weekly average over the previous 4 weeks. */
  checksBaseline: number;
  platform: Platform | null;
  country: string | null;
}

export interface HealthList {
  users: AtRiskUser[];
}

// ---------- users ----------

export interface UserHit extends UserRef {
  plan: Plan;
  createdAt: string;
  lastSeenAt: string | null;
  country: string | null;
  riskFlags: number;
}

/** POST body of `usersSearch`. Empty `q` = most recently active users. */
export interface UserSearchRequest {
  q: string;
}

export interface UserSearch {
  users: UserHit[];
}

export interface IpLocation {
  /** Raw IP (plan D2). Only in this owner/admin drill-down; aggregates use the IP's hash. */
  ip: string;
  country: string | null;
  region: string | null;
  city: string | null;
  asnOrg: string | null;
  isDatacenter: boolean;
  firstSeen: string;
  lastSeen: string;
  requests: number;
}

export interface RiskFlag {
  /** Stable rule id, e.g. `too_fast`, `many_accounts_ip`, `datacenter_asn`, `same_text_many_accounts`, `api_no_app_events`, `signup_burst`. */
  rule: string;
  label: string;
  /** Which evidence fired the rule. */
  detail: string;
  firstSeen: string;
  lastSeen: string;
}

export interface FeedbackItem {
  ts: string;
  /** e.g. thumbs or 1–5 stars. */
  rating: number | null;
  /** Feedback reason code; free text is never sent here. */
  reason: string | null;
  platform: Platform | null;
}

export interface UserDetail extends UserRef {
  plan: Plan;
  role: string;
  createdAt: string;
  lastSeenAt: string | null;
  signupPlatform: Platform | null;
  /** Stated in the profile. */
  profile: {
    ageGroup: string | null;
    gender: string | null;
    country: string | null;
    occupation: string | null;
    tibetanLevel: string | null;
    consent: { analytics: boolean; marketing: boolean; research: boolean };
  };
  words: { today: number; month: number; monthLimit: number | null };
  checks: { last7: number; last28: number };
  health: { score: number; deductions: HealthDeduction[] } | null;
  /** Owner/admin only; empty for an analyst, with `ipHistoryRedacted: true`. */
  ipHistory: IpLocation[];
  /** True when the caller's role may not see raw IPs (analyst): `ipHistory` is empty on purpose. */
  ipHistoryRedacted?: boolean;
  riskFlags: RiskFlag[];
  feedback: FeedbackItem[];
}

export type TimelineKind = "event" | "check" | "signin" | "feedback" | "plan" | "error";

export interface TimelineItem {
  ts: string;
  kind: TimelineKind;
  /** Event name or a short code, e.g. `suggestion_accepted`, `grammar`. */
  name: string;
  platform: Platform | null;
  /** Short code props only (never text). */
  props: Record<string, string | number | boolean | null>;
  /** Set on checks that have a stored text (safety layer); pass to `revealText`. */
  requestId?: string;
  ipCountry?: string | null;
}

export interface UserTimeline {
  items: TimelineItem[];
  /**
   * Opaque cursor for the next (older) page: pass back as `?cursor=`. The server encodes whatever it
   * needs (e.g. ts + row id) so items sharing a timestamp are neither skipped nor repeated. `null` at the end.
   */
  nextCursor: string | null;
}

/** POST body of `revealText`. The reason is stored in the access log. */
export interface RevealTextRequest {
  reason: string;
}

/** A fix on `RevealedText.input`. `start`/`end` are UTF-16 code-unit offsets (JS string indexes), end exclusive. */
export interface TextFix {
  start: number;
  end: number;
  replacement: string;
  source: "rules" | "ai";
  ruleId?: string;
}

/**
 * Decrypted text. Owner/admin only; `audit_log` is written before the read (no read if that fails),
 * and `safety.text_access_log` by the text store. The reason must be 10–500 characters.
 */
export interface RevealedText {
  requestId: string;
  ts: string;
  input: string;
  output: string | null;
  fixes: TextFix[];
  /** Id of the access-log row written for this read. */
  accessLogId: string;
}

// ---------- rules vs AI ----------

export interface RulesVsAiLanguage {
  language: string;
  checks: number;
  /** Fixes found by both. */
  both: number;
  /** Rules found, AI did not (possible false alarm). */
  rulesOnly: number;
  /** AI found, rules did not (rule miss). */
  aiOnly: number;
  /** Users' accept rate of shown rule fixes / AI fixes (0..1), null when nothing shown. */
  acceptRules: number | null;
  acceptAi: number | null;
}

export interface RulesVsAiRule {
  language: string;
  ruleId: string;
  errorType: string;
  both: number;
  rulesOnly: number;
  shown: number;
  accepted: number;
}

export interface RulesVsAiMiss {
  language: string;
  errorType: string;
  aiOnly: number;
}

export interface RulesVsAi {
  languages: RulesVsAiLanguage[];
  rules: RulesVsAiRule[];
  misses: RulesVsAiMiss[];
}

// ---------- who & where ----------

export interface StatedVsIp {
  stated: string | null;
  ip: string | null;
  users: number;
}

export interface DemographicBreakdown {
  dimension: "age_group" | "gender" | "occupation" | "tibetan_level" | "writes_for" | "heard_from";
  buckets: { label: string; users: number }[];
}

export interface LatencyRow {
  country: string;
  /** Median latency in ms per UTC hour 0..23, `null` when no requests that hour. */
  p50ByHour: (number | null)[];
  requests: number;
}

export interface WhoWhere {
  statedVsIp: StatedVsIp[];
  demographics: DemographicBreakdown[];
  latency: LatencyRow[];
  /** AI requests and failures per provider and UTC hour. */
  aiFailures?: { provider: string | null; hour: number; requests: number; failures: number }[];
}

// ---------- bots & abuse ----------

export interface RiskSubject {
  kind: "ip" | "account";
  /** kind "ip": the IP's HMAC hash (raw IPs never leave the safety layer in aggregates); kind "account": uid. */
  id: string;
  label: string;
  country: string | null;
  asnOrg: string | null;
  isDatacenter: boolean;
}

export interface BotFlag extends RiskFlag {
  subject: RiskSubject;
  /** 0..100, sum of fired rules' weights. */
  score: number;
  requests: number;
  accounts: number;
  blocked: boolean;
}

export interface Bots {
  flags: BotFlag[];
}

// ---------- usage & cost ----------

export interface Usage {
  daily: { day: string; words: number; checks: number; costUsd: number }[];
  byPlan: { plan: Plan; users: number; words: number; costUsd: number }[];
  byFeature: { feature: string; words: number; requests: number }[];
  byPlatform: { platform: Platform; words: number; requests: number }[];
  /** Heavy users near the fair-use or plan limit. */
  nearLimit: (UserRef & { plan: Plan; words: number; limit: number })[];
}

// ---------- errors ----------

export interface Errors {
  daily: { day: string; client: number; ai: number; server5xx: number }[];
  client: { code: string; screen: string | null; platform: Platform; appVersion: string | null; count: number; users: number }[];
  ai: { provider: string; errorCode: string; count: number }[];
  server: { endpoint: string; status: number; count: number }[];
}

// ---------- payments ----------

export interface Payments {
  /** `not_wired` until a payment provider exists (plan §8). */
  status: "not_wired" | "live";
  /** Client events seen so far: plan_selected, purchase_started, purchase_failed. */
  clientEvents: { event: string; platform: Platform; count: number }[];
}

// ---------- where visitors come from ----------

/** Where a website visit came from (Web/landing/src/lib/visit-source.ts). */
export type VisitChannel = "search" | "ai" | "social" | "campaign" | "referral" | "direct";

/**
 * Visits (website sessions that said where they came from) and what those sessions did next.
 * Every count is of visits: a visit that used the free try three times counts once.
 */
export interface VisitCounts {
  visits: number;
  /** Used a free try (`free_try_used`). */
  freeTry: number;
  /** Hit the free-try limit (`free_try_limit_hit`). */
  freeTryLimit: number;
  /** Opened sign-up (`signup_started`). */
  signupStarted: number;
  /** Chose a sign-in method (`sign_in_method_selected`): Google or email. */
  signInChosen: number;
  /**
   * Started already signed in (returning users). Whether an anonymous visit later signed in is not
   * known: the website starts new ids on sign-in, so the two are never linked (by design).
   */
  signedInAtStart: number;
}

export interface VisitSources {
  /** The `channel` filter applied to `daily`, `sources`, `landings` and `campaigns`; null = all. */
  channel: VisitChannel | null;
  /** All channels, in the window (not filtered), most visits first. */
  byChannel: (VisitCounts & { channel: VisitChannel })[];
  /** Every day of the window, oldest first, zero-filled: visits per channel. */
  daily: { day: string; visits: number; byChannel: Record<VisitChannel, number> }[];
  /** Top referring hosts / utm sources, most visits first (at most VISIT_TOP). */
  sources: (VisitCounts & { source: string; channel: VisitChannel })[];
  /** Top first pages, most visits first (at most VISIT_TOP). */
  landings: (VisitCounts & { landing: string })[];
  /** Visits with a utm_source, per source / medium / campaign (at most VISIT_TOP). */
  campaigns: (VisitCounts & { source: string; medium: string | null; campaign: string | null })[];
  totals: VisitCounts;
}

/** Most rows in each top list of VisitSources. */
export const VISIT_TOP = 50;

// ---------- speed (agg_speed, Analytics/docs/SPEED-DASHBOARD.md) ----------

/**
 * What a speed row is broken down by. `all` has the one key "*"; `task` = api_request feature;
 * `language` = detected language; `length` = length bucket (short ≤100, medium ≤500, long ≤1500,
 * xlong chars); `client` = app family from the User-Agent (android, ios, desktop, browser, other,
 * unknown); `model` = the model that answered; `first_model` = the model the chain tried first.
 */
export type SpeedDim = "all" | "task" | "language" | "length" | "client" | "model" | "first_model";

/**
 * Counts and latency percentiles of AI requests (rules-only /quick left out). Percentiles are null
 * when nothing was measured. Fields of later steps (hedging, chunks, streaming, auto_retry) are 0 or
 * null until the backend records them: show "no data yet" then.
 */
export interface SpeedStats {
  requests: number;
  /** status < 400 (a rules answer after an AI failure included). */
  answered: number;
  /** status >= 500, or the rules answered because the AI failed. */
  failed: number;
  /** status 499: the app gave up before the answer. */
  abandoned: number;
  /** Other 4xx (limits, bad input): not in the percentiles. */
  refused: number;
  /** Answered within 1 s / 3 s / 10 s (of `answered`). */
  within1s: number;
  within3s: number;
  within10s: number;
  /** End-to-end server time of answered requests. */
  p50Ms: number | null;
  p90Ms: number | null;
  p95Ms: number | null;
  p99Ms: number | null;
  /** How long people waited: answered + failed + abandoned. */
  waitP50Ms: number | null;
  waitP90Ms: number | null;
  waitP99Ms: number | null;
  /** Time inside model calls (answered requests that called a model). */
  aiP50Ms: number | null;
  aiP95Ms: number | null;
  /** The chain's first model attempt (Step 2). */
  firstAttempts: number;
  firstAttemptP50Ms: number | null;
  firstAttemptP95Ms: number | null;
  /** Requests that went through the model chain (Step 2 records it). */
  chainRequests: number;
  hedgeFired: number;
  /** The hedged second attempt answered first. */
  hedgeWon: number;
  /** Answered by another model than the first one, without a hedge win (the chain fell back). */
  fellBack: number;
  /** No model answered. */
  chainFailed: number;
  rulesFallback: number;
  cacheHits: number;
  /** The app's own silent repeat (same Idempotency-Key). */
  autoRetries: number;
  /** Requests that say whether they streamed (Step 3); `streamed` of those did. */
  streamKnown: number;
  streamed: number;
  /** Requests split into chunks (Step 3), total chunks, and chunks answered from the cache. */
  chunked: number;
  chunks: number;
  chunkCacheHits: number;
  firstChunks: number;
  firstChunkP50Ms: number | null;
  firstChunkP95Ms: number | null;
}

export interface SpeedGroup extends SpeedStats {
  dim: SpeedDim;
  key: string;
  /** Provider of `model` / `first_model` rows, else null. */
  provider: string | null;
}

export interface Speed {
  /** Breakdown of `daily` besides "all". */
  by: SpeedDim;
  /** Per UTC day, oldest first: dim "all" and the `by` breakdown (its 8 busiest keys). */
  daily: (SpeedGroup & { day: string })[];
  /** Over the whole window, every breakdown. */
  groups: SpeedGroup[];
  /** Per UTC hour 0..23 over the window: dim "all" and per answering model. */
  hourly: (SpeedGroup & { hour: number })[];
  /** Week heatmap, all requests: `dow` 1 = Sunday … 7 = Saturday, UTC. */
  weekHour: { dow: number; hour: number; requests: number; p50Ms: number | null; p95Ms: number | null; abandoned: number }[];
}

// ---------- after slow answers (agg_after_slow) ----------

export type AnswerOutcome = "fast" | "slow" | "very_slow" | "failed" | "abandoned";
export type NextAction = "app_retry" | "rerun" | "other_task" | "kept_using" | "left";
export type SlowShareBucket = "none" | "some" | "many" | "most";

export interface AfterSlow {
  /** The thresholds the job used, so labels match the numbers. */
  thresholds: { slowMs: number; verySlowMs: number; retryWindowS: number; sessionGapS: number; returnDays: number };
  /** Answers by outcome and what the same person did next. `dim` all (key "*"), task or client. */
  next: { dim: "all" | "task" | "client"; key: string; outcome: AnswerOutcome; action: NextAction; answers: number; users: number }[];
  /**
   * People with AI answers in the window (before the last `returnDays` days), by the share of their
   * answers that were slow, failed or abandoned (none 0, some ≤ 20 %, many ≤ 50 %, most > 50 %), and
   * how many were active again in the last `returnDays` days. Empty for days = 7.
   */
  comeBack: { bucket: SlowShareBucket; users: number; returned: number; answers: number }[];
}

/** Response data type of each endpoint. */
export interface AnalyticsData {
  me: StaffMe;
  overview: Overview;
  funnel: Funnel;
  retention: Retention;
  health: HealthList;
  usersSearch: UserSearch;
  user: UserDetail;
  userTimeline: UserTimeline;
  revealText: RevealedText;
  rulesVsAi: RulesVsAi;
  whoWhere: WhoWhere;
  bots: Bots;
  usage: Usage;
  errors: Errors;
  payments: Payments;
  visitSources: VisitSources;
  speed: Speed;
  afterSlow: AfterSlow;
}
