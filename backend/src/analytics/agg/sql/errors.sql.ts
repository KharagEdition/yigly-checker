/**
 * errors → agg_errors (plan §6), one long table with `kind`:
 *   daily:       per day, client errors, AI failures and 5xx responses (window_days null)
 *   client:      per window, error events from the apps by event code, platform, app version and screen
 *   ai_failures: per window, failed AI requests by provider and error code (or the fallback used)
 *   server_5xx:  per window, API responses with status 500+ by feature and status
 * users = distinct ids (consenting users, signed-out visitors) that saw the error.
 */
import { ERROR_EVENTS, WINDOWS, type AggDefinition } from './common';

export const ERRORS: AggDefinition = {
  name: 'errors',
  version: 1,
  mode: 'table',
  table: 'agg_errors',
  params: { days: 90, windows: WINDOWS, error_events: ERROR_EVENTS },
  sql: `
WITH ev AS (
  SELECT
    ts, event, platform, app_version, screen, user_id, anon_id,
    event IN UNNEST(@error_events) AS is_client_error,
    event = 'ai_failed' OR (event = 'api_request' AND JSON_VALUE(props, '$.ok') = 'false') AS is_ai_failure,
    event = 'api_request' AND IFNULL(SAFE_CAST(JSON_VALUE(props, '$.status') AS INT64), 0) >= 500 AS is_5xx,
    COALESCE(JSON_VALUE(props, '$.code'), JSON_VALUE(props, '$.error_code')) AS code,
    JSON_VALUE(props, '$.fallback') AS fallback,
    JSON_VALUE(props, '$.provider') AS provider,
    JSON_VALUE(props, '$.feature') AS feature,
    SAFE_CAST(JSON_VALUE(props, '$.status') AS INT64) AS status
  FROM {{events}}
  WHERE ts >= TIMESTAMP_SUB(@now, INTERVAL @days DAY)
    AND (event IN UNNEST(@error_events) OR event IN ('ai_failed', 'api_request'))
)
SELECT
  'daily' AS kind, CAST(NULL AS INT64) AS window_days, DATE(ts) AS day,
  CAST(NULL AS STRING) AS event, CAST(NULL AS STRING) AS platform, CAST(NULL AS STRING) AS app_version,
  CAST(NULL AS STRING) AS screen, CAST(NULL AS STRING) AS code, CAST(NULL AS STRING) AS provider,
  CAST(NULL AS STRING) AS feature, CAST(NULL AS INT64) AS status,
  COUNTIF(is_client_error) AS client, COUNTIF(is_ai_failure) AS ai, COUNTIF(is_5xx) AS server_5xx,
  0 AS n, 0 AS users,
  @now AS computed_at, @sql_version AS sql_version
FROM ev
GROUP BY day
UNION ALL
SELECT
  'client', w, NULL, event, platform, app_version, screen, code, NULL, NULL, NULL,
  0, 0, 0, COUNT(*), COUNT(DISTINCT COALESCE(user_id, anon_id)), @now, @sql_version
FROM ev, UNNEST(@windows) AS w
WHERE is_client_error AND ts >= TIMESTAMP_SUB(@now, INTERVAL w DAY)
GROUP BY w, event, platform, app_version, screen, code
UNION ALL
SELECT
  'ai_failures', w, NULL, NULL, NULL, NULL, NULL, COALESCE(code, fallback) AS ai_code, provider, NULL, NULL,
  0, 0, 0, COUNT(*), COUNT(DISTINCT COALESCE(user_id, anon_id)), @now, @sql_version
FROM ev, UNNEST(@windows) AS w
WHERE is_ai_failure AND ts >= TIMESTAMP_SUB(@now, INTERVAL w DAY)
GROUP BY w, ai_code, provider
UNION ALL
SELECT
  'server_5xx', w, NULL, NULL, NULL, NULL, NULL, NULL, NULL, feature, status,
  0, 0, 0, COUNT(*), COUNT(DISTINCT COALESCE(user_id, anon_id)), @now, @sql_version
FROM ev, UNNEST(@windows) AS w
WHERE is_5xx AND ts >= TIMESTAMP_SUB(@now, INTERVAL w DAY)
GROUP BY w, feature, status
`,
};
