/**
 * Pure mapping for the user drill-down: BigQuery rows (+ the Firestore user record) → contract
 * shapes. No I/O here, so every rule is unit-tested: what counts as a check, which props may be
 * shown (codes only, never text), the timeline cursor, the feedback codes.
 */
import { json, num, planOf, plain, str, toIso } from '../../analytics/agg/screens';
import type { FiredRule } from '../../analytics/agg/risk';
import type {
  FeedbackItem,
  HealthDeduction,
  IpLocation,
  Platform,
  RiskFlag,
  TimelineItem,
  TimelineKind,
  UserDetail,
  UserHit,
} from './contract';

type Row = Record<string, unknown>;

/** Name and email from Firestore `users/{uid}` (the analytics tables hold neither). */
export interface DirectoryEntry {
  uid: string;
  email: string | null;
  name: string | null;
}

const PLATFORMS: readonly Platform[] = ['web', 'android', 'ios', 'desktop', 'extension', 'server'];
export const platformOrNull = (v: unknown): Platform | null => {
  const p = str(v);
  return p && (PLATFORMS as readonly string[]).includes(p) ? (p as Platform) : null;
};
const nonEmpty = (v: string | null | undefined): string | null => (v && v.trim() ? v : null);

// ─── search ────────────────────────────────────────────────────────────────────

/** Query kinds: an email (or its start), an exact uid, or empty (most recently active). */
export type SearchQuery = { kind: 'recent' } | { kind: 'uid'; uid: string } | { kind: 'email'; prefix: string };

/** Timestamps the cursor may carry: ISO UTC with up to nanoseconds, as BigQuery writes them. */
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?Z$/;

export const UID_RE = /^[A-Za-z0-9_-]{1,128}$/;

/**
 * Firestore has no substring search, so names are not searchable: an `@` or a dot means an email
 * prefix; otherwise a uid-shaped query is tried as a uid and as an email prefix.
 */
export function parseSearch(q: string): SearchQuery[] {
  const t = q.trim();
  if (!t) return [{ kind: 'recent' }];
  const lower = t.toLowerCase();
  if (t.includes('@') || t.includes('.')) return [{ kind: 'email', prefix: lower }];
  return UID_RE.test(t) ? [{ kind: 'uid', uid: t }, { kind: 'email', prefix: lower }] : [{ kind: 'email', prefix: lower }];
}

export function hitsFrom(userRows: readonly Row[], directory: ReadonlyMap<string, DirectoryEntry>, riskRows: readonly Row[]): UserHit[] {
  const flags = new Map<string, number>();
  for (const r of riskRows) flags.set(String(plain(r.subject)), json<FiredRule[]>(r.flags, []).length);
  return userRows.map((r) => {
    const uid = String(plain(r.uid));
    const d = directory.get(uid);
    return {
      uid,
      email: nonEmpty(d?.email),
      displayName: nonEmpty(d?.name),
      plan: planOf(r.plan ?? r.tier),
      createdAt: toIso(r.created_at) ?? '',
      lastSeenAt: toIso(r.last_seen_at),
      country: str(r.signup_ip_country) ?? str(r.country_stated),
      riskFlags: flags.get(uid) ?? 0,
    };
  });
}

// ─── detail ────────────────────────────────────────────────────────────────────

export function riskFlagsFrom(riskRows: readonly Row[]): RiskFlag[] {
  return riskRows.flatMap((r) =>
    json<FiredRule[]>(r.flags, []).map((f) => ({
      rule: f.rule,
      label: f.label,
      detail: f.detail,
      firstSeen: toIso(r.first_seen) ?? toIso(r.last_seen) ?? '',
      lastSeen: toIso(r.last_seen) ?? '',
    })),
  );
}

export function ipHistoryFrom(rows: readonly Row[]): IpLocation[] {
  return rows.map((r) => ({
    ip: String(plain(r.ip)),
    country: str(r.ip_country),
    region: str(r.ip_region),
    city: str(r.ip_city),
    asnOrg: str(r.asn_org),
    isDatacenter: plain(r.is_datacenter) === true,
    firstSeen: toIso(r.first_seen) ?? '',
    lastSeen: toIso(r.last_seen) ?? '',
    requests: num(r.requests),
  }));
}

/** Thumbs up/down → 5/1 (the contract allows 1–5); the first issue code is the reason. Never the comment. */
export function feedbackFrom(rows: readonly Row[]): FeedbackItem[] {
  return rows.map((r) => {
    const rating = str(r.rating);
    const issues = json<unknown[]>(r.issues, []);
    const first = issues.map((i) => str(i)).find((i): i is string => !!i && SAFE_CODE.test(i));
    return {
      ts: toIso(r.ts) ?? '',
      rating: rating === 'up' ? 5 : rating === 'down' ? 1 : null,
      reason: first ?? null,
      platform: platformOrNull(r.platform),
    };
  });
}

export interface DetailInput {
  uid: string;
  user: Row;
  directory: DirectoryEntry | undefined;
  /** Firestore role (staff see whether an account is staff). */
  role: string | null;
  checks: Row | undefined;
  health: Row | undefined;
  ipRows: readonly Row[] | null;
  riskRows: readonly Row[];
  feedbackRows: readonly Row[];
}

/** `ipRows: null` = the caller may not see raw IPs (analyst): the list is empty and marked redacted. */
export function detailFrom(i: DetailInput): UserDetail {
  const u = i.user;
  const bool = (v: unknown) => plain(v) === true;
  return {
    uid: i.uid,
    email: nonEmpty(i.directory?.email),
    displayName: nonEmpty(i.directory?.name),
    plan: planOf(u.plan ?? u.tier),
    role: i.role ?? str(u.role) ?? 'user',
    createdAt: toIso(u.created_at) ?? '',
    lastSeenAt: toIso(u.last_seen_at),
    signupPlatform: platformOrNull(u.signup_platform),
    profile: {
      ageGroup: str(u.age_group),
      gender: str(u.gender),
      country: str(u.country_stated),
      occupation: str(u.occupation),
      tibetanLevel: str(u.tibetan_level),
      consent: { analytics: bool(u.consent_analytics), marketing: bool(u.consent_marketing), research: bool(u.consent_research) },
    },
    words: {
      today: num(u.words_today),
      month: num(u.words_month),
      // Only a monthly limit is a "month limit"; daily limits (free plan) are not comparable.
      monthLimit: str(u.word_period) === 'month' && plain(u.word_limit) !== null ? num(u.word_limit) : null,
    },
    checks: { last7: num(i.checks?.last7), last28: num(i.checks?.last28) },
    health: i.health ? { score: num(i.health.score), deductions: json<HealthDeduction[]>(i.health.deductions, []) } : null,
    ipHistory: i.ipRows ? ipHistoryFrom(i.ipRows) : [],
    ipHistoryRedacted: i.ipRows === null,
    riskFlags: riskFlagsFrom(i.riskRows),
    feedback: feedbackFrom(i.feedbackRows),
  };
}

// ─── timeline ──────────────────────────────────────────────────────────────────

const KIND_BY_EVENT: Record<string, TimelineKind> = {
  api_request: 'check',
  check_requested: 'check',
  user_signed_up: 'signin',
  user_logged_in: 'signin',
  sign_in_method_selected: 'signin',
  feedback_submitted: 'feedback',
  feedback_prompt_shown: 'feedback',
  error_shown: 'error',
  client_error: 'error',
  ai_failed: 'error',
  rate_limited: 'error',
  word_limit_reached: 'error',
  plan_selected: 'plan',
  paywall_viewed: 'plan',
  purchase_started: 'plan',
  purchase_failed: 'plan',
  purchase_completed: 'plan',
};

export function timelineKind(event: string): TimelineKind {
  return KIND_BY_EVENT[event] ?? 'event';
}

/** Short codes only: a value must look like an identifier or a number, never free text. */
const SAFE_CODE = /^[A-Za-z0-9_.:/@+-]{1,64}$/;
/** Keys whose string values could hold user text, however code-like they look. */
const NEVER_KEYS = /text|input|output|comment|message|query|content|original|replacement|suggestion|word$|^word|term|phrase|value|email|name|title|url|ip$/i;
const MAX_PROPS = 12;

/** Props an event may show staff: scalar, short, code-like, and not under a text-ish key. */
export function safeProps(raw: unknown): Record<string, string | number | boolean | null> {
  const obj = json<Record<string, unknown> | null>(raw, null);
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {};
  const out: Record<string, string | number | boolean | null> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (Object.keys(out).length >= MAX_PROPS) break;
    if (!/^[a-z][a-z0-9_]{0,40}$/i.test(k)) continue;
    // Numbers and booleans cannot carry text (word counts are fine); strings must be codes under a safe key.
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
    else if (typeof v === 'boolean' || v === null) out[k] = v;
    else if (typeof v === 'string' && !NEVER_KEYS.test(k) && SAFE_CODE.test(v)) out[k] = v;
  }
  return out;
}

export function timelineItemFrom(r: Row): TimelineItem {
  const event = String(plain(r.event));
  const props = safeProps(r.props);
  const isRequest = event === 'api_request';
  const feature = typeof props.feature === 'string' ? props.feature : null;
  const item: TimelineItem = {
    ts: toIso(r.ts) ?? '',
    kind: timelineKind(event),
    // A server request reads better as its feature ("grammar") than as "api_request".
    name: isRequest && feature ? feature : event,
    platform: platformOrNull(r.platform),
    props,
    ipCountry: str(r.ip_country),
  };
  const requestId = str(r.request_id);
  if (plain(r.has_text) === true && requestId) item.requestId = requestId;
  return item;
}

export interface Cursor {
  ts: string;
  id: string;
}

export function encodeCursor(c: Cursor): string {
  return Buffer.from(JSON.stringify([c.ts, c.id]), 'utf8').toString('base64url');
}

/** Null for anything that is not a cursor this server made (the route answers 422). */
export function decodeCursor(s: string): Cursor | null {
  if (!/^[A-Za-z0-9_-]{1,300}$/.test(s)) return null;
  try {
    const v = JSON.parse(Buffer.from(s, 'base64url').toString('utf8')) as unknown;
    if (!Array.isArray(v) || v.length !== 2 || typeof v[0] !== 'string' || typeof v[1] !== 'string') return null;
    if (!ISO_UTC.test(v[0]) || Number.isNaN(Date.parse(v[0])) || !/^[A-Za-z0-9_-]{1,128}$/.test(v[1])) return null;
    return { ts: v[0], id: v[1] };
  } catch {
    return null;
  }
}

/** The page plus the cursor of its last row, when the page is full (there may be more). */
export function timelinePage(rows: readonly Row[], pageSize: number): { items: TimelineItem[]; nextCursor: string | null } {
  const items = rows.map(timelineItemFrom);
  const last = rows[rows.length - 1];
  // The raw BigQuery timestamp keeps microseconds; toIso would round to ms and repeat or skip rows.
  const lastTs = last ? str(last.ts) : null;
  const nextCursor = rows.length >= pageSize && last && lastTs ? encodeCursor({ ts: lastTs, id: String(plain(last.event_id)) }) : null;
  return { items, nextCursor };
}
