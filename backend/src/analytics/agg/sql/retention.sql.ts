/**
 * retention → agg_retention (plan §6): weekly sign-up cohorts of the last 13 ISO weeks (sign-up =
 * users_daily.created_day; the user_signed_up event carries no user id) and how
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
WITH ${LATEST_USERS_CTE},
cohorts AS (
  SELECT
    uid AS user_id,
    DATE_TRUNC(created_day, ISOWEEK) AS cohort_week,
    IFNULL(signup_platform, 'unknown') AS platform,
    country_stated AS country,
    heard_from AS source
  FROM latest_users
  WHERE created_day >= DATE_SUB(DATE_TRUNC(DATE(@now), ISOWEEK), INTERVAL 12 WEEK)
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
