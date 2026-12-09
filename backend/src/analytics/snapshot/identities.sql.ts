/**
 * analytics.identities: which anonymous install/browser id (anon_id) belongs to which account
 * (plan §4.1), so website visits before sign-up count towards the account in the funnel.
 *
 * Built from events that carry both ids. Those exist only for users with analytics consent (the
 * event pipeline drops both ids otherwise), so the map follows the consent rule by construction.
 * Merged daily over the last @lookback_days of partitions; re-running is harmless.
 */
export const IDENTITIES_TABLE = 'identities';
export const IDENTITIES_VERSION = 'identities@1';

export const IDENTITIES_CREATE_SQL = `
CREATE TABLE IF NOT EXISTS {{identities}} (
  anon_id STRING NOT NULL,
  user_id STRING NOT NULL,
  first_seen TIMESTAMP NOT NULL,
  last_seen TIMESTAMP NOT NULL,
  first_platform STRING
)
CLUSTER BY user_id, anon_id
OPTIONS (description = 'anon_id ↔ user_id pairs seen in events (consenting users only). Built by jobs/analytics-snapshot.')
`;

export const IDENTITIES_MERGE_SQL = `
MERGE {{identities}} AS t
USING (
  SELECT
    anon_id,
    user_id,
    MIN(ts) AS first_seen,
    MAX(ts) AS last_seen,
    ARRAY_AGG(platform IGNORE NULLS ORDER BY ts LIMIT 1)[SAFE_OFFSET(0)] AS first_platform
  FROM {{events}}
  WHERE ts >= TIMESTAMP_SUB(@now, INTERVAL @lookback_days DAY)
    AND anon_id IS NOT NULL
    AND user_id IS NOT NULL
  GROUP BY anon_id, user_id
) AS s
ON t.anon_id = s.anon_id AND t.user_id = s.user_id
WHEN MATCHED THEN UPDATE SET
  first_seen = LEAST(t.first_seen, s.first_seen),
  last_seen = GREATEST(t.last_seen, s.last_seen)
WHEN NOT MATCHED THEN
  INSERT (anon_id, user_id, first_seen, last_seen, first_platform)
  VALUES (s.anon_id, s.user_id, s.first_seen, s.last_seen, s.first_platform)
`;
