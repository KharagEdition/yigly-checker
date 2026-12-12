# Analytics jobs and the dashboard API (backend)

How the numbers behind the staff dashboard (`Analytics/`) are made. The plan is in
`docs/analytics/ANALYTICS-PLAN.md` (§6 analysis, §7 dashboard, §10 steps 10–12).

## Jobs (Heroku Scheduler)

| Job | When | Writes | Reads |
| --- | --- | --- | --- |
| `node dist/jobs/analytics-snapshot.js` | daily, 00:30 UTC | `analytics.users_daily` (today's partition), `analytics.identities` (MERGE) | Firestore users, profiles, word counters; 3 days of `events` |
| `node dist/jobs/analytics-aggregate.js` | hourly | `analytics.agg_*`, `safety.agg_risk` | recent partitions of `events`, `feedback`, `check_results`, `users_daily`, `safety.requests`, `safety.signins` |

Both do nothing unless `ANALYTICS_SINK=bigquery`. Both exit 1 when a part failed; the other parts
still run. An aggregate whose source table does not exist yet fails until a later plan step creates
it: `rules_vs_ai` needs `check_results` (step 4); `who_where` needs `events.ip_country` (step 2);
`risk` needs `safety.requests` and `safety.signins` (step 2).

Check the SQL after a deploy without running it (BigQuery validates each query and reports the bytes
it would bill, at no cost):

    heroku run -a yiglychecker-api node dist/jobs/analytics-aggregate.js --dry-run

Run one aggregate: `node dist/jobs/analytics-aggregate.js --only=funnel,retention`.

The speed screens' charts and how to read them: [`Analytics/docs/SPEED-DASHBOARD.md`](../../Analytics/docs/SPEED-DASHBOARD.md).

## Aggregates (`backend/src/analytics/agg/`)

| Aggregate | Table | How |
| --- | --- | --- |
| `kpis_daily` | `agg_kpis_daily`, `agg_attention` | daily metrics, 185 days; attention list in TypeScript (`attention.ts`) |
| `funnel` | `agg_funnel` | people per step, by week, platform, country, heard-from and UTM source, 90 days |
| `retention` | `agg_retention` | weekly sign-up cohorts, weeks 0–12 |
| `health` | `agg_health` | features in SQL, explainable score in TypeScript (`health.ts`) |
| `rules_vs_ai` | `agg_rules_vs_ai` | per language and rule, from `check_results`; accept rates from suggestion events |
| `who_where` | `agg_who_where` | stated vs IP country, demographics, latency by IP country × hour |
| `risk` | `safety.agg_risk` | metrics in SQL, flags in TypeScript (`risk.ts`); in the safety dataset because it names accounts without consent |
| `usage` | `agg_usage` | requests, words, tokens by plan, feature, model; users near their limit; payment events |
| `errors` | `agg_errors` | client errors, AI failures, 5xx |
| `visit_sources` | `agg_visit_sources` | website visits (web `app_opened` with `cold_start` and a `channel`, PR #547) per day, channel, source, medium, campaign and landing page, with how many of those sessions used the free try, hit its limit, started sign-up or chose a sign-in method; 90 days. Labels re-checked in TypeScript (`visit-sources.ts`); a day keeps its 1,000 most visited label sets and counts the rest per channel as `other`. Counts only, no ids |
| `speed` | `agg_speed` | AI request latency percentiles (p50–p99), wait time, share within 1/3/10 s, failures, abandons (499), hedging, chunks and streaming; per day, per window, per UTC hour and day of week; by task, language, length, app, answering and first model. Rules-only `/quick` left out |
| `after_slow` | `agg_after_slow` | what the same person did after a fast, slow (> 3 s), very slow (> 10 s), failed or abandoned answer (app retry, re-run of the same text, other task, kept using, left; the apps' own follow-up events and server events do not count as using; fair-use rules answers are not failures), and whether people with many slow answers were active again in the last 7 days. Consenting signed-in users only; counts only |

Rules for the SQL (`backend/src/analytics/warehouse/warehouse.ts`, tested):
- Values only as `@parameters`. Each `@name` must be given, and each given value must be used.
- Tables only as `{{placeholders}}` from an allow-list.
- Every read of a day-partitioned table filters `ts >= TIMESTAMP_SUB(@now, …)`.
- Every query has a bytes-billed cap (`ANALYTICS_MAX_BYTES_BILLED`, default 5 GB).
- No text column and no raw IP is ever selected.

Change a query → bump its `version`. Every row stores `sql_version`, which the dashboard shows.

## API

`/v1/admin/analytics/*`, Firebase ID token of a staff account (`analyst`, `admin`, `owner`). The
contract is `backend/src/modules/analytics-admin/contract.ts`. Every screen answers
`{ meta: { computedAt, stale, sqlVersion, window, source }, data }`. `bots` and the text reveal
route are owner/admin only. Answers are cached for 5 minutes per filter set.

## Config vars

| Var | Default | What |
| --- | --- | --- |
| `ANALYTICS_DASHBOARD_ORIGINS` | empty | The dashboard's site(s), for CORS. |
| `BIGQUERY_SAFETY_DATASET` | `safety` | Safety-layer dataset. |
| `ANALYTICS_MAX_BYTES_BILLED` | `5000000000` | Bytes-billed cap per query. |

## Cost

- Load jobs and dry runs are free.
- Each aggregate reads 1–185 days of a few columns. At today's volume (hundreds of events a day) that is
  kilobytes; BigQuery bills at least 10 MB per query. Hourly runs come to about 11 × 24 × 30 ≈ 7 900
  queries, around 80 GB of the 1 TB free tier a month. Dashboard reads are cached for 5 minutes.
- The cap is per query. As a ceiling for the whole project, set a BigQuery custom quota (Query usage
  per day) in the Google Cloud console, e.g. 30 GB/day.
- If volume grows 100×, check `--dry-run` bytes; then run the long-window aggregates (`kpis_daily`,
  `funnel`, `usage`, `errors`, `rules_vs_ai`) daily with `--only=` and keep the rest hourly.

## Privacy

- Analytics `agg_*` tables follow consent rule D3. Uids appear only for consenting users, from the
  newest `users_daily` snapshot: a user who turns analytics off drops out at the next run.
- Account deletion also erases `agg_health` and `agg_usage`. `safety.agg_risk` is rebuilt hourly from
  `safety.requests`, so a deleted account leaves it when the safety layer erases its requests.
- Event props are short codes only (the ingest refuses anything else), so UTM sources, screens and
  error codes shown on the dashboard cannot carry text or emails.
