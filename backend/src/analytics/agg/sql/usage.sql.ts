/**
 * usage → agg_usage (plan §6, and payments §8 until billing exists), one long table with `kind`:
 *   day:        requests, characters and words charged per day × plan × feature × platform
 *   model:      requests and tokens per day × plan × model × provider (the API prices them with
 *               providers/ai/ai.pricing.ts, so a price change needs no re-run)
 *   plan_users: distinct users per plan, per window in @windows (consenting ids)
 *   heavy:      the 50 consenting users closest to their plan's word limit (latest users_daily)
 *   payment:    payment client events per day × event × platform
 *
 * words_charged and client_platform come with plan step 5 / step 2 (null until then). Tokens: the
 * request log's token count (`input_tokens` + `output_tokens`, or the older `estimated_tokens`);
 * with neither, the cost reads as unknown.
 */
import { CHECK_FEATURES, LATEST_USERS_CTE, WINDOWS, type AggDefinition } from './common';

export const PAYMENT_EVENTS = ['plan_selected', 'purchase_started', 'purchase_failed', 'purchase_completed'];

export const USAGE: AggDefinition = {
  name: 'usage',
  version: 1,
  mode: 'table',
  table: 'agg_usage',
  params: { days: 90, heavy_limit: 50, windows: WINDOWS, payment_events: PAYMENT_EVENTS, check_features: CHECK_FEATURES },
  sql: `
WITH ${LATEST_USERS_CTE},
ev AS (
  SELECT ts, event, tier, user_id, platform, props
  FROM {{events}}
  WHERE ts >= TIMESTAMP_SUB(@now, INTERVAL @days DAY)
    AND (event = 'api_request' OR event IN UNNEST(@payment_events))
),
ar AS (
  SELECT
    ts, DATE(ts) AS day, tier, user_id,
    JSON_VALUE(props, '$.feature') AS feature,
    JSON_VALUE(props, '$.client_platform') AS platform,
    SAFE_CAST(JSON_VALUE(props, '$.text_chars') AS INT64) AS chars,
    SAFE_CAST(JSON_VALUE(props, '$.words_charged') AS INT64) AS words,
    JSON_VALUE(props, '$.feature') IN UNNEST(@check_features)
      AND NOT IFNULL(ENDS_WITH(JSON_VALUE(props, '$.path'), '/quick'), FALSE) AS is_check,
    JSON_VALUE(props, '$.model') AS model,
    JSON_VALUE(props, '$.provider') AS provider,
    COALESCE(
      SAFE_CAST(JSON_VALUE(props, '$.input_tokens') AS INT64) + SAFE_CAST(JSON_VALUE(props, '$.output_tokens') AS INT64),
      SAFE_CAST(JSON_VALUE(props, '$.estimated_tokens') AS INT64)
    ) AS tokens
  FROM ev
  WHERE event = 'api_request'
),
heavy AS (
  SELECT
    uid, plan,
    IF(word_period = 'day', words_today, words_month) AS words_period,
    word_limit,
    SAFE_DIVIDE(IF(word_period = 'day', words_today, words_month), word_limit) AS share
  FROM latest_users
  WHERE word_limit IS NOT NULL AND word_limit > 0
  ORDER BY share DESC
  LIMIT @heavy_limit
)
SELECT
  'day' AS kind, day, CAST(NULL AS INT64) AS window_days, tier, feature, platform,
  CAST(NULL AS STRING) AS model, CAST(NULL AS STRING) AS provider,
  COUNT(*) AS requests, COUNTIF(is_check) AS checks, COUNT(DISTINCT user_id) AS users,
  IFNULL(SUM(chars), 0) AS chars, IFNULL(SUM(words), 0) AS words, CAST(NULL AS INT64) AS tokens,
  CAST(NULL AS STRING) AS uid, CAST(NULL AS INT64) AS words_period, CAST(NULL AS INT64) AS word_limit,
  CAST(NULL AS FLOAT64) AS share,
  @now AS computed_at, @sql_version AS sql_version
FROM ar
GROUP BY day, tier, feature, platform
UNION ALL
SELECT
  'model', day, NULL, tier, NULL, NULL, model, provider,
  COUNT(*), 0, 0, 0, 0, SUM(tokens),
  NULL, NULL, NULL, NULL, @now, @sql_version
FROM ar
GROUP BY day, tier, model, provider
UNION ALL
SELECT
  'plan_users', NULL, w, tier, NULL, NULL, NULL, NULL,
  0, 0, COUNT(DISTINCT user_id), 0, IFNULL(SUM(words), 0), NULL,
  NULL, NULL, NULL, NULL, @now, @sql_version
FROM ar, UNNEST(@windows) AS w
WHERE ts >= TIMESTAMP_SUB(@now, INTERVAL w DAY)
GROUP BY w, tier
UNION ALL
SELECT
  'heavy', DATE(@now), NULL, plan, NULL, NULL, NULL, NULL,
  0, 0, 0, 0, 0, NULL,
  uid, words_period, word_limit, share, @now, @sql_version
FROM heavy
UNION ALL
SELECT
  'payment', DATE(ts), NULL, NULL, event, platform, NULL, NULL,
  COUNT(*), 0, 0, 0, 0, NULL,
  NULL, NULL, NULL, NULL, @now, @sql_version
FROM ev
WHERE event IN UNNEST(@payment_events)
GROUP BY DATE(ts), event, platform
`,
};
