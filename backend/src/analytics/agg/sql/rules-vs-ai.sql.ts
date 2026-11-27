/**
 * rules_vs_ai → agg_rules_vs_ai (plan §6), one long table with a `kind` column, by day:
 *   language: checks and fix agreement per language
 *   rule:     both / rules_only / ai_only per rule_id
 *   miss:     AI-only fixes by error type (what the rules do not catch)
 *   accept:   suggestions shown / accepted per language, source (rules | ai) and rule_id
 *
 * Reads analytics.check_results as the plan defines it (§4.1: per_rule = JSON array of
 * {rule_id, error_type, outcome}); until that table exists the run of this aggregate fails and
 * the others go on. Counts only, no text. per_rule outcome `differ` (same place, different fix) is
 * not counted as agreement or as rules-only.
 */
import type { AggDefinition } from './common';

export const RULES_VS_AI: AggDefinition = {
  name: 'rules_vs_ai',
  version: 1,
  mode: 'table',
  table: 'agg_rules_vs_ai',
  params: { days: 90 },
  sql: `
WITH cr AS (
  SELECT DATE(ts) AS day, language, both_count, rules_only_count, ai_only_count, per_rule
  FROM {{check_results}}
  WHERE ts >= TIMESTAMP_SUB(@now, INTERVAL @days DAY)
),
per_rule AS (
  SELECT
    cr.day, cr.language,
    JSON_VALUE(r, '$.rule_id') AS rule_id,
    JSON_VALUE(r, '$.error_type') AS error_type,
    JSON_VALUE(r, '$.outcome') AS outcome
  FROM cr, UNNEST(JSON_QUERY_ARRAY(cr.per_rule)) AS r
),
suggestions AS (
  SELECT
    DATE(ts) AS day,
    JSON_VALUE(props, '$.language') AS language,
    JSON_VALUE(props, '$.source') AS source,
    JSON_VALUE(props, '$.rule_id') AS rule_id,
    event
  FROM {{events}}
  WHERE ts >= TIMESTAMP_SUB(@now, INTERVAL @days DAY)
    AND event IN ('suggestion_shown', 'suggestion_accepted')
    AND JSON_VALUE(props, '$.source') IN ('rules', 'ai')
),
all_rows AS (
  SELECT
    'language' AS kind, day, language,
    CAST(NULL AS STRING) AS rule_id, CAST(NULL AS STRING) AS error_type, CAST(NULL AS STRING) AS source,
    COUNT(*) AS checks,
    IFNULL(SUM(both_count), 0) AS both_n,
    IFNULL(SUM(rules_only_count), 0) AS rules_only,
    IFNULL(SUM(ai_only_count), 0) AS ai_only,
    0 AS shown, 0 AS accepted
  FROM cr
  GROUP BY day, language
  UNION ALL
  SELECT
    'rule', day, language, rule_id, ANY_VALUE(error_type), CAST(NULL AS STRING),
    0, COUNTIF(outcome = 'both'), COUNTIF(outcome = 'rules_only'), COUNTIF(outcome = 'ai_only'), 0, 0
  FROM per_rule
  WHERE rule_id IS NOT NULL
  GROUP BY day, language, rule_id
  UNION ALL
  SELECT
    'miss', day, language, CAST(NULL AS STRING), IFNULL(error_type, 'other'), CAST(NULL AS STRING),
    0, 0, 0, COUNT(*), 0, 0
  FROM per_rule
  WHERE outcome = 'ai_only'
  GROUP BY day, language, error_type
  UNION ALL
  SELECT
    'accept', day, language, rule_id, CAST(NULL AS STRING), source,
    0, 0, 0, 0, COUNTIF(event = 'suggestion_shown'), COUNTIF(event = 'suggestion_accepted')
  FROM suggestions
  GROUP BY day, language, source, rule_id
)
SELECT *, @now AS computed_at, @sql_version AS sql_version
FROM all_rows
`,
};
