/**
 * speed → agg_speed (Analytics/docs/SPEED-DASHBOARD.md): how fast the server and the AI providers
 * answer, from the `api_request` events (middleware/analytics.middleware.ts). One long table with
 * `kind`, every row carrying the same set of counts and percentiles (SPEED_METRICS):
 *
 *   daily:    per UTC day × breakdown (dim/val), 90 days (window_days null); every breakdown, so the
 *             screen's `?by=` (any SpeedDim) always has its series
 *   window:   per window in @windows × breakdown
 *   hour:     per window × UTC hour × breakdown (all requests, and per answering model)
 *   dow_hour: per window × UTC day of week × hour (all requests): the week heatmap
 *
 * Breakdowns (dim → val, val2):
 *   all → '*'                 task → feature (grammar, tone, try_grammar, …)
 *   language → detected_language (en, bo, …)  length → length_bucket (short/medium/long/xlong)
 *   client → app family from user_agent_family (android, ios, desktop, browser, other, unknown)
 *   model → model that answered, val2 its provider (answered_model, else the response's model)
 *   first_model → model the chain tried first, val2 its provider (timeout plan Step 2; null before)
 *
 * Request classes (rules-only /quick requests are left out: they never wait for a model):
 *   answered  status < 400 (rules fallback included: the user got an answer)
 *   failed    status >= 500, or answered by the rules because the AI failed (fallback set and not
 *             fair_use: a rules answer over the fair-use limit tried no model, so it is only answered)
 *   abandoned status 499: the app gave up before the answer (timeout or the user left)
 *   refused   other 4xx (word limit, rate limit, bad input): fast by nature, so kept out of the
 *             percentiles and only counted
 * Latency percentiles (p50…p99) are over answered requests; the "wait" percentiles add failed and
 * abandoned ones (how long people really waited). Fields added by later steps (hedging: Step 2;
 * chunks and streaming: Step 3; auto_retry) are read when present and count as null/0 before.
 *
 * Numbers and short codes only: no text, no user id, no IP leaves this query.
 */
import { WINDOWS, type AggDefinition } from './common';

/** user_agent_family values that are a browser (the website and the browser extension). */
export const BROWSER_FAMILIES = ['chrome', 'edge', 'firefox', 'safari', 'opera', 'samsung'];

/**
 * The app a request came from, from its User-Agent family (safety/user-agent.ts). Server events carry
 * no client platform (no app sends X-Client-Platform yet), so the website and the browser extension
 * both read as 'browser'. Needs @browser_families.
 */
export const CLIENT_OF = `CASE
      WHEN user_agent_family = 'android_app' THEN 'android'
      WHEN user_agent_family = 'ios_app' THEN 'ios'
      WHEN user_agent_family = 'desktop_app' THEN 'desktop'
      WHEN user_agent_family IN UNNEST(@browser_families) THEN 'browser'
      WHEN user_agent_family IS NULL THEN 'unknown'
      ELSE 'other'
    END`;

/** The same counts and percentiles on every row, whatever it is grouped by. */
export const SPEED_METRICS = `
  COUNT(*) AS n,
  COUNTIF(answered) AS answered,
  COUNTIF(failed) AS failed,
  COUNTIF(abandoned) AS abandoned,
  COUNTIF(refused) AS refused,
  COUNTIF(ans_ms <= 1000) AS le_1s,
  COUNTIF(ans_ms <= 3000) AS le_3s,
  COUNTIF(ans_ms <= 10000) AS le_10s,
  APPROX_QUANTILES(ans_ms, 100)[SAFE_OFFSET(50)] AS p50_ms,
  APPROX_QUANTILES(ans_ms, 100)[SAFE_OFFSET(90)] AS p90_ms,
  APPROX_QUANTILES(ans_ms, 100)[SAFE_OFFSET(95)] AS p95_ms,
  APPROX_QUANTILES(ans_ms, 100)[SAFE_OFFSET(99)] AS p99_ms,
  APPROX_QUANTILES(wait_ms, 100)[SAFE_OFFSET(50)] AS wait_p50_ms,
  APPROX_QUANTILES(wait_ms, 100)[SAFE_OFFSET(90)] AS wait_p90_ms,
  APPROX_QUANTILES(wait_ms, 100)[SAFE_OFFSET(99)] AS wait_p99_ms,
  APPROX_QUANTILES(model_ms, 100)[SAFE_OFFSET(50)] AS ai_p50_ms,
  APPROX_QUANTILES(model_ms, 100)[SAFE_OFFSET(95)] AS ai_p95_ms,
  COUNTIF(first_ms IS NOT NULL) AS first_n,
  APPROX_QUANTILES(first_ms, 100)[SAFE_OFFSET(50)] AS first_p50_ms,
  APPROX_QUANTILES(first_ms, 100)[SAFE_OFFSET(95)] AS first_p95_ms,
  COUNTIF(chain) AS chain_n,
  COUNTIF(hedge_fired) AS hedge_fired,
  COUNTIF(hedge_won) AS hedge_won,
  COUNTIF(fell_back) AS fell_back,
  COUNTIF(chain_failed) AS chain_failed,
  COUNTIF(rules_fallback) AS rules_fallback,
  COUNTIF(cache_hit) AS cache_hits,
  COUNTIF(auto_retry) AS auto_retries,
  COUNTIF(stream_known) AS stream_known,
  COUNTIF(streamed) AS streamed,
  COUNTIF(chunk_count IS NOT NULL) AS chunked,
  IFNULL(SUM(chunk_count), 0) AS chunks,
  IFNULL(SUM(chunk_hits), 0) AS chunk_hits,
  COUNTIF(ttfc_ms IS NOT NULL) AS ttfc_n,
  APPROX_QUANTILES(ttfc_ms, 100)[SAFE_OFFSET(50)] AS ttfc_p50_ms,
  APPROX_QUANTILES(ttfc_ms, 100)[SAFE_OFFSET(95)] AS ttfc_p95_ms`;

export const SPEED: AggDefinition = {
  name: 'speed',
  version: 1,
  mode: 'table',
  table: 'agg_speed',
  params: { days: 90, windows: WINDOWS, browser_families: BROWSER_FAMILIES },
  sql: `
WITH raw AS (
  SELECT
    ts, user_agent_family,
    JSON_VALUE(props, '$.feature') AS task,
    JSON_VALUE(props, '$.detected_language') AS language,
    JSON_VALUE(props, '$.length_bucket') AS length_bucket,
    SAFE_CAST(JSON_VALUE(props, '$.status') AS INT64) AS status,
    SAFE_CAST(JSON_VALUE(props, '$.latency_ms') AS INT64) AS latency_ms,
    SAFE_CAST(JSON_VALUE(props, '$.ai_ms') AS INT64) AS ai_ms,
    SAFE_CAST(JSON_VALUE(props, '$.ai_calls') AS INT64) AS ai_calls,
    -- A fair-use rules answer is not an AI failure (no model was tried): its fallback is left out.
    IF(IFNULL(JSON_VALUE(props, '$.fair_use') = 'true', FALSE), NULL, JSON_VALUE(props, '$.fallback')) AS fallback,
    COALESCE(JSON_VALUE(props, '$.answered_model'), JSON_VALUE(props, '$.model')) AS model,
    COALESCE(JSON_VALUE(props, '$.answered_provider'), JSON_VALUE(props, '$.provider')) AS provider,
    JSON_VALUE(props, '$.answered_model') AS answered_model,
    JSON_VALUE(props, '$.first_model') AS first_model,
    JSON_VALUE(props, '$.first_provider') AS first_provider,
    SAFE_CAST(JSON_VALUE(props, '$.first_attempt_ms') AS INT64) AS first_ms,
    JSON_VALUE(props, '$.hedge_fired') = 'true' AS hedge_fired_raw,
    JSON_VALUE(props, '$.hedge_won') = 'true' AS hedge_won_raw,
    JSON_VALUE(props, '$.cache_hit') = 'true' AS cache_hit_raw,
    JSON_VALUE(props, '$.auto_retry') = 'true' AS auto_retry_raw,
    JSON_VALUE(props, '$.streamed') IS NOT NULL AS stream_known,
    JSON_VALUE(props, '$.streamed') = 'true' AS streamed_raw,
    SAFE_CAST(JSON_VALUE(props, '$.chunk_count') AS INT64) AS chunk_count,
    SAFE_CAST(JSON_VALUE(props, '$.chunk_cache_hits') AS INT64) AS chunk_hits,
    SAFE_CAST(JSON_VALUE(props, '$.time_to_first_chunk_ms') AS INT64) AS ttfc_ms
  FROM {{events}}
  WHERE ts >= TIMESTAMP_SUB(@now, INTERVAL @days DAY)
    AND event = 'api_request'
    AND NOT IFNULL(ENDS_WITH(JSON_VALUE(props, '$.path'), '/quick'), FALSE)
),
api AS (
  SELECT
    *,
    DATE(ts) AS day,
    EXTRACT(HOUR FROM ts) AS hour,
    EXTRACT(DAYOFWEEK FROM ts) AS dow,
    ${CLIENT_OF} AS client,
    IFNULL(status < 400, FALSE) AS answered,
    IFNULL(status >= 500 OR (status < 400 AND fallback IS NOT NULL), FALSE) AS failed,
    IFNULL(status = 499, FALSE) AS abandoned,
    IFNULL(status >= 400 AND status < 500 AND status != 499, FALSE) AS refused,
    IF(status < 400, latency_ms, NULL) AS ans_ms,
    IF(status < 400 OR status >= 500 OR status = 499, latency_ms, NULL) AS wait_ms,
    IF(status < 400 AND ai_calls > 0, ai_ms, NULL) AS model_ms,
    first_model IS NOT NULL AS chain,
    IFNULL(hedge_fired_raw, FALSE) AS hedge_fired,
    IFNULL(hedge_won_raw, FALSE) AS hedge_won,
    first_model IS NOT NULL AND NOT IFNULL(hedge_won_raw, FALSE)
      AND answered_model IS NOT NULL AND answered_model != first_model AS fell_back,
    first_model IS NOT NULL AND answered_model IS NULL AS chain_failed,
    IFNULL(fallback = 'rules', FALSE) AS rules_fallback,
    IFNULL(cache_hit_raw, FALSE) AS cache_hit,
    IFNULL(auto_retry_raw, FALSE) AS auto_retry,
    IFNULL(streamed_raw, FALSE) AS streamed
  FROM raw
),
dims AS (
  SELECT a.*, d.dim, d.val, d.val2
  FROM api AS a,
  UNNEST([
    STRUCT('all' AS dim, '*' AS val, CAST(NULL AS STRING) AS val2),
    STRUCT('task', IFNULL(a.task, 'unknown'), CAST(NULL AS STRING)),
    STRUCT('language', IFNULL(a.language, 'unknown'), CAST(NULL AS STRING)),
    STRUCT('length', IFNULL(a.length_bucket, 'unknown'), CAST(NULL AS STRING)),
    STRUCT('client', a.client, CAST(NULL AS STRING)),
    STRUCT('model', a.model, a.provider),
    STRUCT('first_model', a.first_model, a.first_provider)
  ]) AS d
  WHERE d.val IS NOT NULL
)
SELECT
  'daily' AS kind, CAST(NULL AS INT64) AS window_days, day, dim, val, val2,
  CAST(NULL AS INT64) AS hour, CAST(NULL AS INT64) AS dow,
  ${SPEED_METRICS},
  @now AS computed_at, @sql_version AS sql_version
FROM dims
GROUP BY day, dim, val, val2
UNION ALL
SELECT
  'window', w, CAST(NULL AS DATE), dim, val, val2, CAST(NULL AS INT64), CAST(NULL AS INT64),
  ${SPEED_METRICS},
  @now, @sql_version
FROM dims, UNNEST(@windows) AS w
WHERE ts >= TIMESTAMP_SUB(@now, INTERVAL w DAY)
GROUP BY w, dim, val, val2
UNION ALL
SELECT
  'hour', w, CAST(NULL AS DATE), dim, val, val2, hour, CAST(NULL AS INT64),
  ${SPEED_METRICS},
  @now, @sql_version
FROM dims, UNNEST(@windows) AS w
WHERE ts >= TIMESTAMP_SUB(@now, INTERVAL w DAY) AND dim IN ('all', 'model')
GROUP BY w, dim, val, val2, hour
UNION ALL
SELECT
  'dow_hour', w, CAST(NULL AS DATE), dim, val, val2, hour, dow,
  ${SPEED_METRICS},
  @now, @sql_version
FROM dims, UNNEST(@windows) AS w
WHERE ts >= TIMESTAMP_SUB(@now, INTERVAL w DAY) AND dim = 'all'
GROUP BY w, dim, val, val2, hour, dow
`,
};
