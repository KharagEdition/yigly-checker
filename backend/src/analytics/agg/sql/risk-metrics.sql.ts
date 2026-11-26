/**
 * risk_metrics: per IP (by its hash) and per account over the last @hours hours, the inputs of the
 * bot / abuse flags (risk.ts). Reads the safety layer (safety.requests, safety.signins; plan §4.2,
 * built by plan step 2). The scored result goes to safety.agg_risk, never to the analytics
 * dataset, because it names accounts without analytics consent. Raw IPs are never selected.
 *
 * api_without_app: every request of the account came without an app platform and app version
 * (a script calling the API directly).
 */
import type { AggDefinition } from './common';

export const RISK_METRICS: AggDefinition = {
  name: 'risk',
  version: 1,
  mode: 'rows',
  params: { hours: 24 },
  sql: `
WITH r AS (
  SELECT ts, uid, ip_hash, ip_country, asn_org, is_datacenter, text_chars, text_hash, platform, app_version
  FROM {{safety_requests}}
  WHERE ts >= TIMESTAMP_SUB(@now, INTERVAL @hours HOUR)
),
subjects AS (
  SELECT 'ip' AS kind, ip_hash AS subject, r.* FROM r WHERE ip_hash IS NOT NULL
  UNION ALL
  SELECT 'account', uid, r.* FROM r WHERE uid IS NOT NULL
),
per_minute AS (
  SELECT kind, subject, MAX(n) AS max_per_minute
  FROM (
    SELECT kind, subject, TIMESTAMP_TRUNC(ts, MINUTE) AS m, COUNT(*) AS n
    FROM subjects GROUP BY kind, subject, m
  )
  GROUP BY kind, subject
),
speed AS (
  SELECT kind, subject, MAX(cps) AS max_chars_per_second
  FROM (
    SELECT kind, subject,
      SAFE_DIVIDE(text_chars, TIMESTAMP_DIFF(ts, LAG(ts) OVER (PARTITION BY kind, subject ORDER BY ts), MILLISECOND) / 1000) AS cps
    FROM subjects
    -- Per account only: an IP can be a shared network with many people typing.
    WHERE text_chars IS NOT NULL AND kind = 'account'
  )
  GROUP BY kind, subject
),
text_accounts AS (
  SELECT text_hash, COUNT(DISTINCT uid) AS accounts
  FROM r
  WHERE text_hash IS NOT NULL AND uid IS NOT NULL
  GROUP BY text_hash
),
same_text AS (
  SELECT s.kind, s.subject, MAX(t.accounts) AS same_text_accounts
  FROM subjects AS s
  JOIN text_accounts AS t USING (text_hash)
  GROUP BY s.kind, s.subject
),
signups AS (
  SELECT ip_hash, MAX(n) AS signups_max_hour
  FROM (
    SELECT ip_hash, TIMESTAMP_TRUNC(ts, HOUR) AS h, COUNT(*) AS n
    FROM {{safety_signins}}
    WHERE ts >= TIMESTAMP_SUB(@now, INTERVAL @hours HOUR)
      AND kind = 'signup'
      AND ip_hash IS NOT NULL
    GROUP BY ip_hash, h
  )
  GROUP BY ip_hash
),
base AS (
  SELECT
    kind, subject,
    COUNT(*) AS requests,
    COUNT(DISTINCT uid) AS accounts,
    LOGICAL_OR(IFNULL(is_datacenter, FALSE)) AS is_datacenter,
    LOGICAL_AND(platform IS NULL AND app_version IS NULL) AS no_app,
    APPROX_TOP_COUNT(ip_country, 1)[SAFE_OFFSET(0)].value AS ip_country,
    APPROX_TOP_COUNT(asn_org, 1)[SAFE_OFFSET(0)].value AS asn_org,
    MIN(ts) AS first_seen,
    MAX(ts) AS last_seen
  FROM subjects
  GROUP BY kind, subject
)
SELECT
  b.kind, b.subject, b.requests,
  IFNULL(p.max_per_minute, 0) AS max_per_minute,
  s.max_chars_per_second,
  IF(b.kind = 'ip', b.accounts, NULL) AS accounts,
  b.is_datacenter,
  t.same_text_accounts,
  b.kind = 'account' AND b.no_app AS api_without_app,
  IF(b.kind = 'ip', g.signups_max_hour, NULL) AS signups_max_hour,
  b.ip_country, b.asn_org, b.first_seen, b.last_seen
FROM base AS b
LEFT JOIN per_minute AS p USING (kind, subject)
LEFT JOIN speed AS s USING (kind, subject)
LEFT JOIN same_text AS t USING (kind, subject)
LEFT JOIN signups AS g ON b.kind = 'ip' AND g.ip_hash = b.subject
`,
};
