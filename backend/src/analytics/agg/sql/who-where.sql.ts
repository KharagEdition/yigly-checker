/**
 * who_where → agg_who_where (plan §6), one long table with `kind`, computed for each window in
 * @windows (7, 28, 90 days):
 *   country:     stated country (profile) vs the country most of the user's requests came from (IP)
 *   demographic: users active in the window by age group, gender, occupation, Tibetan level, writes-for, heard-from
 *   latency:     API latency by IP country × hour of day (UTC)
 *   ai_failures: AI requests and failures by provider × hour
 *
 * Profile answers come from consenting users only (users_daily keeps them only with consent).
 * events.ip_country is added by plan step 2; until it exists this aggregate fails and the others go on.
 */
import { LATEST_USERS_CTE, WINDOWS, type AggDefinition } from './common';

export const WHO_WHERE: AggDefinition = {
  name: 'who_where',
  version: 1,
  mode: 'table',
  table: 'agg_who_where',
  params: { days: 90, windows: WINDOWS },
  sql: `
WITH ${LATEST_USERS_CTE},
ev AS (
  SELECT ts, event, user_id, ip_country, props
  FROM {{events}}
  WHERE ts >= TIMESTAMP_SUB(@now, INTERVAL @days DAY)
),
user_ip AS (
  SELECT w AS window_days, user_id, APPROX_TOP_COUNT(ip_country, 1)[SAFE_OFFSET(0)].value AS ip_country
  FROM ev, UNNEST(@windows) AS w
  WHERE ts >= TIMESTAMP_SUB(@now, INTERVAL w DAY)
    AND user_id IS NOT NULL
    AND ip_country IS NOT NULL
  GROUP BY w, user_id
),
active AS (
  SELECT DISTINCT w AS window_days, user_id
  FROM ev, UNNEST(@windows) AS w
  WHERE ts >= TIMESTAMP_SUB(@now, INTERVAL w DAY) AND user_id IS NOT NULL
),
dims AS (
  SELECT uid, d.dimension, d.dim_value
  FROM latest_users,
  UNNEST([
    STRUCT('age_group' AS dimension, age_group AS dim_value),
    STRUCT('gender', gender),
    STRUCT('occupation', occupation),
    STRUCT('tibetan_level', tibetan_level),
    STRUCT('heard_from', heard_from),
    STRUCT('country_stated', country_stated)
  ]) AS d
  UNION ALL
  SELECT uid, 'writes_for', wf
  FROM latest_users, UNNEST(writes_for) AS wf
),
api AS (
  SELECT
    ts, ip_country,
    EXTRACT(HOUR FROM ts) AS hour,
    SAFE_CAST(JSON_VALUE(props, '$.latency_ms') AS INT64) AS latency_ms,
    JSON_VALUE(props, '$.provider') AS provider,
    JSON_VALUE(props, '$.ok') = 'false' AS failed
  FROM ev
  WHERE event = 'api_request'
)
SELECT
  'country' AS kind, i.window_days,
  u.country_stated AS stated, i.ip_country AS ip,
  CAST(NULL AS STRING) AS dimension, CAST(NULL AS STRING) AS dim_value,
  CAST(NULL AS INT64) AS hour, CAST(NULL AS STRING) AS provider,
  COUNT(*) AS users, 0 AS requests, 0 AS failures,
  CAST(NULL AS INT64) AS p50_ms, CAST(NULL AS INT64) AS p95_ms,
  @now AS computed_at, @sql_version AS sql_version
FROM user_ip AS i
LEFT JOIN latest_users AS u ON u.uid = i.user_id
GROUP BY i.window_days, stated, ip
UNION ALL
SELECT
  'demographic', a.window_days, NULL, NULL, d.dimension, d.dim_value, NULL, NULL,
  COUNT(DISTINCT d.uid), 0, 0, NULL, NULL, @now, @sql_version
FROM dims AS d
JOIN active AS a ON a.user_id = d.uid
GROUP BY a.window_days, d.dimension, d.dim_value
UNION ALL
SELECT
  'latency', w, NULL, ip_country, NULL, NULL, hour, NULL,
  0, COUNT(*), 0,
  APPROX_QUANTILES(latency_ms, 100)[OFFSET(50)], APPROX_QUANTILES(latency_ms, 100)[OFFSET(95)],
  @now, @sql_version
FROM api, UNNEST(@windows) AS w
WHERE ts >= TIMESTAMP_SUB(@now, INTERVAL w DAY)
GROUP BY w, ip_country, hour
UNION ALL
SELECT
  'ai_failures', w, NULL, NULL, NULL, NULL, hour, provider,
  0, COUNT(*), COUNTIF(failed), NULL, NULL, @now, @sql_version
FROM api, UNNEST(@windows) AS w
WHERE ts >= TIMESTAMP_SUB(@now, INTERVAL w DAY)
GROUP BY w, provider, hour
`,
};
