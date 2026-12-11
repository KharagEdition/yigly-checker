/**
 * Where website visitors come from (sql/visit-sources.sql.ts → agg_visit_sources): the query counts
 * visits per day and label set; this file checks each label and merges the counts. Pure.
 *
 * Labels come from a public endpoint (POST /v1/events), so they are checked again here: a channel
 * must be one of the six the website sends, a source / medium / campaign a short host-or-label
 * (lower case letters, digits, ".", "_", "-"), a landing page a short path. Anything else cannot be
 * shown as sent: an unknown channel drops the visit, an odd label becomes "other" (or no medium /
 * campaign), an odd path "(other)". The ingest already refuses spaces, "@" and non-ASCII
 * (events.schema.ts TOKEN_VALUE), so no text or email reaches this table.
 */
import type { TableField } from '@google-cloud/bigquery';
import type { VisitChannel } from '../../modules/analytics-admin/contract';

type Row = Record<string, unknown>;

export const VISIT_CHANNELS: readonly VisitChannel[] = ['search', 'ai', 'social', 'campaign', 'referral', 'direct'];

const LABEL = /^[a-z0-9][a-z0-9._-]{0,59}$/;
const PATH = /^\/[A-Za-z0-9_.:/+-]{0,59}$/;
export const OTHER_SOURCE = 'other';
export const OTHER_LANDING = '(other)';
/**
 * Most label sets kept per day. The labels come from a public endpoint, so someone could send
 * thousands of made-up sources or paths; past this many in a day, the least visited are counted
 * together as "other" / "(other)" of their channel. Totals stay exact, and the table (which the
 * dashboard API reads whole) stays small: at most 90 × this many rows.
 */
export const MAX_ROWS_PER_DAY = 1000;

export interface VisitRow {
  day: string;
  channel: VisitChannel;
  source: string;
  medium: string | null;
  campaign: string | null;
  landing: string;
  /** The visit started signed in (a returning user). */
  signed_in: boolean;
  sessions: number;
  free_try: number;
  free_try_limit: number;
  signup_started: number;
  sign_in_chosen: number;
}

export const VISIT_SOURCES_SCHEMA: TableField[] = [
  { name: 'day', type: 'DATE', mode: 'REQUIRED', description: 'UTC day the visit started' },
  { name: 'channel', type: 'STRING', mode: 'REQUIRED', description: 'search | ai | social | campaign | referral | direct' },
  { name: 'source', type: 'STRING', mode: 'REQUIRED', description: 'Referring host or utm_source label' },
  { name: 'medium', type: 'STRING' },
  { name: 'campaign', type: 'STRING' },
  { name: 'landing', type: 'STRING', mode: 'REQUIRED', description: 'Path of the first page' },
  { name: 'signed_in', type: 'BOOL', mode: 'REQUIRED', description: 'The visit started signed in' },
  { name: 'sessions', type: 'INT64', mode: 'REQUIRED' },
  { name: 'free_try', type: 'INT64', mode: 'REQUIRED', description: 'Visits that used a free try' },
  { name: 'free_try_limit', type: 'INT64', mode: 'REQUIRED', description: 'Visits that hit the free-try limit' },
  { name: 'signup_started', type: 'INT64', mode: 'REQUIRED', description: 'Visits that opened sign-up' },
  { name: 'sign_in_chosen', type: 'INT64', mode: 'REQUIRED', description: 'Visits that chose a sign-in method' },
  { name: 'computed_at', type: 'TIMESTAMP', mode: 'REQUIRED' },
  { name: 'sql_version', type: 'STRING', mode: 'REQUIRED' },
];

function value(v: unknown): unknown {
  return v !== null && typeof v === 'object' && 'value' in (v as object) ? (v as { value: unknown }).value : v;
}
const text = (v: unknown): string | null => {
  const s = value(v);
  return typeof s === 'string' && s.trim() ? s.trim() : null;
};
const count = (v: unknown): number => {
  const n = Number(value(v) ?? 0);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
};
const yes = (v: unknown): boolean => value(v) === true || value(v) === 'true';

export function channelOf(v: unknown): VisitChannel | null {
  const c = text(v)?.toLowerCase();
  return c && (VISIT_CHANNELS as readonly string[]).includes(c) ? (c as VisitChannel) : null;
}

/** A source, medium or campaign as shown: lower case, a known shape, else `fallback`. */
export function labelOf<T extends string | null>(v: unknown, fallback: T): string | T {
  const s = text(v)?.toLowerCase().slice(0, 60);
  return s && LABEL.test(s) ? s : fallback;
}

export function landingOf(v: unknown): string {
  const s = text(v);
  if (!s) return OTHER_LANDING;
  // "/tools/x/" and "/tools/x" are the same page.
  const path = s.length > 1 ? s.replace(/\/+$/, '') || '/' : s;
  return PATH.test(path) ? path : OTHER_LANDING;
}

/** One query row (a day, a label set and four yes/no next steps) → a checked visit row, or null. */
export function toVisitRow(r: Row): VisitRow | null {
  const channel = channelOf(r.channel);
  const sessions = count(r.sessions);
  const day = String(value(r.day) ?? '').slice(0, 10);
  if (!channel || !sessions || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  return {
    day,
    channel,
    source: channel === 'direct' ? 'direct' : labelOf(r.source, OTHER_SOURCE),
    medium: labelOf(r.medium, null),
    campaign: labelOf(r.campaign, null),
    landing: landingOf(r.landing),
    signed_in: yes(r.signed_in),
    sessions,
    free_try: yes(r.used_free_try) ? sessions : 0,
    free_try_limit: yes(r.hit_free_try_limit) ? sessions : 0,
    signup_started: yes(r.started_signup) ? sessions : 0,
    sign_in_chosen: yes(r.chose_sign_in) ? sessions : 0,
  };
}

const keyOf = (v: VisitRow): string => [v.day, v.channel, v.source, v.medium, v.campaign, v.landing, v.signed_in].join('\u0000');

function mergeInto(out: Map<string, VisitRow>, v: VisitRow): void {
  const have = out.get(keyOf(v));
  if (!have) {
    out.set(keyOf(v), { ...v });
    return;
  }
  have.sessions += v.sessions;
  have.free_try += v.free_try;
  have.free_try_limit += v.free_try_limit;
  have.signup_started += v.signup_started;
  have.sign_in_chosen += v.sign_in_chosen;
}

/**
 * Checked rows merged per day and label set (the next-step flags are summed into counts). A day
 * with more than `maxPerDay` label sets keeps its most visited ones; the rest are merged per
 * channel under "other" / "(other)".
 */
export function buildVisitRows(rows: readonly Row[], maxPerDay = MAX_ROWS_PER_DAY): VisitRow[] {
  const merged = new Map<string, VisitRow>();
  for (const r of rows) {
    const v = toVisitRow(r);
    if (v) mergeInto(merged, v);
  }
  const byDay = new Map<string, VisitRow[]>();
  for (const v of merged.values()) {
    const list = byDay.get(v.day);
    if (list) list.push(v);
    else byDay.set(v.day, [v]);
  }
  const out: VisitRow[] = [];
  for (const list of byDay.values()) {
    list.sort((a, b) => b.sessions - a.sessions);
    const rest = new Map<string, VisitRow>();
    for (const v of list.slice(maxPerDay)) {
      mergeInto(rest, { ...v, source: v.channel === 'direct' ? 'direct' : OTHER_SOURCE, medium: null, campaign: null, landing: OTHER_LANDING });
    }
    out.push(...list.slice(0, maxPerDay), ...rest.values());
  }
  return out.sort((a, b) => a.day.localeCompare(b.day) || b.sessions - a.sessions);
}
