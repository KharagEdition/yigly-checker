/**
 * kpis_daily: one value per day and metric for the last 185 complete days (two 90-day windows) (Overview KPIs and the
 * attention list). Rows are post-processed by attention.ts and written to agg_kpis_daily and
 * agg_attention.
 *
 * active_users and checks count consenting users' ids only (events of other users carry no id).
 */
import { CHECK_FEATURES, ERROR_EVENTS, type AggDefinition } from './common';

export const KPIS_DAILY: AggDefinition = {
  name: 'kpis_daily',
  version: 1,
  mode: 'rows',
  params: { days: 185, check_features: CHECK_FEATURES, error_events: ERROR_EVENTS },
  sql: `
WITH ev AS (
  SELECT DATE(ts) AS day, event, user_id, anon_id, props
  FROM {{events}}
  WHERE ts >= TIMESTAMP_SUB(TIMESTAMP_TRUNC(@now, DAY), INTERVAL @days DAY)
    AND ts < TIMESTAMP_TRUNC(@now, DAY)
),
fb AS (
  SELECT DATE(ts) AS day, rating
  FROM {{feedback}}
  WHERE ts >= TIMESTAMP_SUB(TIMESTAMP_TRUNC(@now, DAY), INTERVAL @days DAY)
    AND ts < TIMESTAMP_TRUNC(@now, DAY)
)
SELECT day, 'active_users' AS metric, CAST(COUNT(DISTINCT COALESCE(user_id, anon_id)) AS FLOAT64) AS value
FROM ev WHERE COALESCE(user_id, anon_id) IS NOT NULL GROUP BY day
UNION ALL
SELECT day, 'signups', CAST(COUNT(*) AS FLOAT64) FROM ev WHERE event = 'user_signed_up' GROUP BY day
UNION ALL
-- Server-side checks only, so check_requested from the apps is not counted twice.
SELECT day, 'checks', CAST(COUNT(*) AS FLOAT64) FROM ev WHERE event = 'api_request' AND JSON_VALUE(props, '$.feature') IN UNNEST(@check_features) AND NOT IFNULL(ENDS_WITH(JSON_VALUE(props, '$.path'), '/quick'), FALSE) GROUP BY day
UNION ALL
SELECT day, 'words', CAST(IFNULL(SUM(SAFE_CAST(JSON_VALUE(props, '$.words_charged') AS INT64)), 0) AS FLOAT64)
FROM ev WHERE event = 'api_request' GROUP BY day
UNION ALL
SELECT day, 'client_errors', CAST(COUNT(*) AS FLOAT64) FROM ev WHERE event IN UNNEST(@error_events) GROUP BY day
UNION ALL
SELECT day, 'ai_failures', CAST(COUNT(*) AS FLOAT64)
FROM ev WHERE event = 'ai_failed' OR (event = 'api_request' AND JSON_VALUE(props, '$.ok') = 'false') GROUP BY day
UNION ALL
SELECT day, 'p95_latency_ms', CAST(APPROX_QUANTILES(SAFE_CAST(JSON_VALUE(props, '$.latency_ms') AS INT64), 100)[OFFSET(95)] AS FLOAT64)
FROM ev WHERE event = 'api_request' AND JSON_VALUE(props, '$.latency_ms') IS NOT NULL GROUP BY day
UNION ALL
SELECT day, 'suggestions_shown', CAST(COUNT(*) AS FLOAT64) FROM ev WHERE event = 'suggestion_shown' GROUP BY day
UNION ALL
SELECT day, 'suggestions_accepted', CAST(COUNT(*) AS FLOAT64) FROM ev WHERE event = 'suggestion_accepted' GROUP BY day
UNION ALL
SELECT day, 'bad_feedback', CAST(COUNT(*) AS FLOAT64) FROM fb WHERE rating = 'down' GROUP BY day
`,
};
