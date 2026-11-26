/**
 * health_features: one row per consenting user (latest users_daily) with the inputs of the
 * explainable health score (health.ts). Read 35 days of events, 30 of feedback. A check is counted
 * once (the server's request, not also the app's check_requested).
 *
 * days_since_last_check: days since the last check; for an account older than 14 days with no
 * check in the window, the window length (35), so long silence still counts as inactivity.
 */
import { CHECK_FEATURES, ERROR_EVENTS, IS_SERVER_CHECK, LATEST_USERS_CTE, type AggDefinition } from './common';

export const HEALTH_FEATURES: AggDefinition = {
  name: 'health',
  version: 1,
  mode: 'rows',
  params: { days: 35, check_features: CHECK_FEATURES, error_events: ERROR_EVENTS },
  sql: `
WITH ${LATEST_USERS_CTE},
ev AS (
  SELECT user_id, event, ts, props
  FROM {{events}}
  WHERE ts >= TIMESTAMP_SUB(@now, INTERVAL @days DAY)
    AND user_id IS NOT NULL
),
checks AS (
  SELECT
    user_id,
    COUNTIF(ts >= TIMESTAMP_SUB(@now, INTERVAL 7 DAY)) AS checks_this_week,
    COUNTIF(ts < TIMESTAMP_SUB(@now, INTERVAL 7 DAY)) / 4 AS baseline_weekly,
    MAX(ts) AS last_check_at
  FROM ev
  WHERE ${IS_SERVER_CHECK}
  GROUP BY user_id
),
signals AS (
  SELECT
    user_id,
    COUNTIF(event IN UNNEST(@error_events) AND ts >= TIMESTAMP_SUB(@now, INTERVAL 14 DAY)) AS errors_seen_14d,
    COUNTIF(event = 'purchase_failed' AND ts >= TIMESTAMP_SUB(@now, INTERVAL 30 DAY)) AS failed_payments_30d
  FROM ev
  GROUP BY user_id
),
fb AS (
  SELECT user_id, COUNTIF(rating = 'down') AS bad_feedback_30d
  FROM {{feedback}}
  WHERE ts >= TIMESTAMP_SUB(@now, INTERVAL 30 DAY)
    AND user_id IS NOT NULL
  GROUP BY user_id
)
SELECT
  u.uid,
  u.plan,
  u.signup_platform AS platform,
  u.country_stated AS country,
  DATE_DIFF(DATE(@now), u.created_day, DAY) AS tenure_days,
  IFNULL(c.checks_this_week, 0) AS checks_this_week,
  IFNULL(c.baseline_weekly, 0) AS baseline_weekly,
  CASE
    WHEN c.last_check_at IS NOT NULL THEN DATE_DIFF(DATE(@now), DATE(c.last_check_at), DAY)
    WHEN DATE_DIFF(DATE(@now), u.created_day, DAY) >= 14 THEN @days
    ELSE NULL
  END AS days_since_last_check,
  c.last_check_at,
  SAFE_DIVIDE(IF(u.word_period = 'day', u.words_today, u.words_month), u.word_limit) AS word_share,
  IFNULL(f.bad_feedback_30d, 0) AS bad_feedback_30d,
  IFNULL(s.errors_seen_14d, 0) AS errors_seen_14d,
  IFNULL(s.failed_payments_30d, 0) AS failed_payments_30d,
  u.plan != 'free' AS paying
FROM latest_users AS u
LEFT JOIN checks AS c ON c.user_id = u.uid
LEFT JOIN signals AS s ON s.user_id = u.uid
LEFT JOIN fb AS f ON f.user_id = u.uid
`,
};
