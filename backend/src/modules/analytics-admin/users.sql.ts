/**
 * SQL of the user drill-down (plan §10 step 14): `users/search`, `users/:uid`, `users/:uid/timeline`.
 *
 * Same rules as the screens (warehouse.ts): fixed text, tables only as {{placeholders}}, values only
 * as @parameters, every query on recent partitions only. Consent (D3): every query starts from the
 * newest users_daily snapshot, where only consenting users have a uid, so a user who turned analytics
 * off (or never had it) is not found at all.
 */
import { CHECK_FEATURES, IS_SERVER_CHECK, LATEST_USERS_CTE } from '../../analytics/agg/sql/common';

/** How far back the drill-down reads events, requests and feedback. */
export const DRILL_DAYS = 90;
export const SEARCH_LIMIT = 50;
/** Firestore email-prefix candidates read per search (before the consent filter). */
export const EMAIL_CANDIDATES = 100;
export const TIMELINE_PAGE = 50;
export const IP_HISTORY_LIMIT = 50;
export const FEEDBACK_LIMIT = 20;

/** Newest snapshot rows of consenting users: the most recently active ones, or the given uids. */
export const USERS_SQL = `WITH ${LATEST_USERS_CTE}
SELECT uid, plan, tier, role, snapshot_at AS computed_at, created_at, last_seen_at, signup_platform, signup_ip_country,
  age_group, gender, country_stated, occupation, tibetan_level,
  consent_analytics, consent_marketing, consent_research,
  words_today, words_month, word_period, word_limit
FROM latest_users
WHERE consent_ok AND (ARRAY_LENGTH(@uids) = 0 OR uid IN UNNEST(@uids))
ORDER BY last_seen_at DESC
LIMIT @limit`;

/** Risk flags per account (safety layer) for the given uids. */
export const RISK_COUNT_SQL = `SELECT subject, flags, first_seen, last_seen, computed_at, sql_version
FROM {{safety_agg_risk}}
WHERE kind = 'account' AND subject IN UNNEST(@uids)`;

/** Checks in the last 7 and 28 days (a check counted once, as on the screens). */
export const CHECKS_SQL = `SELECT
  COUNTIF(ts >= TIMESTAMP_SUB(@now, INTERVAL 7 DAY)) AS last7,
  COUNT(*) AS last28
FROM {{events}}
WHERE ts >= TIMESTAMP_SUB(@now, INTERVAL 28 DAY)
  AND user_id = @uid
  AND ${IS_SERVER_CHECK}`;

export const HEALTH_SQL = `SELECT * FROM {{agg_health}} WHERE uid = @uid`;

/** Raw IPs with their location: owner/admin only (the router never runs it for an analyst). */
export const IP_HISTORY_SQL = `SELECT
  ip,
  ANY_VALUE(ip_country) AS ip_country,
  ANY_VALUE(ip_region) AS ip_region,
  ANY_VALUE(ip_city) AS ip_city,
  ANY_VALUE(asn_org) AS asn_org,
  LOGICAL_OR(IFNULL(is_datacenter, FALSE)) AS is_datacenter,
  MIN(ts) AS first_seen,
  MAX(ts) AS last_seen,
  COUNT(*) AS requests
FROM {{safety_requests}}
WHERE ts >= TIMESTAMP_SUB(@now, INTERVAL @days DAY)
  AND uid = @uid
  AND ip IS NOT NULL
GROUP BY ip
ORDER BY last_seen DESC
LIMIT @limit`;

/** Feedback codes only: never comment, input or output text. */
export const FEEDBACK_SQL = `SELECT ts, rating, issues, platform
FROM {{feedback}}
WHERE ts >= TIMESTAMP_SUB(@now, INTERVAL @days DAY)
  AND user_id = @uid
ORDER BY ts DESC
LIMIT @limit`;

/**
 * One timeline page, newest first, keyed by (ts, event_id) so rows sharing a timestamp are neither
 * skipped nor repeated. `has_text` says whether the safety layer stored the text of that request.
 * @cursor_ts / @cursor_id are null for the first page.
 */
export const TIMELINE_SQL = `WITH texts AS (
  SELECT DISTINCT request_id
  FROM {{safety_texts}}
  WHERE ts >= TIMESTAMP_SUB(@now, INTERVAL @days DAY) AND uid = @uid
)
SELECT e.event_id, e.event, e.ts, e.platform, e.props, e.request_id, e.ip_country,
  t.request_id IS NOT NULL AS has_text
FROM {{events}} e
LEFT JOIN texts t ON t.request_id = e.request_id
WHERE e.ts >= TIMESTAMP_SUB(@now, INTERVAL @days DAY)
  AND e.user_id = @uid
  AND (@cursor_ts IS NULL OR e.ts < @cursor_ts OR (e.ts = @cursor_ts AND e.event_id < @cursor_id))
ORDER BY e.ts DESC, e.event_id DESC
LIMIT @limit`;

export const CHECK_PARAMS = { check_features: CHECK_FEATURES };
