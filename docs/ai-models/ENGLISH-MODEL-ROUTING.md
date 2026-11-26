# English model routing: which models answer, and why

**Status:** in use · **Decided:** 2026-10-26 · **Applies to:** English grammar, tone and humanize · **Same for:** free and premium users

This is the decision record for engineers and AI assistants. It says what the app does, why, what evidence the decision rests on, what it does **not** cover, and how to operate and change it.

## 1. The decision in one table

| Question | Decision |
|---|---|
| Which model answers English grammar, tone and humanize? | **`inclusionai/ling-3.0-flash`** (via OpenRouter, host Ant Digital fp8; Novita until 2026-11-25) |
| What if it fails? | Fallback chain: **ling-3.0-flash × 1 attempt → deepseek-v4-flash × 2 attempts → deepseek-v4.1-flash × 1 attempt → Gemini 2.5 Flash-Lite × 1 attempt** (last resort, only if OpenRouter itself is failing). **One request makes at most 3 calls**, the third kept for the last resort, so in practice: ling → deepseek-v4-flash → Gemini; and it stops after 2 replies that are not valid JSON (security audit 2026-11-04, BE-8; `MAX_CALLS_PER_REQUEST` in `backend/src/utils/ai-executor.ts`). |
| What does a premium user get? | The **same models**. The tier changes quotas, never the model. |
| What about Tibetan, translation, content, other languages? | **Tibetan grammar, tone, humanize and translation have their own chain** (DeepSeek v4.1-flash-1017 → DeepSeek v4.1-flash → hy3 → Gemini, within the same 3-call cap, so hy3 runs only without a Gemini key; `docs/ai-models/TIBETAN-GRAMMAR-ENGINE.md`, section 9.1). Everything else: **unchanged, Gemini 2.5 Flash-Lite** (see section 7). |
| How do we keep the cost down? | Pin one host per model and keep the prompt prefix stable, so the host's **prompt cache** is hit (section 5). |
| Thinking / reasoning mode? | **Off** for every request. The benchmark measured no-thinking mode. |
| Rollback? | Set `AI_ENGLISH_CHAIN_ENABLED=false` (or remove `OPENROUTER_API_KEY`): English goes back to Gemini. No deploy of code needed. |

### How the app knows the text is English (and not Tibetan)

The server decides from the text itself (`backend/src/utils/language.detector.ts`), not only from what the client says:

| Step | Rule |
|---|---|
| 1 | If the text is **30% or more Tibetan script** (Unicode U+0F00 to U+0FFF) it is Tibetan (`bo`). |
| 2 | Otherwise Chinese or Devanagari characters give `zh` or `hi`. |
| 3 | Plain Latin letters with French or Spanish accents give `fr` or `es`. |
| 4 | Anything else is English (`en`). |

When a client sends `language: "auto"` this result is used. When a client sends an explicit language it is used, **except** that mostly-Tibetan text always counts as Tibetan (`languageForRouting`), so a client that wrongly labels Tibetan text as `en` can never send it to the English models. English text with a single Tibetan word in it stays English.

## 2. Why ling-3.0-flash is the primary model

The benchmark ran 16 fast, cheap models on 758 English cases (354 grammar, 174 tone, 230 humanize), 12,128 answers in total, through the app's real prompts. Every answer got three scores: **Auto** (code checks), **Judge** (Claude reading the answer against `benchmark/JUDGE_GUIDE.md`, model names hidden) and **Combined = 70% Judge + 30% Auto**. Full method: `benchmark/FLOW.md`, `benchmark/RUBRICS.md`. Raw data and charts: `benchmark/results/en-fast-2026-10-23/`.

| Model | Role | Combined | Judge | Auto | Grammar | Tone | Humanize | Median s | Fastest s | Real $/1M in | Real $/1M out | Real $ per 1,000 requests |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| deepseek-v4.1-flash | last OpenRouter fallback, best quality | **89.9** | 88.7 | 92.8 | 93.9 | 90.6 | 85.3 | 0.68 | 0.62 | 0.14 | 0.42 | 0.053 |
| deepseek-v4-flash | first fallback, fastest | 87.1 | 86.4 | 88.8 | 92.5 | 87.8 | 81.0 | **0.38** | 0.34 | 0.09 | 0.18 | 0.045 |
| **ling-3.0-flash** | **primary, cheapest** | **85.5** | 84.1 | 88.7 | 91.5 | 86.3 | 78.8 | 1.13 | 0.33 | 0.021 | 0.063 | **0.012** |
| gemini-2.5-flash-lite | previous default | 85.0 | 84.0 | 87.1 | 90.7 | 84.7 | 79.4 | 1.10 | 0.78 | 0.10* | 0.40* | 0.099* |
| gemini-3.1-flash-lite | considered | 85.5 | 84.8 | 87.2 | 88.3 | 85.1 | 83.1 | 0.95 | 0.68 | 0.25* | 1.50* | 0.281* |

Scores are 0 to 100. Prices are US dollars. "Real" prices were measured on the pinned host with `benchmark/scripts/price-probe.mjs`, not read from a price list. `*` means a list price that could not be measured (Google reports tokens, not a bill; `gemini-3.1-flash-lite` is an estimate to verify on Google's pricing page).

**The reasoning, in numbers:**

| Comparison | Quality | Cost | Speed |
|---|---|---|---|
| ling vs the previous default (Gemini 2.5 Flash-Lite) | **Same** (85.5 vs 85.0 combined; judge 84.1 vs 84.0) | **About 8× cheaper** ($0.012 vs $0.099 per 1,000 requests) | **Same** (1.13 s vs 1.10 s median) |
| ling vs the best model (deepseek-v4.1-flash) | 4.4 points lower (85.5 vs 89.9; judge 84.1 vs 88.7) | **4.4× cheaper** ($0.012 vs $0.053) | Similar (1.13 s vs 0.68 s) |

Ling does **not** beat the previous default on quality; it matches it at one eighth of the cost. The best model is better by about 4 points for 4.4× the cost. The decision is to take the cheapest model that is as good as what we ran before, and use the better models only when Ling fails.

**Known weak spots of Ling (why there is a chain):**

- **Humanize is its weakest task** (78.8; the best model scores 85.3).
- **Tone replies sometimes break the format:** 4 of its 174 tone answers (2.3%) were unusable in the benchmark (wrong format); none in grammar or humanize. In production the chain treats a reply that is not valid JSON (or an empty rewrite) as a failed attempt and moves to the next model, so the user does not see it.
- **Long texts score lower** for every model; Ling drops from 89.8 on short texts to 80.5 on long ones (combined, all tasks). The best model drops too, from 92.4 to 86.6.
- **One host at a time.** On 2026-10-26 only Novita worked (DeepInfra returned "Provider returned error", 8 of 8 calls). By 2026-11-25 Novita no longer served Ling; OpenRouter listed only `antdigital/fp8` and `deepinfra/fp4`. Both answered 7 of 7 live grammar, tone and humanize calls through the app's code. Ling is pinned to **Ant Digital fp8**: faster in that test (median about 0.78 s vs 1.1 s), fp8 rather than fp4, and the host the grammar-quality benchmark of 2026-11-25 ran on (all 354 Ling answers billed at Ant Digital's price; grammar F0.5 95.7 with the shipped prompt, DeepSeek v4 Flash 96.0; `docs/engineering/GRAMMAR-QUALITY.md` §4 in PR #276). The combined scores in the table above were measured on Novita and were not re-run.

## 3. Why these fallbacks, in this order

| Step | Model | Attempts | Why it is here |
|---|---|---|---|
| 1 | `inclusionai/ling-3.0-flash` | **1** | Cheapest, same quality as before. One attempt: if it fails, a fast model should answer instead of Ling being retried. |
| 2 | `deepseek/deepseek-v4-flash` | **2** | **Fastest good model** (0.38 s median, 0.69 s for the slowest 10%) at a similar price ($0.045 per 1,000 requests, 4× Ling, still half of Gemini). It is better than Ling (87.1 vs 85.5). Fast failures are covered quickly; two attempts because a transient error on a fast, cheap model is usually gone on the retry. |
| 3 | `deepseek/deepseek-v4.1-flash` | **1** | **Best English quality in the benchmark** (first in grammar, tone and humanize). The last OpenRouter model, so it runs on several hosts (availability beats cache hits here). One attempt: a second try would only add waiting time. |
| 4 | the task default, **Gemini 2.5 Flash-Lite** | **1** (last resort) | Not an OpenRouter model: it is there for the day OpenRouter itself is down, out of credit or rate-limiting everything. Users keep getting answers (at the old, higher price) instead of an error. It is skipped when `GEMINI_API_KEY` is not set, so a missing key can never hide the real error. It only gets a turn if time is left on the shared deadline (25 s at most); when OpenRouter hangs rather than fails, the deadline can run out first. |

The OpenRouter attempt numbers are in `ENGLISH_MODEL_CHAIN` (`backend/src/config/models.ts`); the Gemini last resort is added in `getModelChain` (`backend/src/config/model-routing.ts`). The single attempt on the last models is a judgement call; change the number there if you want a retry.

**What counts as a failed attempt:** a provider error (HTTP 4xx/5xx, rate limit), a timeout, a network error, or a reply the service rejects (not valid JSON for grammar and tone; an empty rewrite for humanize). **The one exception:** when the server-wide AI budget is exhausted (`AI_BUDGET_EXCEEDED`), the chain stops at once, because every model shares that budget.

**Time limit.** The whole chain shares one deadline (the existing `calcAiTimeout`, at most 25 s, because Heroku cuts a request at 30 s). One attempt may use at most 40% of it (never less than 4 s), and no attempt starts with less than 1.5 s left. If everything times out, the user gets the normal timeout error.

## 4. What is *not* decided here (scope)

| Not covered | Why | What happens now |
|---|---|---|
| **Tibetan** (all tasks) | Decided separately from the Tibetan benchmark (tib-2026-10-27). | Grammar, tone, humanize and translation of Tibetan text: the Tibetan chain (`TIBETAN-GRAMMAR-ENGINE.md`, section 9.1). |
| **Translation, content, general** (even in English) | The English benchmark measured only grammar, tone and humanize. | Gemini 2.5 Flash-Lite, as before. |
| **French, Spanish, Chinese, Hindi and other languages** | Not benchmarked. | Gemini 2.5 Flash-Lite, as before. |
| **Thinking mode** | Not measured. All 12,128 benchmark calls used 0 thinking tokens. | Always off. |

Routing lives in `backend/src/config/model-routing.ts`: only `language === 'en'` and a task in `ENGLISH_CHAIN_TASKS` get the chain. To extend it, benchmark first, then edit those two things.

## 5. How the prompt cache is used (cost)

Hosts cache the start of a prompt for a few minutes. When the next request starts with the **same** tokens, those tokens are billed at about **20%** of the normal input price (measured on the pinned hosts: Ling on Novita $0.0042 vs $0.021 per million, the same on Ant Digital; deepseek-v4-flash on DeepInfra $0.018 vs $0.09; deepseek-v4.1-flash $0.0042 vs $0.14).

What the app does to hit it as often as possible, and what must **stay true** for it to keep working:

| Rule | How it is done | Do not break it by |
|---|---|---|
| **Static prefix first** | The system prompt is the same text on every request; per-request data (text, tone, voice, language) is in the human message at the end. | Putting request-specific text (ids, dates, the user's name, the text) into a system prompt. |
| **One host per model** | `MODEL_REGISTRY[...].openrouter.providerOrder` pins the host (`antdigital/fp8` for Ling) and `allow_fallbacks` is `false`, so a request always reaches the host that holds the cache. | Adding more hosts to Ling's `providerOrder`, or load-balancing across hosts. |
| **Same model for everyone** | Free, premium and signed-out users use one chain, so they share one cache. | Giving premium users a different model or prompt. |
| **No hidden retries** | `maxRetries: 0` in the provider; only the chain retries, and only on failure. | Re-enabling the SDK's own retries. |
| **Cost is measured with the cache** | The usage tracker reads `cache_read` tokens and prices them with `cachedInputPerMillion` (`ai.pricing.ts`). The log line `AI usage recorded` shows `cached_input_tokens` and `cache_hit_ratio`. | Removing the cached price (cached tokens would be billed as full price in our own numbers). |

Measured results:

| Source | Result |
|---|---|
| Benchmark (12,128 calls) | 62% to 86% of input tokens were cached on the DeepSeek, Gemma, Ling and Llama hosts (38% to 51% on the Qwen hosts; 0% where the host does not cache). |
| Live test, ling-3.0-flash on Novita, app grammar prompt | **$0.0053 billed vs $0.0139 uncached per 1,000 requests: 62% cheaper** on cache hits (6 of 6 in the second run, 4 of 6 in the first). |
| Live test, ling-3.0-flash on Ant Digital, app grammar prompt (2026-11-25) | Cache works: the 6th of 6 back-to-back requests was billed 58% below uncached (6.18 vs 14.78 micro-dollars for that request); the first 5 were not cached. Watch the hit ratio in `GET /admin/ai-usage`. |

Caveats: the cache is per host and best-effort; the first request after a quiet period misses, so the saving is largest under steady traffic. Watch `cache_hit_ratio` in the logs. The app's own Redis result cache is separate and unchanged.

## 6. Operating it

| Need | How |
|---|---|
| Turn the chain on | Set `OPENROUTER_API_KEY` (the spelling `OpenRouter_API_KEY` also works) on the server. Without a key the chain is skipped and English uses Gemini. |
| **Roll back** | `AI_ENGLISH_CHAIN_ENABLED=false`. English is back on Gemini immediately after a restart. |
| Change order, attempts or models | `ENGLISH_MODEL_CHAIN` in `backend/src/config/models.ts`. Register any new model in `MODEL_REGISTRY` with its pinned host, and add its price in `backend/src/providers/ai/ai.pricing.ts`. |
| Change the host of a model | `providerOrder` in `MODEL_REGISTRY`. Measure the real price first: `node benchmark/scripts/price-probe.mjs <model-id>`. |
| Pause between attempts | `AI_CHAIN_RETRY_DELAY_MS` (default 200 ms). |
| See which model answered a request | The response `meta.model` and `meta.provider` on the signed-in endpoints (grammar check-v2, tone, humanize) name the model that really answered, even when it was a fallback. |
| See the detail while developing | Run with `NODE_ENV=development` (see "Logging and errors" below): the console shows `AI <service> chain answered` (model, `chain_step`, `chain_attempts`, `fallback_used`), `chain attempt failed` (model, error code), `chain exhausted`, and `AI usage recorded` with `cached_input_tokens` and `cache_hit_ratio`. |
| Watch cost in production | `GET /admin/ai-usage` (needs `ADMIN_SECRET`, sent as the `X-Admin-Key` header): requests, tokens and dollars per provider. `openrouter` and `gemini` are separate, so the cost split is visible. These records use the cached price. |

**Watch for:** cost per request on `openrouter` drifting up (more fallbacks, or the cache stopped hitting; compare the `GET /admin/ai-usage` totals over a day); users reporting `Error type: AI_...`; `AI_BUDGET_EXCEEDED` for `openrouter`. Production has no logs, so to investigate a problem reproduce it locally with `NODE_ENV=development`.

### Logging and errors (privacy)

| Environment | Logs | What a user sees when something fails |
|---|---|---|
| `NODE_ENV=development` (set it in `backend/.env` locally) | Full console logs: request details, model choices, costs, errors, previews. | The plain summary, the error type, and the real cause, to help the developer. |
| **production** (the default when `NODE_ENV` is not set) | **None.** Nothing about requests, users or text is written to the console, Heroku logs or New Relic Logs. The only output is a few fixed sentences (`Configuration ready`, `AI Provider ready`, `Cache ready`, `... initialization failed`, crash notices, and `AI provider <name> refused our account`); the deploy pipeline's boot test reads the startup ones. Which model answered or failed goes to New Relic as events without text ([AI-PROVIDER-MONITORING](../engineering/AI-PROVIDER-MONITORING.md)). | A plain summary plus the error type, for example *"That took too long. Please try again. (Error type: AI_TIMEOUT)"*. Never a provider, model, key, quota, stack trace or the reason. |

Error types users can see: `AI_QUOTA_EXCEEDED`, `AI_AUTH_ERROR`, `AI_UNAVAILABLE`, `AI_TIMEOUT`, `AI_PROVIDER_ERROR`, `AI_INVALID_RESPONSE`, `AI_BUDGET_EXCEEDED`, `INTERNAL_ERROR`. Wording lives in one place, `customerMessage()` in `backend/src/utils/ai.error.ts`. Tests (`customer-errors.test.ts`, `logger.policy.test.ts`) fail if a message ever names a provider or a model, or if production starts logging.

### Before go-live (checklist)

| # | Step | Why |
|---|---|---|
| 1 | Set `OPENROUTER_API_KEY` on the server (Heroku config var) and fund the OpenRouter account. | Without the key the chain stays off and English keeps using Gemini. |
| 2 | Check the budget for the new provider: `GET /admin/ai-usage`, then if needed `PATCH /admin/ai-usage/openrouter/budget` with `{ "budgetLimitUsd": <number> }`. | Every provider has a cumulative cap, **$10 by default**. At about $0.009 per 1,000 requests that is roughly a million requests, but when it is reached English requests fail with `AI_BUDGET_EXCEEDED` (429) instead of moving to Gemini, which has its own budget. |
| 3 | After deploying, call a signed-in `tone` request and check `meta.model` is `inclusionai/ling-3.0-flash`; a day later compare the `openrouter` cost in `GET /admin/ai-usage`. | Confirms the chain runs. (Production has no logs; see [AI-PROVIDER-MONITORING](../engineering/AI-PROVIDER-MONITORING.md).) |
| 4 | Keep `AI_ENGLISH_CHAIN_ENABLED=false` ready as the rollback. | One config change, no code deploy. |

**Data handling.** English text for grammar, tone and humanize is now sent to OpenRouter and to the hosts it is pinned to (Ant Digital for Ling since 2026-11-25, Novita before; DeepInfra, SiliconFlow and Novita for the DeepSeek fallbacks), not only to Google. Check this against the privacy policy before go-live. The OpenRouter account's privacy setting excludes hosts that train on data (this is why DeepSeek's own host is not used).

## 7. Revisit this decision when

| Trigger | Action |
|---|---|
| Native-speaker review of the Tibetan test cases is done | Run the Tibetan benchmark (same pipeline, `benchmark/FLOW.md`), then decide Tibetan routing. |
| Translation, content or general should move too | Benchmark those tasks first. |
| A model's price or host changes, or a better cheap model appears | Re-run `price-probe.mjs` and a benchmark slice; update the table in section 2. |
| Ant Digital stops serving Ling, ends its discount, or its cache hit ratio collapses | Check `/api/v1/models/inclusionai/ling-3.0-flash/endpoints`, re-test the other hosts (DeepInfra fp4 answered on 2026-11-25) or promote deepseek-v4-flash. Ant Digital's price on 2026-11-25 ($0.021 / $0.063 / $0.0042 cached per million) is after a 65% discount; the list price is $0.06 / $0.18 / $0.012, still below deepseek-v4-flash. |
| Humanize quality complaints | Ling is weakest at humanize (78.8 vs 85.3 for the best model); consider routing humanize to deepseek-v4.1-flash ($0.053 per 1,000 requests). |
| The Gemini 3.1 Flash-Lite price is confirmed | Update the starred prices in section 2. |

## 8. How it was tested

| Test | What it proves | Where | Result (2026-10-26) |
|---|---|---|---|
| Unit: registry and chain config | The chain is exactly ling ×1 → deepseek-v4-flash ×2 → deepseek-v4.1-flash ×1; all hosts pinned; defaults unchanged | `backend/tests/unit/models.test.ts` | pass |
| Unit: routing | English grammar/tone/humanize use the English chain; Tibetan uses its own; translation of English, content, other languages use neither; kill switch and missing key work | `backend/tests/unit/model-routing.test.ts` | pass |
| Unit: chain behaviour | Ling is called exactly once, deepseek-v4-flash exactly twice, then deepseek-v4.1-flash, then Gemini once as the last resort (skipped without a Gemini key); bad JSON and empty replies move on; budget error stops the chain; a hung model is cut off; free, premium and signed-out users get the same sequence | `backend/tests/unit/model-chain.test.ts` | pass |
| Unit: through the real services | Grammar, tone and humanize use the chain, reject broken JSON, report the model that answered; Tibetan never reaches the English chain | `backend/tests/unit/english-chain.services.test.ts` | pass |
| Unit: provider and pricing | Pinned host, thinking off, no hidden retries; cached tokens priced at the cached rate | `openrouter.provider.test.ts`, `ai.pricing.test.ts` | pass |
| Full suite | Nothing else broke | `npm test` | **33 suites, 381 tests pass**, 7 live tests skipped by default (the unit tests were 256 before the English chain, now 370) |
| Mutation check | The tests catch mistakes: giving Ling 2 attempts, giving deepseek-v4-flash 1 attempt, or pinning Ling to DeepInfra each made tests fail | manual | caught |
| **Live, real servers** | Ling answers grammar, tone and humanize; the cache cuts the bill by 62%; with Ling's host broken, deepseek-v4-flash answers (2 calls); with both broken, deepseek-v4.1-flash answers (exactly 4 calls); Tibetan goes to the Tibetan chain (DeepSeek 1017) | `backend/tests/eval/english-chain.live.test.ts` | **7 of 7 pass** (test 7 re-run 2026-10-27) |

Run the live test (costs a fraction of a cent; needs `backend/.env` with the keys; `npm run eval:chain` is the same command, with `RUN_LIVE_AI=1` set first):

```bash
# macOS / Linux / Git Bash
RUN_LIVE_AI=1 npx jest tests/eval/english-chain.live.test.ts --runInBand
```

```powershell
# Windows PowerShell
$env:RUN_LIVE_AI = "1"; npx jest tests/eval/english-chain.live.test.ts --runInBand
```

## 9. Where the code is

| File | Role |
|---|---|
| `backend/src/config/models.ts` | Model registry (with pinned hosts) and `ENGLISH_MODEL_CHAIN` |
| `backend/src/config/model-routing.ts` | The routing rule: which requests get the chain, and the on/off switches |
| `backend/src/providers/ai/openrouter.provider.ts` | The OpenRouter client: pinned host, thinking off, no hidden retries |
| `backend/src/utils/ai-executor.ts` | `executeAiChain`: attempts, fallbacks, deadline, validation |
| `backend/src/modules/{grammar,tone,humanize}/*.service.ts` | Pass the language, validate the reply, report the model that answered |
| `backend/src/providers/ai/ai.pricing.ts`, `usage-tracking.provider.ts` | Prices (including cached input) and cost tracking |
| `benchmark/` | The evidence: cases, scores, charts, `costs.md`, `JUDGE_GUIDE.md` |
