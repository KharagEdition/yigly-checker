# Hedged second attempt (timeout plan Step 2)

Status: built, **off by default** (`AI_HEDGE_ENABLED=false`). Code: `src/utils/ai-hedge.ts`,
`src/utils/ai-executor.ts` (`executeAiChain`). Tests: `tests/unit/ai-hedge.test.ts`,
`tests/unit/model-chain.hedge.test.ts`, `tests/unit/request-timings.test.ts`.

## What it does

Most slow answers are one slow host, not a slow request. When the **first** call of a model chain
(English or Tibetan chain, `config/model-routing.ts`) has not answered within a "slow" threshold, the
executor starts **one** second call on the next model of the same chain. The first valid answer wins
(it must pass the same `validate` as any chain answer), the other call is aborted (`AbortController`,
which stops the provider's HTTP request). If both fail, the chain goes on exactly as before.

```
t=0      first model (e.g. ling-3.0-flash)  ───────────────────────────X aborted
t=2.5s   threshold passed, budget ok  →  next model (deepseek-v4-flash) ──✓ answer used
```

It lives in the routing layer, so every caller of `executeAiCall` that runs a chain gets it, including
each chunk call of Step 3 (chunked long texts): each chunk is its own chain call with its own chance to hedge.

## Decisions

| Question | Decision | Why |
|---|---|---|
| Which call may hedge? | Only the first call of a chain, once. | "Users rarely wait on one slow provider"; later calls are already fallbacks. |
| Hedge target | The next planned call whose model differs from the first (English: deepseek-v4-flash, Tibetan: deepseek-v4.1-flash). It **uses that planned call**: if both fail, it is not repeated. | Same pinned host would likely be just as slow. Keeps `MAX_CALLS_PER_REQUEST = 3` (security audit BE-8): a hedge never adds calls beyond today's worst case. |
| Threshold | `max(floor, p90)` of recent first-call times for task + model + length bucket (short / medium / long / xlong, same steps as `calcAiTimeout`), rolling window of the last 200 answers per key. `AI_HEDGE_DEFAULT_MS` until `AI_HEDGE_MIN_SAMPLES` answers. Then capped at **60% of the first call's time limit** (never below the floor). | A long Tibetan text legitimately takes 7–8 s; one threshold for all lengths would hedge every long text. The 60% cap makes sure a hedge starts while it can still help: at or past the limit the first call times out and the ordinary fallback runs anyway. |
| Survivorship | When the hedge wins, the first call's time so far (a lower bound) is still recorded. | Otherwise slow answers would never enter the window and the p90 would drift down, hedging more and more. |
| Samples while off | Recorded even with the flag off (in memory, numbers only). | Turning it on starts from real numbers instead of the default. |
| Time left | No hedge when less than `AI_HEDGE_MIN_REMAINING_MS` of the request's deadline is left at the threshold. The hedge's own limit is `min(time left, 40% of the budget)`, like any chain call. | A hedge that cannot finish only costs money. |
| Cost cap | Token bucket: every chain request (with hedging on) adds `AI_HEDGE_BUDGET_RATIO` of a token, up to `AI_HEDGE_BUDGET_BURST`; a hedge takes one. Checked only when a hedge would start. | In an outage where every first call is slow, hedges are at most ratio × requests (+ burst): spend rises by ~10%, not 100%. Per-dyno, in memory (one web dyno today). |
| Billing | Unchanged. Words are charged once per request by `word-quota.middleware` (Step 1 idempotency intact). For the token quota (`onTokenUsage`), only the **winner's** tokens reach the user; with no winner (both failed) every reply that came back counts, as for a failed attempt today. The server-wide AI cost record (`aiUsageRepository`) keeps every call whose reply came back. An **aborted** loser records nothing (usage is only known when a reply arrives), although the provider may still bill its input and part of its output: the same gap as a timed-out call today, now up to `AI_HEDGE_BUDGET_RATIO` of requests. Compare provider invoices with the recorded spend while hedging is on. | |
| Failures | A call that really failed while the other answered is still recorded as an `AiFailure` (New Relic) and in `ai_failed` meta; an aborted loser is not a failure. A loser stopped by **our** AI budget (`AI_BUDGET_EXCEEDED`, checked per provider) is logged but does not stop the chain when the other call answered: the user gets that answer. | Keeps provider health honest; never throws away a valid answer. |
| Streaming | `hedgedStream()` decides **before the first chunk** only: after the first chunk is passed on, one stream runs to the client and nothing is hedged. Never two streams to the client. **Not wired today**: the only stream (`/v1/content`) runs on the task default model with no chain, so there is no second model to hedge with. | Ready (and tested) for a streaming path that gets a chain. |
| Default-model path | Not hedged (translation other than Tibetan source, content, other languages): it has a single model (the Gemini fallback only runs on errors for non-Gemini defaults). | No second model in a chain. |
| Concurrency | The hedge does not take a second `aiRequestLimiter` slot. | It lasts at most one attempt and is capped by the budget. |

## Config (all in `src/config/env.ts`, `.env.example`)

| Variable | Default | Meaning | Recommended |
|---|---|---|---|
| `AI_HEDGE_ENABLED` | `false` | Master switch. | `true` after a week of `first_attempt_ms` data (see below) |
| `AI_HEDGE_FLOOR_MS` | `2500` | The threshold never goes below this. | `2500` (English Ling median 0.8–1.8 s; DeepSeek first token 0.8–2 s) |
| `AI_HEDGE_DEFAULT_MS` | `4000` | Threshold before a key has enough answers (still capped at 60% of the call's limit). | `4000` |
| `AI_HEDGE_MIN_SAMPLES` | `20` | Answers needed before the p90 is used. | `20` |
| `AI_HEDGE_BUDGET_RATIO` | `0.1` | Share of chain requests that may hedge. | `0.1` (raise to `0.15` if `hedge_won` is high and cost is fine) |
| `AI_HEDGE_BUDGET_BURST` | `3` | Hedges allowed at once on top of the ratio (bucket size; starts full). | `3` |
| `AI_HEDGE_MIN_REMAINING_MS` | `3000` | No hedge with less than this left of the deadline. | `3000` |

Invalid numbers fall back to the default (the app never fails to start on a typo). The window (200
answers) and the 60% cap are constants in `ai-hedge.ts`.

## Analytics (no text; names and numbers only)

New `api_request` props (`middleware/analytics.middleware.ts`, from `analytics/request-timings.ts`).
All are `null` when the request made no chain call (cache hit, rules only, default-model path):

| Field | Type | Meaning |
|---|---|---|
| `hedge_fired` | bool | A hedge started in any chain call of this request. `false` when hedging is off. |
| `hedge_won` | bool | A hedge answered first in any chain call. |
| `hedge_count` | int | Hedges started in this request (more than 1 only with several chain calls: Step 3 chunks, Tibetan choice call). |
| `first_provider` | string | Provider of the first call of the request's first chain call (e.g. `openrouter`). |
| `first_model` | string | Its model (e.g. `inclusionai/ling-3.0-flash`). |
| `first_attempt_ms` | int | How long that first call ran: until it answered, failed, or was aborted because the hedge won (then a lower bound). Recorded with hedging off too. |
| `threshold_ms` | int | The slow threshold used for that call; `null` when hedging is off or no other model existed. |
| `answered_provider` | string | Provider of the call that produced the last answer (`null` when nothing answered). |
| `answered_model` | string | Its model. |

Existing fields keep their meaning. Note: with a hedge, two calls overlap, so `ai_ms` (sum of call
times) can exceed the wall time and `ai_calls` counts both.

New Relic `AiAnswer` events get `hedgeFired` / `hedgeWon` when hedging is on.

Example queries (BigQuery):

```sql
-- How often and how well hedging works, per feature and language
SELECT JSON_VALUE(props,'$.feature') AS feature, JSON_VALUE(props,'$.detected_language') AS lang,
  COUNTIF(JSON_VALUE(props,'$.hedge_fired') = 'true') / COUNT(*) AS hedge_rate,
  SAFE_DIVIDE(COUNTIF(JSON_VALUE(props,'$.hedge_won') = 'true'), COUNTIF(JSON_VALUE(props,'$.hedge_fired') = 'true')) AS hedge_win_rate
FROM analytics.events WHERE event = 'api_request' AND JSON_VALUE(props,'$.first_model') IS NOT NULL
GROUP BY 1, 2;

-- First-call p50 / p90 per model and length bucket (what the threshold learns from)
SELECT JSON_VALUE(props,'$.first_model') AS model, JSON_VALUE(props,'$.length_bucket') AS bucket,
  APPROX_QUANTILES(CAST(JSON_VALUE(props,'$.first_attempt_ms') AS INT64), 100)[OFFSET(50)] AS p50,
  APPROX_QUANTILES(CAST(JSON_VALUE(props,'$.first_attempt_ms') AS INT64), 100)[OFFSET(90)] AS p90
FROM analytics.events WHERE event = 'api_request' AND JSON_VALUE(props,'$.first_attempt_ms') IS NOT NULL
GROUP BY 1, 2;
```

## Rollout

1. Deploy with the flag off: `first_attempt_ms`, `first_model`, `answered_model` start filling.
2. After a few days, check p90 per model and bucket. If the short/medium p90 sits well under 2.5 s, turn on
   `AI_HEDGE_ENABLED=true` with the defaults.
3. Watch `hedge_rate` (should stay ≤ ~10%), `hedge_win_rate` (a hedge that rarely wins only costs money),
   the p95 of `latency_ms`, and AI spend. Off again: `AI_HEDGE_ENABLED=false`, no deploy needed.

## Not verified

- No live provider was called: behaviour is tested with fake providers on fake timers. That LangChain
  aborts an OpenRouter/Gemini call on `AbortSignal` is relied on as today (timeouts already use it).
- Long texts: the hedge model (DeepSeek v4.1 flash on DeepInfra) is not faster at writing long Tibetan
  answers, so hedges there rarely win; Step 3 (chunking) is the real fix for those.
