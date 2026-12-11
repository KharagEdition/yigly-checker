# Speed, AI providers, Waiting & after

Three dashboard screens about how fast Yigly answers and what people do when it is slow. Built
2026-12-10 (stacked PRs: `auto_retry` on `api_request` → backend aggregates and API → these screens).

## Where the numbers come from

Every number comes from the server's `api_request` analytics event
(`backend/src/middleware/analytics.middleware.ts`), one per AI request. The hourly job
(`node dist/jobs/analytics-aggregate.js`) turns them into two tables:

| Table | Aggregate (SQL) | API |
|---|---|---|
| `analytics.agg_speed` | `backend/src/analytics/agg/sql/speed.sql.ts` | `GET /v1/admin/analytics/speed?days=7\|28\|90&by=task\|language\|length\|client\|model` |
| `analytics.agg_after_slow` | `backend/src/analytics/agg/sql/after-slow.sql.ts` | `GET /v1/admin/analytics/after-slow?days=7\|28\|90` |

Shapes: `Speed` and `AfterSlow` in `backend/src/modules/analytics-admin/contract.ts`. The tables hold
codes, counts and timings only: no text, no user id, no IP. Every section shows when it was computed and
the SQL version (`speed@1`, `after_slow@1`).

**What is left out.** Rules-only quick checks (`/v1/grammar/quick`) never wait for a model, so they are
not in any of these numbers. Signed-out requests (free try on the website) are in Speed and AI providers
but not in "What people did next" or "Did they come back" (those need a user id; only signed-in people
with analytics consent have one on events).

**Request classes** (used everywhere below):

| Class | Rule | In latency percentiles? | In wait percentiles? |
|---|---|---|---|
| answered | `status` < 400 (a rules answer after an AI failure included) | yes | yes |
| failed | `status` ≥ 500, or `fallback` set (the rules answered because the AI failed) | only if answered by rules | yes |
| gave up | `status` = 499, `abandoned` = true: the app stopped waiting (its timeout, or the person left) | no | yes |
| refused | other 4xx (word limit, rate limit, bad input) | no | no (counted only) |

**Times are UTC.** India/Nepal daytime is roughly 03–13 UTC.

**Fields from later steps.** Hedging fields come with timeout plan Step 2 (PR #538), chunk and
streaming fields with Step 3, `auto_retry` with the first PR of this stack. Until the backend records
them, their sections say "No data yet" instead of showing zeros.

## Speed (`#/speed`)

Filters (in the URL): period (7/28/90 days), break down by (task, language, text length, app, answering
model), over time for (all requests or one key of the breakdown; the busiest 8 keys are offered).

| Chart | Source fields | How to read it |
|---|---|---|
| Over the period (tiles) | `latency_ms`, `status`, `fallback` | Requests; p50 and p95 (p99 under it) of answered requests; share answered within 3 s (1 s and 10 s under it); failed and gave-up shares of requests that made someone wait. The owner's target is 1–3 s: "Within 3 s" is the headline. |
| p50 / p90 / p95 / p99 per day (4 small charts) | `latency_ms` of answered requests | Four separate charts, one percentile each (never one chart with four scales). p50 is the usual wait; p95/p99 are the slow tail people remember. A p99 jump with a flat p50 means a few very slow requests (a provider hiccup or very long texts). |
| Answered within 3 s / Failed / Gave up per day | `latency_ms`, `status`, `fallback`, `abandoned` | Shares per day for the chosen key. Gave-up rising together with p95 = people are timing out. |
| By task / language / length / app / model (table) | `feature`, `detected_language`, `length_bucket`, `user_agent_family`, `answered_model` (else `model`) | Same measures per key, busiest first. Cache hits = share of answers served from the response cache (`cache_hit`). Compare `bo` with `en`, and `xlong` with `short`: length explains most slowness. |
| Median / p95 latency by day of week and hour (heatmaps) | `ts`, `latency_ms` | Stronger blue = slower; hover a cell for the value, empty = no requests. A whole column dark = a slow hour every day (provider load at that time); one dark cell = a one-off. |
| Long texts: chunks and streaming | `chunk_count`, `chunk_cache_hits`, `time_to_first_chunk_ms`, `streamed` | Streamed share (of requests that report it), requests split into chunks and chunks each, chunk cache hit rate (of chunks), time to first chunk p50/p95, and two daily lines. Time to first chunk is what a person with a long text waits before seeing something. "No data yet" until Step 3 ships. |

"App" comes from the request's User-Agent family: `android_app` → Android, `ios_app` → iOS,
`desktop_app` → Windows, browsers → "Browser (website + extension)" (they cannot be told apart
server-side yet), anything else → Other (scripts, tools).

## AI providers (`#/providers`)

Filters: period, heatmap measure (p50 or p95).

| Chart | Source fields | How to read it |
|---|---|---|
| By answering model (table) | `answered_model`/`answered_provider` (Step 2), else `model`/`provider` of the response; `latency_ms`; `ai_ms` | Per model that produced the answer: answers, end-to-end p50–p99, within 1/3/10 s, and model time (time inside model calls; with a hedge both calls count, so it can exceed the wall time). |
| Hedging and fall-back (tiles + daily line) | `first_model`, `hedge_fired`, `hedge_won`, `answered_model`, `fallback` | Chain requests; hedge fired (share of chain requests where the first model was slow enough that a second one started); hedge won (of those, the second answered first); chain fell back (another model answered without a hedge win: the first failed); no model answered; rules answered for the AI. A high "hedge fired" on one first model = that model is often slow; a high "hedge won" = the hedge is paying for itself. |
| First model tried (table) | `first_model`, `first_provider`, `first_attempt_ms`, hedge fields | How the first attempt went per model: its p50/p95 (cut off at the hedge threshold when the hedge fires, so the p95 is capped there), hedge fired/won, fell back, no answer. Compare with "By answering model" for first-attempt vs answered provider. |
| Latency by answering model and hour (heatmap) | `answered_model`/`model`, `ts`, `latency_ms` | Which provider is slow at what time of day (UTC). Hours with fewer than 5 answers are empty, so one slow request does not paint a cell. |

AI failures by provider and error code stay on the Errors screen.

## Waiting & after (`#/waiting`)

Filters: period; for "What people did next": everyone, one task, or one app.

| Chart | Source fields | How to read it |
|---|---|---|
| How long people wait (tiles) | `latency_ms` of answered, failed and given-up requests; `abandoned`; `auto_retry` | Wait p50/p90/p99 (end to end on the server, including requests that failed or were given up: the time a person really sat there), how many requests were given up, and how many were the app's own silent repeats. |
| Wait p90 per day, requests given up per day | same | Two charts, never one with two scales. |
| By app (table) | `user_agent_family` | Wait percentiles, within 3 s, failed, gave up and app retries per app. An app with a high gave-up share and a normal p90 has a timeout that is too short. |
| What people did next (table) | per person: `ts`, `latency_ms`, `status`, `fallback`, `feature`, `auto_retry`, and any later event of theirs | One row per kind of answer: fast (≤ 3 s), slow (3–10 s), very slow (> 10 s), failed, gave up. Columns: what the same person did next, as shares that add up to 100 % per row: the app retried by itself (same Idempotency-Key, ≤ 60 s), ran the same text again (same task, same text length, ≤ 60 s), another task (≤ 60 s), kept using Yigly (any request, or an app event that is not the app's own report of the answer, within 30 min; the apps' checks while typing land here), left (nothing for 30 min). The small line under each share is the difference from fast answers in percentage points: **compare rows, not single numbers**. More "Left" after slow answers than after fast ones is the cost of waiting; more "Ran the same text again" means people retry by hand. |
| Did they come back? (table, 28/90 days) | per person: share of their answers in the window (before the last 7 days) that were slow, failed or given up; any event in the last 7 days | People grouped by that share (none / ≤ 20 % / 20–50 % / > 50 %) and the share of each group active again in the last 7 days. Groups under 20 people are marked "few". It is a signal, not proof: heavy users see more slow answers and also come back more; long texts are slower and written by different people. |

Time for "next" runs from the end of the answer (the event's time) to the start of the next AI request
(its time minus its latency). Answers from the last 30 minutes are left out of "What people did next"
(their next step cannot be known yet). Client events carry the phone's clock, so a skewed clock can move
"kept using" vs "left" at the edges.

## Decisions (2026-12-10)

- Slow = more than **3 s** (the owner's 1–3 s target); very slow = more than **10 s**; "reaction" window
  **60 s**; session gap **30 min**; "came back" = active in the **last 7 days**. Constants in
  `after-slow.sql.ts`; the API returns them so labels always match.
- Retries and "left" are **derived on the server** from each person's event sequence instead of new client
  events, so no app change was needed. To tell the app's automatic repeat from a person's re-run, the
  server now records `auto_retry` (same `Idempotency-Key` for the same task within 2 minutes; the key itself
  is never stored).
- App/platform comes from the User-Agent family (no app sends `X-Client-Platform`), so the website and
  the browser extension both read as "Browser".
- One series per chart and sequential blue for heatmaps, as in the rest of the dashboard: percentiles are
  four small charts, never one multi-axis chart.

## Follow-ups (client events worth adding)

- `ai_action_retried` when a person taps "Try again" after an error (today inferred as "ran the same task
  again within 60 s").
- `ai_action_cancelled` when a person cancels or leaves while waiting (today a 499 cannot tell the app's
  timeout from the person leaving).
- `ai_result_shown` with the client-measured wait (`client_wait_ms`), to include network time the server
  cannot see.
- Send `X-Client-Platform` (and record it on `api_request`) so website and extension separate, and app
  versions can be compared.
- Show hours in the owner's time zone as an option (today UTC, like the rest of the dashboard).
