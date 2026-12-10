# Check speed and Tibetan translation quality (2026-12-09)

Two questions from the owner: why do some checks take 3–5 seconds, and why is Tibetan translation poor?
Investigated on `main` at `fefd6900` (backend deployed at `cf3fd2fd`). No production service was queried:
the numbers come from the code, the stored benchmarks, and new calls to the model providers made from the
owner's PC with the benchmark keys (about $1.85 in total).

## Answers in short

1. **Most of the wait is the model writing its answer, not our server.** A grammar check makes the model
   write the whole corrected text back. Tibetan costs many tokens per character, and DeepSeek 1017 on its
   pinned host (DeepInfra) writes about **150 tokens a second** after a first token at 0.8–2 s. A medium
   Tibetan text (295 output tokens) takes about 3 s, a long one (850 tokens) about **7–8 s**. English with
   Ling takes 0.8–1.8 s. Our own server work is small (see §2), but it was never measured per stage.
2. **The 2.7 s DeepSeek median quoted from #471 is too low.** The benchmark harness stops its clock when
   the response headers arrive, and OpenRouter sends the headers after about 3 s on non-streamed calls while
   the model is still writing. Every call longer than ~3 s is recorded as ~3.0–3.2 s (§3.2). The true times
   for long texts are 2–4 times that. Fixed in this PR (`benchmark/scripts/lib/providers.mjs`).
3. **Not every AI call goes through OpenRouter.** English grammar, tone and humanize, and Tibetan grammar,
   tone, humanize and Tibetan-source translation do. **English-to-Tibetan translation does not**: it runs on
   the old default, Gemini 2.5 Flash-Lite, called directly. So does every other translation, `content`, and
   the last-resort step of both chains (§4).
4. **English-to-Tibetan translation is poor because it runs on Gemini 2.5 Flash-Lite**, which was never
   benchmarked in that direction. A new 270-case run (§5.2) shows it failing **14% of requests** (no Tibetan,
   answers in Chinese, English returned untranslated, broken JSON) and looping until the 4,096-token cap on
   **9%** of them, each such answer taking **8–11 s** (one took 37 s) before failing. That is also one source
   of the long waits. Gemini 3.1 Flash-Lite had **no failures**, the best automatic score with Monlam's
   translator and Gemini 3.8 Flash, a 1.8 s median, at $0.64 per 1,000 translations.
5. **Recommendation:** turn on the new flag `AI_TIBETAN_TRANSLATION_MODEL=google/gemini-3.1-flash-lite`
   (PR "Tibetan translation model flag", off by default) after a native speaker reads a sample, and set
   `AI_TIBETAN_PRIMARY_HOSTS=sail-research/fp4,deepinfra/fp8` to make Tibetan checks about 40% faster on long
   texts (§6). The biggest further gain for long texts is checking sentences or paragraphs in parallel (§6,
   item 3), which needs a benchmark first.

## 1. What timings we store today

| Where | What it holds | Per stage? | Reachable here? |
|---|---|---|---|
| BigQuery `analytics.events`, event `api_request` (`ANALYTICS_SINK=bigquery` in production) | `latency_ms`: from the request reaching the analytics middleware to the response finishing. Plus model, provider, `cache_hit`, `engine`, text length | **No**: one total | No (production credentials) |
| BigQuery `analytics.check_results` (rules vs AI) | `latency_rules_ms`, `latency_ai_ms` (the grammar model call, chain included; 0 on a cache hit) | Only rules vs AI | No |
| New Relic events `AiAnswer` / `AiFailure` (`utils/ai-monitor.ts`) | Which model answered or failed, attempts, fallbacks | **No duration** | No (New Relic login) |
| New Relic transaction traces | Express route timings and outgoing HTTP calls (the agent instruments `http`), so a trace shows our time vs the call to `openrouter.ai` | Yes, sampled | No |
| Firestore `ai_usage/<provider>` (`ai-usage.repository.ts`) | Running totals of tokens, cost and requests per provider | No (no per-request record) | No |
| Logs | `elapsed_ms`, `attempt_ms` per AI call | Yes | **No: the logger writes nothing in production** (`utils/logger.ts`) |
| Heroku router logs | `connect=` and `service=` per request | Total only | No Heroku CLI here, and the 2026-11-27 log sample kept no times |

**Missing:** the split between our own work and the model call, and anything on the client side (network
to Heroku and back). This PR's companion code PR ("record where each AI request's time goes") adds, with no
text and no user id:

- on `api_request`: `quota_ms` (word-quota check), `before_ai_ms` (start to first model call: auth, rate
  limit, quota, cache lookup, AI queue), `ai_ms` and `ai_calls` (all model calls, failed attempts included),
  `after_ai_ms` (last model call to response sent: parsing, Tibetan rules, diff);
- on `AiAnswer`: `callMs` (the call that answered) and `elapsedMs`;
- and a fix: `latency_ms` was computed after the user lookup that runs once the response has been sent, so a
  slow lookup made requests look slower than they were.

The client side (phone or browser to Heroku) still needs the apps to report their own round-trip time on an
event; not done here.

Queries for the owner, once that PR is deployed (BigQuery, `analytics.events`):

```sql
SELECT JSON_VALUE(props,'$.feature') AS feature, JSON_VALUE(props,'$.language') AS lang,
  APPROX_QUANTILES(CAST(JSON_VALUE(props,'$.latency_ms') AS INT64), 100)[OFFSET(50)] AS p50_total,
  APPROX_QUANTILES(CAST(JSON_VALUE(props,'$.latency_ms') AS INT64), 100)[OFFSET(90)] AS p90_total,
  APPROX_QUANTILES(CAST(JSON_VALUE(props,'$.quota_ms') AS INT64), 100)[OFFSET(50)] AS p50_quota,
  APPROX_QUANTILES(CAST(JSON_VALUE(props,'$.before_ai_ms') AS INT64), 100)[OFFSET(50)] AS p50_before_ai,
  APPROX_QUANTILES(CAST(JSON_VALUE(props,'$.ai_ms') AS INT64), 100)[OFFSET(50)] AS p50_ai,
  APPROX_QUANTILES(CAST(JSON_VALUE(props,'$.after_ai_ms') AS INT64), 100)[OFFSET(50)] AS p50_after_ai,
  COUNT(*) AS n
FROM analytics.events
WHERE event = 'api_request' AND DATE(ts) >= DATE_SUB(CURRENT_DATE(), INTERVAL 7 DAY)
GROUP BY feature, lang ORDER BY n DESC
```

New Relic: `SELECT percentile(callMs, 50, 90) FROM AiAnswer FACET task, language, model SINCE 1 day ago`.

Already possible today, without the PR: the same query on `latency_ms` alone, and `latency_ai_ms` in
`analytics.check_results` against `latency_ms` of the same `request_id` for grammar checks.

## 2. Where the time goes: one grammar check

Path: `POST /v1/grammar/check-v2` → `authMiddleware` → `blocklistMiddleware` → `userRateLimiter` →
`validate` → `wordQuota` → `grammarV2Controller` → `grammarService.check` → `executeAiCall` → provider.

| Stage | What runs | Cost | Source |
|---|---|---|---|
| Client → Heroku | TLS to the US region; users are mostly in India and Nepal | Not measured. A new connection costs 2–3 round trips (~0.5–0.9 s at 250–300 ms RTT); a reused one, one | estimate |
| Auth | `verifyAccessToken`: our own JWT, checked in memory (no Firebase call) | < 1 ms | `middleware/auth.middleware.ts` |
| Blocklist | Cached list, refreshed in the background | < 1 ms | `blocklist.middleware.ts` |
| Rate limit | In process memory (production has no Redis) | < 1 ms | `rateLimit.middleware.ts` |
| Word quota | `accessService.getAccess` (cached per user) + **one Firestore transaction** (read + write) | Not measured; typically tens to a few hundred ms. Now `quota_ms` | `word-quota.middleware.ts`, `word-usage.repository.ts` |
| Response cache | Redis lookup. **Off in production** (`REDIS_URL` and `CACHE_KEY_SECRET` unset), so no request is ever answered from it | 0 | `utils/cache.ts`, `docs/audits/2026-11-27/raw/production-facts.md` |
| AI queue | Global semaphore, 10 concurrent model calls | 0 unless busy | `utils/concurrency.ts` |
| Budget check | One Firestore read per provider per 5 minutes, otherwise memory | usually 0 | `ai-usage.repository.ts` |
| **Model call** | OpenRouter → host. Time to first token + output tokens ÷ decode speed | **0.8–8 s** (table below) | §3 |
| Tibetan only: rules + choice call | Rules on the model's text (ms). When the rules leave options (about 11% of benchmark texts), a **second, sequential** small model call picks among them | +0.85 s median on those checks | `grammar.service.ts`, `tib-cost-2026-12-09/four-way/*.pick.jsonl` |
| Diff + response | `computeCorrections`, JSON | ms | |
| Rules vs AI | Runs beside the model, never awaited | 0 on the request | `grammar-v2.controller.ts` |
| Heroku Eco dyno asleep | After 30 idle minutes the dyno sleeps; the next request waits for boot (Node, New Relic, Firestore, 137 MB geo database, Harper) | Not measured; typically several seconds | audit 2026-11-27 REL-14 |

So for a warm dyno, our own work is likely well under half a second, and the model call is the rest. The
new `quota_ms` / `before_ai_ms` / `after_ai_ms` will confirm or correct that.

## 3. Provider time, measured

### 3.1 Live probe (2026-12-09, from the owner's PC in India, app settings: temperature 0.1, thinking off, pinned host)

`hdr` = response headers, `first` = first token (streamed), `end` = last byte. Medium / long = the 50th /
90th percentile input length of each benchmark set.

| Model @ host | Task | Size | Plain: hdr / end | Streamed: first / end | Output tokens |
|---|---|---|---|---|---|
| DeepSeek 1017 @ DeepInfra | Tibetan grammar | short | 1.23 / 1.24 s | 1.03 / 1.38 s | 57 |
| | | medium | **3.14 / 3.34 s** | 0.88 / 2.88 s | 295 |
| | | long | **3.06 / 7.92 s** | 1.46 / 7.08 s | 854 |
| | en → bo translation | medium | 3.08 / 5.90 s | 0.99 / 4.85 s | 401 |
| | | long | 3.19 / 13.22 s | 1.14 / 13.15 s | 1,101 |
| | bo → en translation | long | 2.82 / 2.83 s | 0.81 / 2.80 s | 200 |
| Ling 3.0 flash @ Ant Digital | English grammar | short / medium / long | 0.77 / 1.02 / 1.75 s | first 0.59–0.77 s | 32 / 71 / 170 |
| Gemini 2.5 Flash-Lite (direct) | English grammar | short / medium / long | 1.13 / 1.04 / 1.32 s | first 0.64–1.23 s | 37 / 76 / 173 |
| | en → bo translation | long | **11.95 s** | 1.11 / 7.99 s | **4,095 (looped to the cap)** / 1,219 |

What this shows:

- **Output length decides the time.** English answers are short; Tibetan grammar answers repeat the whole
  text in Tibetan: about 1.2 output tokens per character of input (237 characters → 295 tokens, 737 → 854).
- The prompt is not the problem: it is served from the host's cache (1,408–2,176 cached tokens per call)
  and the first token comes in about 1 s.
- Streaming does not shorten the total, but the first words of a translation could show after ~1 s instead
  of 5–13 s.

### 3.2 Why #471's numbers look capped at 3 s

`benchmark/scripts/lib/providers.mjs` measured `ms` right after `await fetch(...)`, which resolves when the
**headers** arrive, before `r.json()` reads the body. Gemini's API sends its headers only when the answer is
done (measured: headers = end in §3.1), so Gemini times were right. OpenRouter sends headers early on long non-streamed calls (it then keeps
the connection alive while the model writes). In `tib-cost-2026-12-09/four-way/`, 268 of 732 DeepSeek 1017
answers sit at 3.00–3.25 s, and those answers average 715 output tokens against 174 for the rest: at the
measured ~150 tokens a second they took 5–8 s. The same cluster appears for every OpenRouter model in that
run (Qwen, hy3, hy4, Ling). Medians and p90s of OpenRouter models in benchmark runs are therefore only right
for answers under ~3 s. This PR moves the clock after the body is read; earlier result files are not changed.

### 3.3 The same model on other hosts (DeepSeek 1017, streamed, 2 runs × 2 texts each)

| Host | First token | Decode speed | Long Tibetan check (854 tokens) | Price in / out per 1M |
|---|---|---|---|---|
| DeepInfra fp8 (today) | 1.5–2.0 s | 148–165 tok/s | 7.2–7.3 s | 0.098 / 0.294 (measured) |
| **Sail Research fp4** | 1.7–1.9 s | **326–334 tok/s** | **4.3–4.5 s** | 0.02 / 0.20 |
| Cohere fp8 | **0.74–0.81 s** | 129–141 tok/s | 6.8–7.4 s | 0.045 / 0.27 |
| Wafer (US) mxfp4 | 0.6–1.8 s | 165–225 tok/s | 5.7–6.2 s | 0.036 / 0.50 |
| Ambient fp4 | 0.8–2.0 s | 104–189 tok/s | 6.8–7.3 s | 0.045 / 0.25 |
| Novita fp8 (second pinned host in `models.ts`) | — | **HTTP 404: no longer serves 1017** | — | — |

Small sample (4 calls per host, one evening, from India): treat it as a lead, not a measurement. #471 found
Sail fp4 and Cohere fp8 score the same as DeepInfra on 734 Tibetan grammar cases (94.1 / 94.4 vs 94.3, within
noise).

## 4. Does every AI call go through OpenRouter?

No. From `backend/src/config/model-routing.ts`, `models.ts` and the services:

| Request | Model(s) | Reached through |
|---|---|---|
| English grammar, tone, humanize (and More/Reply/custom, which use the `tone` task) | Ling 3.0 flash → DeepSeek v4 flash ×2 → DeepSeek v4.1 flash → Gemini 2.5 Flash-Lite | OpenRouter; last step Gemini direct |
| Tibetan grammar (plus the choice call), tone, humanize | DeepSeek 1017 → DeepSeek v4.1 flash → hy3 → Gemini 2.5 Flash-Lite (3 calls at most, the last kept for Gemini) | OpenRouter; last step Gemini direct |
| Translation **from** Tibetan (Tibetan script in the text) | Tibetan chain | OpenRouter |
| Translation **to** Tibetan from English, and every other translation | **Gemini 2.5 Flash-Lite** (`TASK_MODEL_DEFAULTS.translation`) | **Gemini API direct** |
| `content` (`/v1/content`), grammar in other languages | Gemini 2.5 Flash-Lite | Gemini API direct |
| Default provider (`AI_PROVIDER=gemini`) | Gemini 2.5 Flash-Lite | Gemini API direct |

OpenRouter calls pin one host (`allow_fallbacks: false`), switch thinking off and make no hidden retries
(`openrouter.provider.ts`). The direct Gemini client (`@langchain/google-genai` 0.2.18) has **no way to switch
thinking off**, which does not matter for 2.5 Flash-Lite but would for Gemini 3.x models: that is why the
translation flag reaches Gemini 3.1 Flash-Lite through OpenRouter.

## 5. Tibetan translation

### 5.1 Today

- **English → Tibetan:** Gemini 2.5 Flash-Lite, direct, one call; if the answer has no Tibetan script the
  service retries once with an extra instruction (`translation.service.ts`), so a wrong-language answer costs
  two calls. No other fallback (`AI_FALLBACK_ENABLED` does not apply to Gemini itself).
- **Tibetan → English:** the Tibetan chain, DeepSeek 1017 first.
- Prompt: `modules/translation/translation.prompt.ts` (one prompt for every language, with Tibetan rules).

### 5.2 English → Tibetan: new run `benchmark/results/en-bo-2026-12-09/`

All 270 cases of `benchmark/data/translation/en-bo.jsonl`, the app's prompt, 7 models, $1.77. Automatic criteria only
(see RUBRICS.md): **chrF** against the reference (T3), **facts kept** (T4: numbers and names) and
**language & script** (T5); a failed or unparsable answer scores 0. The references are **not reviewed by a
native speaker** yet, and chrF rewards wording close to one reference, so read the scores as a ranking with a
margin of a few points, not as quality.

| Model | chrF (T3) | Facts (T4) | Script (T5) | Failed | Looped to the 4,096-token cap | Wrong language | Median / p90 | $ per 1,000 |
|---|---|---|---|---|---|---|---|---|
| Gemini 3.8 Flash | **64.9** | 54.8 | 89.8 | 0 | 0 | 0 | 5.78 / 9.80 s | 2.68 |
| Monlam translate (`/ai/translate`) | 63.6 | 54.4 | 91.7 | 0 | 0 | 0 | 2.24 / 3.93 s | free allowance |
| **Gemini 3.1 Flash-Lite** | **63.3** | 54.3 | 90.7 | **0** | 0 | 0 | **1.77 / 3.46 s** | **0.64** |
| GLM-5.2 | 58.2 | 54.6 | 90.3 | 1 | 0 | 0 | ≥3.07 (capped) | 2.43 |
| Gemini 3.5 Flash-Lite | 57.9 | 54.9 | 87.6 | 1 | 1 | 0 | 1.57 / 3.50 s | 0.95 |
| DeepSeek 1017 (Tibetan chain step 1) | 56.9 | 55.6 | 90.8 | 0 | 0 | 0 | ≥3.07 (capped) | 0.15 |
| **Gemini 2.5 Flash-Lite (production)** | **42.1** | 53.5 | 72.9 | **37 (14%)** | **25 (9%)** | 14 | 2.29 / 5.25 s | 0.22 |

chrF by length (short / medium / long): Gemini 3.1 Flash-Lite 64.2 / 62.1 / 64.2, Gemini 2.5 Flash-Lite
42.0 / 42.9 / 41.0, DeepSeek 1017 53.1 / 57.0 / 60.4. "Failed" = no usable answer (unparsable, wrong language
capped, provider error). The looping answers took 8–11 s each (one 37 s).

Times for DeepSeek 1017 and GLM-5.2 are OpenRouter header times (capped near 3 s, §3.2; the true en → bo
times are in §3.1); Gemini times are true; Monlam's were not checked. Monlam's translator ran on the free allowance; it has no published production price, a 10
requests/minute limit and a daily cap, so it is not an option today.

Examples (from the run; case id, then each model's answer):

- `en-bo-010` "I could not sleep last night because the neighbors were very noisy." Gemini 2.5 Flash-Lite
  answered in **Chinese**; Gemini 3.1 Flash-Lite, DeepSeek 1017 and Monlam answered in Tibetan.
- `en-bo-150` (a 4-sentence paragraph): Gemini 2.5 Flash-Lite returned the **English unchanged**.

### 5.3 Tibetan → English: run `tib-2026-10-27` (284 cases, judged blind by Claude)

| Model | Combined | Adequacy (T1) | Fluency (T2) | Facts (T4) | Median / p90 | $ per 1,000 |
|---|---|---|---|---|---|---|
| Gemini 3.8 Flash | 94.0 | 98.7 | 95.7 | 90.3 | 2.96 / 4.62 s | 1.40 |
| **Gemini 3.1 Flash-Lite** | **93.8** | **98.2** | 96.1 | 89.7 | 1.31 / 2.13 s | 0.37 |
| GLM-5.3 | 93.3 | 96.9 | 95.3 | 89.8 | | |
| Gemini 3.5 Flash-Lite | 93.2 | 97.6 | 94.6 | 91.6 | 1.30 / 1.82 s | 0.49 |
| Gemini 2.5 Flash-Lite | 91.4 | 92.4 | 93.5 | 95.9 | 1.45 / 2.30 s | 0.13 |
| DeepSeek 1017 (today) | 91.3 | 93.2 | 92.8 | 92.7 | 0.86 / 1.39 s | 0.07 |
| hy3 | 89.7 | 90.7 | 91.3 | 95.8 | 1.74 / 2.29 s | 0.13 |

(Median/p90 and cost recomputed from the run's raw outputs; bo→en answers are short, so the header cap does
not affect DeepSeek here.) Gemini 3.1 Flash-Lite translates the meaning more completely (adequacy +5 points)
at 5 times DeepSeek's price, about $0.30 more per 1,000 translations, and 0.45 s slower.

Monlam's own translator scored 91.1 (auto only, 7 cases, 2026-11-06 probe): too few cases to rank.

### 5.4 Recommendation

1. **Switch both directions to Gemini 3.1 Flash-Lite** with the new flag:
   `AI_TIBETAN_TRANSLATION_MODEL=google/gemini-3.1-flash-lite`. The Tibetan chain stays behind it (DeepSeek
   1017, then Gemini 2.5 Flash-Lite as the last resort), so an outage of Google's hosts falls back as today.
   - en → bo: from 14% failures and 9% runaway answers to none in the run; 1.8 s median.
   - bo → en: +2.5 combined, +5 adequacy.
   - Cost: $0.64 per 1,000 en → bo translations (measured), $0.37 bo → en. Translation is a small share of
     traffic (1 translation request in the 1,500-line log sample of 2026-11-27).
   - Before switching on: a native speaker reads 20–30 of its en → bo answers in
     `benchmark/results/en-bo-2026-12-09/outputs/gemini-3.1-flash-lite/` (the references are unreviewed).
2. Not Gemini 3.5 Flash-Lite through the app: OpenRouter refuses it with thinking off ("Reasoning is
   mandatory", checked 2026-12-09), and the app always sends thinking off.
3. Not Gemini 3.8 Flash: about the same scores, 3× slower (5.8 s median en → bo) and 4× the price.
4. Later: judge the en → bo run blind (`node benchmark/scripts/judge-prep.mjs --run en-bo-2026-12-09`) and
   get the references reviewed, then decide whether the flag becomes the default.

## 6. Speedups, in order of value for effort

| # | Change | Expected effect | Effort / risk |
|---|---|---|---|
| 1 | **Set `AI_TIBETAN_PRIMARY_HOSTS=sail-research/fp4,deepinfra/fp8`** (config var, exists) | Tibetan decode ~2× faster: long checks ~7.3 → ~4.4 s, medium ~3.7 → ~2–3 s; also cheaper | Config only. fp4; same score in #471's 734-case run; small speed sample (§3.3). Watch `AiAnswer.callMs` after |
| 2 | **Switch Tibetan translation** (`AI_TIBETAN_TRANSLATION_MODEL`, §5.4) | Ends 8–11 s runaway en → bo answers and the failures | Config only, after native review |
| 3 | **Check long Tibetan texts in parallel pieces** (split at paragraph or `།` groups, one call per piece, merge the fixed text) | Time ≈ the slowest piece instead of the whole: a long check ~7 s → ~1.5–2 s; the cached prompt keeps cost nearly the same | Code + benchmark (context across sentences, honorific consistency) |
| 4 | **Cap the answer length** (`maxTokens` from the input length, e.g. 2× input tokens + 300, instead of 4,096) | A looping model stops in 1–2 s instead of 8–37 s, then the chain moves on | Small code change in the providers; needs a test with Tibetan worst cases |
| 5 | **Fix the dead hosts in `models.ts`**: Novita no longer serves DeepSeek 1017 or v4.1 flash | When the first host fails, today's in-model fallback is a guaranteed 404 before the next model | One-line config PR |
| 6 | **Heroku Basic dyno instead of Eco** ($7/month vs Eco's shared hours) | No sleep: removes the boot wait for the first check after 30 quiet minutes, which for a small product is most first checks | Owner decision; measure one cold start first |
| 7 | **Stream translations (and tone/reply) to the clients** | First words after ~1 s instead of the whole answer at 2–13 s | Clients + backend (SSE exists for `/v1/content`) |
| 8 | **Ask the model for edits, not the whole text** | Output tokens drop by most of the text for mostly-correct input, the main cost of time | Research: #471's "edits-first" prompt lost 6.1 points; a different format (edit list, text reconstructed by us) needs a benchmark |
| 9 | **Skip the model when the rules leave nothing to check** (rules-first gate) | No model call at all for many clean texts | #471: untestable on the benchmark (83–89% of real text would skip); measure on traffic first |
| 10 | Turn on the confirmed-answer cache (`REDIS_URL` + `CACHE_KEY_SECRET`) | Only repeated texts (3 identical answers first); small effect on speed | Owner decision (privacy notes in `cache.ts`) |
| 11 | Shorter prompt | Little: the prompt is cached and the first token already comes in ~1 s | #471 compact prompt: same quality, 14% shorter |

Not recommended for speed: another model for Tibetan grammar. The faster cheap ones scored 2–6 points lower in
#471, and the time is in the output length, which every model shares.

## 7. Open items

- Measure on production after the timing PR: `quota_ms`, `before_ai_ms`, `after_ai_ms`, and `callMs` by model.
- One cold-start measurement on the Eco dyno.
- Client-side round trip (apps report total time on an event).
- Native review of the en → bo references and of Gemini 3.1 Flash-Lite's answers; blind judging of the run.
- A benchmark for parallel pieces (item 3) and for an edit-list output format (item 8).

## Sources

- Code: `backend/src/config/models.ts`, `config/model-routing.ts`, `providers/ai/*.ts`, `utils/ai-executor.ts`,
  `modules/grammar/grammar.service.ts`, `modules/translation/translation.service.ts`,
  `middleware/{analytics,word-quota,auth}.middleware.ts`, `repositories/ai-usage.repository.ts`, `utils/cache.ts`.
- Benchmarks: `benchmark/results/tib-2026-10-27/` (bo→en, judged), `benchmark/results/en-bo-2026-12-09/` (new,
  auto-scored), PR #471 `benchmark/results/tib-cost-2026-12-09/` (latencies re-read, §3.2),
  `benchmark/results/monlam-grammar-2026-11-06/README.md`.
- Docs: `docs/ai-models/TIBETAN-COST-ACCURACY.md` (#471), `ENGLISH-MODEL-ROUTING.md`,
  `docs/audits/2026-11-27/raw/{production-facts,release-ci}.md`.
- Live calls on 2026-12-09: latency probe (§3.1), host probe (§3.3), flag check (one call each to Gemini 3.1 and
  3.5 Flash-Lite through OpenRouter with the app's settings). OpenRouter public model and endpoint lists (no key).
