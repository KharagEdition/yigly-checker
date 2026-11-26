/**
 * funnel → agg_funnel (plan §6): people per step, by first-seen ISO week, platform, country,
 * heard_from and UTM source, over the last 90 days.
 *
 * A person is the account id, or the anonymous id mapped to an account through
 * analytics.identities, or else the anonymous id. Only events with an id count (consenting users
 * and signed-out visitors). Accounts created before the window are left out (not new people).
 *
 * Steps are "reached": a person counts at a step if they did it or any later step, because some
 * apps do not send every step (Android has no signup_started). Steps after sign-up need an account,
 * so an anonymous free try is not a "first check".
 */
import { CHECK_FEATURES, IS_CHECK, LATEST_USERS_CTE, type AggDefinition } from './common';

export const FUNNEL: AggDefinition = {
  name: 'funnel',
  version: 1,
  mode: 'table',
  table: 'agg_funnel',
  params: { days: 90, check_features: CHECK_FEATURES },
  sql: `
WITH id_map AS (
  -- An anon id seen with several accounts (shared device) goes to the first one, the same every run.
  SELECT anon_id, ARRAY_AGG(user_id ORDER BY first_seen, user_id LIMIT 1)[OFFSET(0)] AS user_id
  FROM {{identities}}
  GROUP BY anon_id
),
ev AS (
  SELECT
    COALESCE(e.user_id, m.user_id, CONCAT('anon:', e.anon_id)) AS person,
    e.event, e.ts, e.platform, e.country, e.props
  FROM {{events}} AS e
  LEFT JOIN id_map AS m ON e.anon_id = m.anon_id
  WHERE e.ts >= TIMESTAMP_SUB(@now, INTERVAL @days DAY)
    AND (e.user_id IS NOT NULL OR e.anon_id IS NOT NULL)
),
people AS (
  SELECT
    person,
    MIN(ts) AS first_ts,
    ARRAY_AGG(IF(platform = 'server', NULL, platform) IGNORE NULLS ORDER BY ts LIMIT 1)[SAFE_OFFSET(0)] AS platform,
    ARRAY_AGG(country IGNORE NULLS ORDER BY ts LIMIT 1)[SAFE_OFFSET(0)] AS country,
    ARRAY_AGG(JSON_VALUE(props, '$.utm_source') IGNORE NULLS ORDER BY ts LIMIT 1)[SAFE_OFFSET(0)] AS utm_source,
    LOGICAL_OR(event = 'signup_started') AS did_signup_started,
    MIN(IF(event = 'user_signed_up', ts, NULL)) AS signup_event_ts,
    LOGICAL_OR(${IS_CHECK}) AS did_check,
    LOGICAL_OR(event = 'suggestion_accepted') AS did_accept,
    LOGICAL_OR(event = 'paywall_viewed') AS did_paywall,
    LOGICAL_OR(event = 'purchase_completed') AS did_purchase
  FROM ev
  GROUP BY person
),
${LATEST_USERS_CTE},
-- The sign-up time comes from the account (users_daily.created_at, consenting users): the
-- user_signed_up event fires before the profile exists, so it never carries a user id.
signed AS (
  SELECT p.person, COALESCE(u.created_at, p.signup_event_ts) AS signed_up_ts, u.created_day, u.heard_from
  FROM people AS p
  LEFT JOIN latest_users AS u ON u.uid = p.person
),
active AS (
  SELECT s.person,
    LOGICAL_OR(e.ts >= TIMESTAMP_ADD(s.signed_up_ts, INTERVAL 1 DAY)
               AND e.ts < TIMESTAMP_ADD(s.signed_up_ts, INTERVAL 7 DAY)) AS did_active
  FROM signed AS s
  JOIN ev AS e USING (person)
  WHERE s.signed_up_ts IS NOT NULL
  GROUP BY s.person
),
flags AS (
  SELECT
    p.*,
    IFNULL(a.did_active, FALSE) AS did_active,
    s.heard_from,
    (s.signed_up_ts IS NOT NULL OR NOT STARTS_WITH(p.person, 'anon:')) AS has_account,
    (s.created_day IS NOT NULL AND s.created_day < DATE(TIMESTAMP_SUB(@now, INTERVAL @days DAY))) AS old_account
  FROM people AS p
  JOIN signed AS s USING (person)
  LEFT JOIN active AS a USING (person)
),
reached AS (
  SELECT
    DATE_TRUNC(DATE(first_ts), ISOWEEK) AS week,
    platform, country, heard_from, utm_source,
    has_account AND did_purchase AS s8,
    has_account AND (did_paywall OR did_purchase) AS s7,
    has_account AND (did_active OR did_paywall OR did_purchase) AS s6,
    has_account AND (did_accept OR did_active OR did_paywall OR did_purchase) AS s5,
    has_account AND (did_check OR did_accept OR did_active OR did_paywall OR did_purchase) AS s4,
    has_account AS s3,
    did_signup_started OR has_account AS s2
  FROM flags
  WHERE NOT old_account
)
SELECT
  week, platform, country, heard_from, utm_source,
  COUNT(*) AS visit,
  COUNTIF(s2) AS signup_started,
  COUNTIF(s3) AS signed_up,
  COUNTIF(s4) AS first_check,
  COUNTIF(s5) AS first_accept,
  COUNTIF(s6) AS active_d2_7,
  COUNTIF(s7) AS paywall_viewed,
  COUNTIF(s8) AS purchase_completed,
  @now AS computed_at,
  @sql_version AS sql_version
FROM reached
GROUP BY week, platform, country, heard_from, utm_source
`,
};
