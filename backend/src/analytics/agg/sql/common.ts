/**
 * Shared pieces of the aggregation SQL (plan §6). Every query is a fixed text that names tables
 * only through {{placeholders}} (warehouse.renderSql) and values only through @parameters.
 *
 * Every query reads recent partitions only: `ts >= TIMESTAMP_SUB(@now, INTERVAL @days DAY)` on the
 * day-partitioned tables, so a run scans days, not the whole history (BigQuery free tier).
 */
import type { ParamType, ParamValue } from '../../warehouse/warehouse';

export interface AggDefinition {
  /** Short name, used in logs and the job report. */
  name: string;
  /** Bump when the SQL or the output columns change; stored in every row as sql_version. */
  version: number;
  /**
   * 'table': the query writes its result straight to `table` (WRITE_TRUNCATE).
   * 'rows': the job reads the rows and post-processes them in TypeScript before writing.
   */
  mode: 'table' | 'rows';
  /** Destination for 'table' mode (analytics dataset). */
  table?: string;
  sql: string;
  /** Parameters besides @now and @sql_version, which every query gets. */
  params: Record<string, ParamValue>;
  types?: Record<string, ParamType>;
}

export const versionOf = (d: Pick<AggDefinition, 'name' | 'version'>): string => `${d.name}@${d.version}`;

/** What counts as "a check": a server-side grammar request, not the rules-only quick check. */
export const CHECK_FEATURES = ['grammar', 'try_grammar'];
/** SQL condition for a check on an events row (needs columns event and props). */
export const IS_CHECK = `(
    event = 'check_requested'
    OR (event = 'api_request'
        AND JSON_VALUE(props, '$.feature') IN UNNEST(@check_features)
        AND NOT IFNULL(ENDS_WITH(JSON_VALUE(props, '$.path'), '/quick'), FALSE))
  )`;
/**
 * A check counted once: the server's grammar request only (not the app's check_requested too).
 * Use this where checks are counted; IS_CHECK is for "did the person check at all".
 */
export const IS_SERVER_CHECK = `(
    event = 'api_request'
    AND JSON_VALUE(props, '$.feature') IN UNNEST(@check_features)
    AND NOT IFNULL(ENDS_WITH(JSON_VALUE(props, '$.path'), '/quick'), FALSE)
  )`;
/** Events that mean the user saw an error. */
export const ERROR_EVENTS = ['error_shown', 'client_error'];

/** Windows (days) that screens with distinct counts or percentiles are computed for. */
export const WINDOWS = [7, 28, 90];

/**
 * Consenting users in the newest users_daily snapshot. Only the newest day: a user who turned
 * consent off has no uid there, and an older day's row must not bring the uid back (D3). The
 * constant day filter keeps BigQuery reading the last few partitions only.
 */
export const LATEST_USERS_CTE = `latest_users AS (
  SELECT *
  FROM {{users_daily}}
  WHERE day >= DATE_SUB(DATE(@now), INTERVAL 3 DAY)
    AND day = (SELECT MAX(day) FROM {{users_daily}} WHERE day >= DATE_SUB(DATE(@now), INTERVAL 3 DAY))
    AND uid IS NOT NULL
)`;
