/**
 * retention → agg_retention (plan §6): weekly sign-up cohorts of the last 13 ISO weeks and how
 * many of them made at least one check in week 0…12 after signing up (0 = the sign-up week),
 * by sign-up platform, stated country and heard-from source. Consenting users only
 * (sign-up and checks need the user id). Platform = the sign-up platform from users_daily
 * ('unknown' until the sign-up context is recorded).
 */
import { CHECK_FEATURES, IS_CHECK, LATEST_USERS_CTE, type AggDefinition } from './common';

export const RETENTION: AggDefinition = {
  name: 'retention',
  version: 1,
  mode: 'table',
  table: 'agg_retention',
  // 13 cohort weeks + up to 12 weeks after; ISO weeks start on Monday, so a few days of slack.
  params: { days: 13 * 7 + 7, check_features: CHECK_FEATURES },
  sql: `
WITH signups AS (
  SELECT user_id, MIN(ts) AS signed_up_ts
  FROM {{events}}
  WHERE ts >= TIMESTAMP_SUB(@now, INTERVAL @days DAY)
    AND event = 'user_signed_up'
    AND user_id IS NOT NULL
  GROUP BY user_id
),
${LATEST_USERS_CTE},
cohorts AS (
  SELECT
    s.user_id,
    DATE_TRUNC(DATE(s.signed_up_ts), ISOWEEK) AS cohort_week,
    IFNULL(u.signup_platform, 'unknown') AS platform,
    u.country_stated AS country,
    u.heard_from AS source
  FROM signups AS s
  LEFT JOIN latest_users AS u ON u.uid = s.user_id
  WHERE DATE(s.signed_up_ts) >= DATE_SUB(DATE_TRUNC(DATE(@now), ISOWEEK), INTERVAL 12 WEEK)
),
active_weeks AS (
  SELECT DISTINCT user_id, DATE_TRUNC(DATE(ts), ISOWEEK) AS week
  FROM {{events}}
  WHERE ts >= TIMESTAMP_SUB(@now, INTERVAL @days DAY)
    AND user_id IS NOT NULL
    AND ${IS_CHECK}
),
sizes AS (
  SELECT cohort_week, platform, country, source, COUNT(*) AS size
  FROM cohorts
  GROUP BY cohort_week, platform, country, source
),
counts AS (
  SELECT c.cohort_week, c.platform, c.country, c.source, DATE_DIFF(a.week, c.cohort_week, ISOWEEK) AS week_offset, COUNT(DISTINCT c.user_id) AS active
  FROM cohorts AS c
  JOIN active_weeks AS a ON a.user_id = c.user_id AND a.week >= c.cohort_week
  GROUP BY c.cohort_week, c.platform, c.country, c.source, week_offset
)
SELECT
  s.cohort_week, s.platform, s.country, s.source, s.size, o AS week_offset, IFNULL(k.active, 0) AS active,
  @now AS computed_at,
  @sql_version AS sql_version
FROM sizes AS s
CROSS JOIN UNNEST(GENERATE_ARRAY(0, 12)) AS o
LEFT JOIN counts AS k
  ON k.cohort_week = s.cohort_week AND k.platform = s.platform
  AND k.country IS NOT DISTINCT FROM s.country AND k.source IS NOT DISTINCT FROM s.source
  AND k.week_offset = o
`,
};
