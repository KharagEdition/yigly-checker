/**
 * visit_sources → agg_visit_sources (dashboard "Where visitors come from"), last 90 days.
 *
 * A visit is the website's app_opened that started a session (`cold_start` true) and says where it
 * came from (`channel`, set by Web/landing/src/lib/visit-source.ts since PR #547). Older app_opened
 * events without a channel are not visits here. One visit per session_id: the first one.
 *
 * What the visit did next is read from the same session_id, from the visit on: free try used, free-try
 * limit hit, sign-up started, a sign-in method chosen. Whether the visitor then signed in cannot be
 * joined: the website starts a new anonId and session on sign-in, and the server's user_signed_up
 * carries neither, so anonymous browsing is never linked to the account (by design). `signed_in` says
 * the visit started already signed in (a returning user).
 *
 * Rows are counted per day and label set here; agg/visit-sources.ts checks the labels and channel,
 * merges, and writes the table. No ids leave this query.
 */
import type { AggDefinition } from './common';

export const VISIT_SOURCES: AggDefinition = {
  name: 'visit_sources',
  version: 1,
  mode: 'rows',
  params: { days: 90 },
  sql: `
WITH ev AS (
  SELECT event, ts, event_id, session_id, user_id, props
  FROM {{events}}
  WHERE ts >= TIMESTAMP_SUB(@now, INTERVAL @days DAY)
    AND platform = 'web'
    AND event IN ('app_opened', 'free_try_used', 'free_try_limit_hit', 'signup_started', 'sign_in_method_selected')
),
visits AS (
  SELECT
    session_id,
    ts AS started_at,
    user_id IS NOT NULL AS signed_in,
    JSON_VALUE(props, '$.channel') AS channel,
    JSON_VALUE(props, '$.source') AS source,
    JSON_VALUE(props, '$.medium') AS medium,
    JSON_VALUE(props, '$.campaign') AS campaign,
    JSON_VALUE(props, '$.landing') AS landing
  FROM ev
  WHERE event = 'app_opened'
    AND JSON_VALUE(props, '$.cold_start') = 'true'
    AND JSON_VALUE(props, '$.channel') IS NOT NULL
  QUALIFY ROW_NUMBER() OVER (PARTITION BY COALESCE(session_id, event_id) ORDER BY ts, event_id) = 1
),
next_steps AS (
  SELECT
    v.session_id,
    LOGICAL_OR(e.event = 'free_try_used') AS used_free_try,
    LOGICAL_OR(e.event = 'free_try_limit_hit') AS hit_free_try_limit,
    LOGICAL_OR(e.event = 'signup_started') AS started_signup,
    LOGICAL_OR(e.event = 'sign_in_method_selected') AS chose_sign_in
  FROM visits AS v
  JOIN ev AS e ON e.session_id = v.session_id AND e.ts >= v.started_at
  WHERE v.session_id IS NOT NULL
  GROUP BY v.session_id
)
-- The yes/no columns get their final values here, so the GROUP BY below names plain columns only
-- (grouping by an alias that is also a column of the join can be read two ways).
SELECT day, channel, source, medium, campaign, landing, signed_in,
  used_free_try, hit_free_try_limit, started_signup, chose_sign_in,
  COUNT(*) AS sessions
FROM (
  SELECT
    DATE(v.started_at) AS day,
    v.channel, v.source, v.medium, v.campaign, v.landing, v.signed_in,
    IFNULL(n.used_free_try, FALSE) AS used_free_try,
    IFNULL(n.hit_free_try_limit, FALSE) AS hit_free_try_limit,
    IFNULL(n.started_signup, FALSE) AS started_signup,
    IFNULL(n.chose_sign_in, FALSE) AS chose_sign_in
  FROM visits AS v
  LEFT JOIN next_steps AS n ON n.session_id = v.session_id
)
GROUP BY day, channel, source, medium, campaign, landing, signed_in, used_free_try, hit_free_try_limit, started_signup, chose_sign_in
`,
};
