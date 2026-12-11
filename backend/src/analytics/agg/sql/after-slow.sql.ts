/**
 * after_slow → agg_after_slow (Analytics/docs/SPEED-DASHBOARD.md): what people do after a slow or
 * failed AI answer, compared with after a fast one, derived on the server from each person's
 * sequence of events (the apps send no "try again" or "cancelled" event yet). One long table with
 * `kind`:
 *
 *   next:     per window in @windows × breakdown (all / task / client) × outcome of an answer ×
 *             what the same person did next → answers (n)
 *   come_back per window (28 and 90 days) × share of a person's answers that were slow or failed →
 *             people (users) and how many of them were active again in the last @return_days days
 *             (returned)
 *
 * Outcome of one AI request (rules-only /quick and refused 4xx requests are left out):
 *   abandoned  status 499 (the app gave up waiting, or the person left)
 *   failed     status >= 500, or the rules answered because the AI failed (not a fair-use rules
 *              answer: no model was tried, so it is judged by its time like any answer)
 *   very_slow  answered in more than @very_slow_ms      slow  answered in more than @slow_ms
 *   fast       answered within @slow_ms (the owner's target: 1–3 s)
 *
 * What came next (first match wins), measured from when the answer ended (the event's ts) to when
 * the person's next AI request started (its ts minus its latency; a request that started before the
 * answer ended is not a reaction to it):
 *   app_retry   the next request is the app's own silent repeat (auto_retry, same Idempotency-Key)
 *               of the same task within @retry_window_s
 *   rerun       the same task on a text of the same length within @retry_window_s (the person tried
 *               again). The apps also check by themselves while people type and split long texts
 *               into several requests: those change the text, so they are kept_using, not rerun
 *   other_task  another AI task within @retry_window_s
 *   kept_using  anything they did within @session_gap_s: an AI request, or an app event that is not
 *               the app's own report of the answer (AUTO_EVENTS) or a server event besides api_request
 *   left        nothing from them within @session_gap_s
 * Answers from the last @session_gap_s are left out (their "next" cannot be known yet). Before
 * auto_retry was recorded, the app's repeats count as rerun.
 *
 * Only signed-in people with analytics consent have a user_id on events, so only they are here.
 * The table holds counts only: no user id, no text, no IP.
 */
import type { AggDefinition } from './common';
import { BROWSER_FAMILIES, CLIENT_OF } from './speed.sql';

/** The owner's target is an answer in 1–3 s: slower than this is "slow". */
export const SLOW_MS = 3000;
/** Past this the apps' per-try timeout is close (20 s for short texts); "very slow". */
export const VERY_SLOW_MS = 10_000;
/** A new request within this many seconds of an answer is a reaction to it. */
export const RETRY_WINDOW_S = 60;
/** No activity for this long ends the visit (the usual web-analytics session gap). */
export const SESSION_GAP_S = 30 * 60;
/** "Came back": any activity in the last this many days. */
export const RETURN_DAYS = 7;
/**
 * App events sent by the app itself, not by something the person did: its report of the answer it
 * just showed (fixes, an error, the feedback thumbs) and the Android pill appearing on focus. An
 * answer followed only by these is "left", not "kept_using". Server events other than api_request
 * (ai_failed, limits, analytics_selftest) are left out by their source = 'server' instead.
 */
export const AUTO_EVENTS = ['suggestion_shown', 'error_shown', 'client_error', 'feedback_prompt_shown', 'assistant_pill_shown'];
/** Windows for the next-action counts, and (longer than RETURN_DAYS) for the come-back table. */
export const AFTER_SLOW_WINDOWS = [7, 28, 90];
export const COME_BACK_WINDOWS = [28, 90];

export const AFTER_SLOW: AggDefinition = {
  name: 'after_slow',
  version: 1,
  mode: 'table',
  table: 'agg_after_slow',
  params: {
    days: 90,
    windows: AFTER_SLOW_WINDOWS,
    come_back_windows: COME_BACK_WINDOWS,
    slow_ms: SLOW_MS,
    very_slow_ms: VERY_SLOW_MS,
    retry_window_s: RETRY_WINDOW_S,
    session_gap_s: SESSION_GAP_S,
    return_days: RETURN_DAYS,
    browser_families: BROWSER_FAMILIES,
    auto_events: AUTO_EVENTS,
  },
  sql: `
WITH ev AS (
  SELECT ts, event, source, user_id, user_agent_family, props
  FROM {{events}}
  WHERE ts >= TIMESTAMP_SUB(@now, INTERVAL @days DAY)
    AND user_id IS NOT NULL
),
acts AS (
  SELECT
    user_id, ts,
    ${CLIENT_OF} AS client,
    event = 'api_request' AND NOT IFNULL(ENDS_WITH(JSON_VALUE(props, '$.path'), '/quick'), FALSE) AS is_ai,
    -- Something the person did: any api_request, or an app event the app did not send by itself.
    event = 'api_request' OR (source = 'client' AND event NOT IN UNNEST(@auto_events)) AS is_activity,
    event,
    JSON_VALUE(props, '$.feature') AS task,
    SAFE_CAST(JSON_VALUE(props, '$.status') AS INT64) AS status,
    SAFE_CAST(JSON_VALUE(props, '$.latency_ms') AS INT64) AS latency_ms,
    SAFE_CAST(JSON_VALUE(props, '$.text_chars') AS INT64) AS text_chars,
    -- A fair-use rules answer is not an AI failure (no model was tried): its fallback is left out.
    IF(IFNULL(JSON_VALUE(props, '$.fair_use') = 'true', FALSE), NULL, JSON_VALUE(props, '$.fallback')) AS fallback,
    IFNULL(JSON_VALUE(props, '$.auto_retry') = 'true', FALSE) AS auto_retry
  FROM ev
),
seq AS (
  SELECT
    *,
    CASE
      WHEN NOT is_ai THEN NULL
      WHEN status = 499 THEN 'abandoned'
      WHEN status >= 500 OR (status < 400 AND fallback IS NOT NULL) THEN 'failed'
      WHEN status < 400 AND latency_ms > @very_slow_ms THEN 'very_slow'
      WHEN status < 400 AND latency_ms > @slow_ms THEN 'slow'
      WHEN status < 400 THEN 'fast'
    END AS outcome,
    FIRST_VALUE(
      IF(is_ai, STRUCT(TIMESTAMP_SUB(ts, INTERVAL IFNULL(latency_ms, 0) MILLISECOND) AS start_ts, task, auto_retry, text_chars), NULL)
      IGNORE NULLS
    ) OVER (PARTITION BY user_id ORDER BY ts, event ROWS BETWEEN 1 FOLLOWING AND UNBOUNDED FOLLOWING) AS next_ai,
    -- Ties broken by event name so every run orders the same rows the same way.
    FIRST_VALUE(IF(is_activity, ts, NULL) IGNORE NULLS)
      OVER (PARTITION BY user_id ORDER BY ts, event ROWS BETWEEN 1 FOLLOWING AND UNBOUNDED FOLLOWING) AS next_any_ts
  FROM acts
),
answers AS (
  SELECT
    ts, user_id, client, outcome,
    IFNULL(task, 'unknown') AS task,
    CASE
      WHEN next_ai IS NOT NULL AND next_ai.auto_retry AND next_ai.task = task
        AND TIMESTAMP_DIFF(next_ai.start_ts, ts, SECOND) <= @retry_window_s THEN 'app_retry'
      WHEN next_ai IS NOT NULL AND next_ai.task = task AND next_ai.text_chars = text_chars
        AND TIMESTAMP_DIFF(next_ai.start_ts, ts, SECOND) BETWEEN 0 AND @retry_window_s THEN 'rerun'
      WHEN next_ai IS NOT NULL AND next_ai.task IS DISTINCT FROM task
        AND TIMESTAMP_DIFF(next_ai.start_ts, ts, SECOND) BETWEEN 0 AND @retry_window_s THEN 'other_task'
      WHEN next_any_ts IS NOT NULL AND TIMESTAMP_DIFF(next_any_ts, ts, SECOND) <= @session_gap_s THEN 'kept_using'
      ELSE 'left'
    END AS next_action
  FROM seq
  WHERE outcome IS NOT NULL
),
per_user AS (
  SELECT
    w AS window_days, user_id,
    COUNT(*) AS answers,
    COUNTIF(outcome != 'fast') AS bad
  FROM answers, UNNEST(@come_back_windows) AS w
  WHERE ts >= TIMESTAMP_SUB(@now, INTERVAL w DAY)
    AND ts < TIMESTAMP_SUB(@now, INTERVAL @return_days DAY)
  GROUP BY w, user_id
),
recent AS (
  SELECT DISTINCT user_id
  FROM acts
  WHERE ts >= TIMESTAMP_SUB(@now, INTERVAL @return_days DAY)
)
SELECT
  'next' AS kind, w AS window_days, d.dim, d.val, outcome, next_action,
  CAST(NULL AS STRING) AS bucket,
  COUNT(*) AS n, COUNT(DISTINCT user_id) AS users, 0 AS returned,
  @now AS computed_at, @sql_version AS sql_version
FROM answers,
  UNNEST([
    STRUCT('all' AS dim, '*' AS val),
    STRUCT('task', task),
    STRUCT('client', client)
  ]) AS d,
  UNNEST(@windows) AS w
WHERE ts >= TIMESTAMP_SUB(@now, INTERVAL w DAY)
  AND ts < TIMESTAMP_SUB(@now, INTERVAL @session_gap_s SECOND)
GROUP BY w, d.dim, d.val, outcome, next_action
UNION ALL
SELECT
  'come_back', p.window_days, 'all', '*', CAST(NULL AS STRING), CAST(NULL AS STRING),
  CASE
    WHEN p.bad = 0 THEN 'none'
    WHEN p.bad / p.answers <= 0.2 THEN 'some'
    WHEN p.bad / p.answers <= 0.5 THEN 'many'
    ELSE 'most'
  END AS bucket,
  SUM(p.answers), COUNT(*), COUNTIF(r.user_id IS NOT NULL),
  @now, @sql_version
FROM per_user AS p
LEFT JOIN recent AS r ON r.user_id = p.user_id
GROUP BY p.window_days, bucket
`,
};
