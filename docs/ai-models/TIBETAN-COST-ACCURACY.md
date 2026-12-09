# Tibetan AI grammar check: cost and accuracy (2026-12-09)

What a Tibetan grammar check really costs, and how to make it cheaper without losing accuracy. Five questions:
why DeepSeek 1017 leads the Tibetan chain, what OpenRouter charges today, what the prompt cache saves, whether
the rules should run first, and whether a shorter Tibetan prompt works as well.

All accuracy numbers are on the **734 reviewed Tibetan grammar cases** (`benchmark/data/grammar/bo.jsonl`),
three-score judged (Auto, Judge, Combined = 70% Judge + 30% Auto, `benchmark/JUDGE_GUIDE.md`). **These Tibetan
results wait for native review before any change ships.** A Tibetan word count here is the app's: one syllable
counts as 3 words.

## Summary

- **A Tibetan check costs about $0.60 per 1M counted words today**, not $3.20 (uncached at the old price) or
  $1.50. DeepInfra now gives a 51% discount on DeepSeek 1017, and the prompt cache works: 7 of 8 calls hit it,
  at 97% off. Once the prompt is cached, two thirds of the cost is the model writing the text back.
- **The same model on another host is cheaper at equal accuracy:** Cohere fp8 about $0.50, Sail Research fp4
  about $0.35, both scoring the same as today (94.3 and 94.4 vs 94.1 Combined).
- **Rules first** is 0.6 points worse and saves 8%. **Cheaper models** (Ling, Qwen, v4 flash, hy4-flash) lose
  2–6 points. **A shorter Tibetan prompt** saves almost nothing, because the prompt is cached.
- **Skipping the AI when the rules find nothing** is safe on this benchmark but untested on real text, where it
  could skip most checks and would miss real-word typos. Measure it on real traffic first.
- DeepSeek 1017 leads the chain because in October it was 4th of 44 at about 1/20 of the top model's price,
  with the best exact-fix rate and the fewest changes to correct text.

## 1. Why DeepSeek 1017 is first in the Tibetan chain

Chosen on 2026-10-27 in PR #76 from the full Tibetan benchmark `benchmark/results/tib-2026-10-27/` (44 models,
734 reviewed grammar cases, judged), the model alone with the app's prompt and no rules:

| Rank | Model | Combined | Judge | Auto | Exact fix (G1) | Errors found (G2) | Clean texts changed | $ per 1,000 checks | Median s |
|---|---|---|---|---|---|---|---|---|---|
| 1 | glm-5.2 | 83.2 | 88.1 | 71.9 | 40.1 | 79.5 | 42% | 3.05 | 2.16 |
| 2 | gemini-3.8-flash | 83.1 | 88.2 | 71.3 | 39.0 | 87.2 | 61% | 3.09 | 4.19 |
| 3 | gemini-3.5-flash-lite | 82.6 | 86.7 | 73.0 | 38.5 | 75.2 | 16% | 1.00 | 1.18 |
| **4** | **deepseek-v4.1-flash-1017** | **82.6** | 86.3 | **74.0** | **40.3** | 72.4 | **6%** | **0.16** | **0.73** |
| 5 | deepseek-v4.1-flash | 80.1 | 84.0 | 70.9 | 33.8 | 65.9 | 1% | 0.23 | 0.71 |
| 14 | hy3 | 76.4 | 80.9 | 65.9 | 27.6 | 65.4 | 31% | 0.24 | 1.50 |
| 18 | gemini-2.5-flash-lite (then production) | 74.5 | 79.5 | 62.9 | 24.4 | 58.5 | 22% | 0.23 | 1.81 |

The reason, as PR #76 and `TIBETAN-GRAMMAR-ENGINE.md` §9.1 give it: **best value**. It sits 0.6 points below
the top model at about one twentieth of its price, has the highest automatic score and exact-fix rate of all
44 models, changes the fewest correct texts among the top five (6%), and is the fastest of them. With the rules
it fixed 61.7% of texts completely, the highest share of all models. The next two steps were picked for
resilience, not quality: DeepSeek v4.1 flash covers an outage of the 1017 host, and hy3 is another maker on
another host. Gemini 2.5 Flash-Lite is the last resort when OpenRouter itself is down.

## 2. OpenRouter prices today

Read from the public OpenRouter API (`/api/v1/models/<id>/endpoints`, no key) on 2026-12-09 and checked with
billed calls (section 3). Prices per 1M tokens: input / output / cached input.

**DeepSeek 1017 is served by 57 hosts.** The ones worth knowing:

| Host (quantization) | In | Out | Cached | Note |
|---|---|---|---|---|
| Sail Research (fp4) | 0.020 | 0.200 | 0.0010 | cheapest; fp4 |
| Ambient (fp4) | 0.045 | 0.250 | 0.0025 | |
| Cohere (fp8) | 0.045 | 0.270 | 0.0025 | cheapest fp8 |
| DeepInfra (fp8, flex tier) | 0.078 | 0.235 | 0.0024 | 51% discount; "flex" may queue under load |
| **DeepInfra (fp8), pinned today** | **0.098** | **0.294** | **0.0029** | **51% discount; list 0.20 / 0.60** |
| Novita | – | – | – | **no longer listed**, though `models.ts` still names it as the second host |
| DeepSeek (own host) | 0.300 | 1.200 | 0.0060 | blocked by the account's no-training setting |

Other models we benchmarked:

| Model | Host used | In | Out | Cached (listed) | Change since October |
|---|---|---|---|---|---|
| deepseek-v4.1-flash | DeepInfra fp8 | 0.140 | 0.420 | 0.0042 | none; Novita also gone |
| hy3 | Tencent fp8 (only host) | 0.132 | 0.528 | 0.033 | **up** from 0.083 / 0.33 |
| hy4-flash (new, not in October's run) | Tencent fp8 | 0.070 | 0.281 | 0.003 | new 2026-11-16 |
| qwen3.7-flash | Alibaba | 0.030 | 0.130 | 0.006 | |
| deepseek-v4-flash | DeepInfra fp8 / Cohere fp8 | 0.090 / 0.070 | 0.180 / 0.140 | 0.018 / 0.014 | |
| ling-3.0-flash | Ant Digital fp8 | 0.021 | 0.063 | 0.0042 | 65% discount (list 0.06 / 0.18) |

**Offers and discounts:** the only ones visible are per-host discounts shown on the endpoint list: DeepInfra
51% on 1017 (30% on v4.1-flash), StepFun and StreamLake 65% on 1017, Ant Digital 65% on Ling. OpenRouter's
`:batch` variants (1017 at 0.035 / 0.149) are for offline batches, not for a user waiting on a check. No free
or credit offers apply to these models. Discounts can end without notice, so the doc gives the list price too.

**Cheaper at equal quality:** the same model on a cheaper host. Cohere fp8 and Sail Research fp4 scored the
same as DeepInfra on the 734 cases (section 4). See section 6 for the recommendation.

## 3. Prompt cache: measured

`benchmark/scripts/price-probe.mjs --cache` sends the app's real Tibetan grammar prompt (system prompt + Tibetan
checklist, 1,438 tokens) 8 times in a row, each time with a different Tibetan text, as a stream of user checks
does. It first measures the uncached prices on that host, then solves the cached price from the billed cost.

| Model @ host | Calls with a cache hit | Tokens cached per hit | Cached price per 1M | Off the input price |
|---|---|---|---|---|
| **DeepSeek 1017 @ DeepInfra fp8 (pinned)** | **7 of 8** | 1,408 | **0.0029** | **97%** |
| DeepSeek 1017 @ DeepInfra fp8 flex | 7 of 8 | 1,408 | 0.0024 | 97% |
| DeepSeek 1017 @ Cohere fp8 | 7 of 8 | 1,408 | 0.0025 | 94% |
| DeepSeek 1017 @ Ambient fp4 | 6 of 8 | 1,408 | 0.0025 | 94% |
| DeepSeek 1017 @ Sail Research fp4 | 7 of 8 | 1,280 | 0.0010 | 95% |
| DeepSeek v4.1 flash @ DeepInfra fp8 | 7 of 8 | 1,408 | 0.0042 | 97% |
| Ling 3.0 flash @ Ant Digital fp8 | 1 of 8 | 1,984 | 0.0042 | 80% |
| hy3 @ Tencent | **0 of 8** | – | – | – |
| hy4-flash @ Tencent | 0 of 8 | – | – | – |
| qwen3.7-flash @ Alibaba | 0 of 8 | – | – | – |
| DeepSeek v4-flash @ DeepInfra fp8 | 0 of 8 | – | – | – |

In the full benchmark run (734 checks per model, 8 in parallel) **76–82% of all DeepSeek 1017 input tokens were
cached**: every call after the first hit the cache.

The four models with 0 hits in the probe do cache under steady traffic. In the benchmark run's bills, 60–72% of
their input was cached for hy3, qwen3.7-flash and DeepSeek v4-flash (solved cached prices: hy3 0.033, qwen
0.006, v4-flash 0.018), while hy4-flash hit on only 14% of calls. Their caches seem to need several requests
before they warm up, so 8 calls were too few. Cost figures below use what was billed.

`ai.pricing.ts` now has the measured 1017 prices with `cachedInputPerMillion: 0.0029`, and hy3's new price
(PR #470).

### Tokens per Tibetan syllable

From 734 calls per model (least squares of tokens against syllables): DeepSeek models read **4.3 tokens per
syllable** and write the same again, because the answer repeats the whole text. Qwen needs 5.3, Ling 8.8, hy3
4.1. The fixed part of a call is the prompt (1,438 tokens) and about 20 output tokens of JSON.

### Cost per 1M counted words (one syllable = 3 words)

The app's check today (DeepSeek 1017, one call; the second call that picks between rule options adds about $0.01 per 1M words). It depends on how
long a check is, because the prompt is paid once per check:

| Price | 30 syllables | 84 syllables (benchmark average) | 300 syllables |
|---|---|---|---|
| Old recorded price (0.147 / 0.441, no cache) | $3.29 | $1.72 | $1.09 |
| List price without the DeepInfra discount, uncached | $4.48 | $2.34 | $1.48 |
| List price without the discount, prompt cached | $1.44 | $1.25 | $1.18 |
| **Today, DeepInfra fp8, uncached** | **$2.19** | **$1.15** | **$0.73** |
| **Today, DeepInfra fp8, prompt cached** | **$0.71** | **$0.61** | **$0.58** |
| Cohere fp8, prompt cached | $0.57 | $0.49 | $0.46 |
| Sail Research fp4, prompt cached | $0.41 | $0.35 | $0.33 |

The control chat's estimates ($3.20 uncached, $1.50 cached) match the old recorded price on short texts and
the undiscounted list price with the cache. With today's discount and the measured cache, the real figure is
about **$0.60 per 1M counted words**, and the cache is warm in practice. Once the prompt is cached, **the
answer is two thirds of the cost**: the model writes the whole text back at the output price.

Billed in the benchmark run (734 checks, cache warm): $0.64 per 1M words for the app path on DeepInfra, $0.50
on Cohere, $0.35 on Sail Research.

## 4. Rules first, a rules-only gate, and cheaper models

`benchmark/scripts/tibetan-four-way.mjs` ran every model on the 734 cases and saved each stage, then
`tibetan-cost-export.mjs` turned each way of combining rules and AI into its own "model" for judging. Five ways
of running a check:

- **app (today):** the AI checks the text, the veto drops AI edits the rules know are wrong, then the rules run,
  and a second small AI call picks between rule options when there are any.
- **rules-first:** the rules fix the text, the AI checks the rules' output, then veto and rules again.
- **gate-app / gate-rules-first:** run the rules alone first; if they change nothing and flag nothing, stop
  there and skip the AI; otherwise run the app path (or rules-first).
- **rules-only:** no AI at all.

All 49 combinations (12 model, host and prompt set-ups × 4 ways, plus rules-only) were judged blind by Claude in 37
batches (35,904 answers, 0 missing). Cost is what OpenRouter billed for each set-up, turned into dollars per
1M counted words (one syllable = 3 words), with the prompt cache warm as it would be in production.

| Set-up | Combined | Judge | Auto | vs today (95% range) | Errors found | Clean texts changed | $ per 1M words (billed) |
|---|---|---|---|---|---|---|---|
| **1017 @ DeepInfra, app (today)** | **94.1** | 96.2 | 89.2 | – | 91.0% | 3% | **0.635** |
| 1017 @ DeepInfra, gate-app | 94.2 | 96.2 | 89.4 | +0.09 (0.00 to +0.17) | 91.0% | 0% | 0.582 |
| 1017 @ Cohere fp8, app | 94.3 | 96.4 | 89.4 | +0.27 (−0.15 to +0.83) | 91.5% | 4% | 0.497 |
| 1017 @ Cohere fp8, gate-app | 94.5 | 96.5 | 89.8 | | 91.5% | 0% | 0.459 |
| 1017 @ Sail fp4, app | 94.4 | 96.4 | 89.6 | +0.33 (−0.09 to +0.84) | 91.7% | 1% | 0.354 |
| 1017 @ Sail fp4, gate-app | 94.4 | 96.4 | 89.7 | | 91.7% | 0% | **0.325** |
| 1017 @ DeepInfra, rules-first | 93.5 | 95.6 | 88.4 | −0.61 (−1.07 to +0.25) | 89.8% | 4% | 0.585 |
| 1017 @ DeepInfra, gate-rules-first | 93.6 | 95.7 | 88.8 | | 89.8% | 0% | 0.542 |
| DeepSeek v4.1 flash, app (chain step 2) | 93.9 | 96.0 | 89.0 | −0.15 (−0.99 to +0.83) | 90.1% | 0% | 0.897 |
| DeepSeek v4 flash, app | 91.9 | 94.7 | 85.6 | −2.13 (−2.86 to −1.00) | 88.2% | 7% | 0.596 |
| hy4-flash, app | 91.7 | 94.3 | 85.7 | −2.33 (−3.25 to −1.23) | 89.4% | 10% | 1.177 |
| Ling 3.0 flash @ Ant, app | 90.2 | 92.4 | 85.0 | −3.90 (−5.13 to −2.03) | 88.4% | 10% | 0.309 |
| hy3, app (chain step 3) | 89.8 | 92.6 | 83.1 | | 89.1% | 22% | 1.235 |
| **rules-only (no AI)** | **89.5** | 92.4 | 82.8 | −4.58 (−5.30 to −3.38) | 81.5% | 0% | **0** |
| qwen3.7-flash, app | 88.2 | 91.5 | 80.7 | −5.84 (−6.92 to −4.28) | 86.8% | 21% | 0.386 |

"vs today" is the paired difference in Combined against today's set-up on the same 734 cases, with a 95% range
from 2,000 bootstrap resamples. A range that crosses 0 means no real difference was measured.

**What this says:**

- **Rules first is not better.** It scores 0.6 lower (the range just crosses 0) and saves only 8%. Giving the AI
  text the rules already changed makes it find fewer of the remaining errors (89.8% vs 91.0%).
- **The gate is safe on this benchmark, but the benchmark cannot test its risk.** The rules found nothing on 66
  of 734 cases, and every one of those was a clean control (there are 67 clean controls). It never skipped a
  text that had a planted error, so it scores the same or slightly higher (it stops the AI changing correct
  text). Real text is different: the spelling study of 4 December (`tibetan-spelling-ai-2026-12-04`) found the AI
  fixes 40% of typos that make another real word, which the rules catch only 5% of the time; the gate would let
  those through. On 3,000 held-out pieces of real Tibetan text (the Nanhai sweep in
  `TIBETAN-RULE-BASE-REPORT.md`) the rules changed 6.3% and showed a card on 10.5%, so **about 83–89% of real
  checks would skip the AI**. That is where the gate's saving would be, much larger than the 8% seen here,
  and also where its risk is. It needs a measurement on real traffic before it can be judged.
- **Cheaper models lose real accuracy.** Ling is the only one cheaper than 1017 on a cheaper host, and it is
  3.9 points lower and changes 10% of correct texts. Qwen 3.7 flash is below the rules alone. hy3 (the chain's
  third step) is close to rules-only and changes 22% of correct texts, so it adds little as a fallback; hy4-flash
  is better and cheaper per token but writes more tokens, so it costs more per word.
- **The same model on a cheaper host is the clear win.** Cohere fp8 (22% cheaper) and Sail Research fp4 (44%
  cheaper) score the same as DeepInfra, within noise.

## 5. A shorter Tibetan prompt

PR #276 cut the English prompt. The same was tried for Tibetan with three Tibetan-only prompts in
`benchmark/research/tibetan-prompt/`, all on DeepSeek 1017 @ DeepInfra, app path:

| Prompt | Size | Combined | vs today (95% range) | Errors found | Clean texts changed | Failed answers | $ per 1M words |
|---|---|---|---|---|---|---|---|
| Today's (English system prompt + Tibetan checklist) | 1,438 tokens | 94.1 | – | 91.0% | 3% | 2 | 0.635 |
| v1: Tibetan only, full honorific lists | ~1,240 tokens | 94.1 | +0.04 (−0.42 to +0.68) | 91.6% | 7% | 0 | 0.613 |
| v2: short checklist + lists | ~940 tokens | 93.7 | −0.39 (−1.17 to +0.44) | 90.4% | 2% | 4 | 0.585 |
| v3: short, no lists | ~350 tokens | 93.7 | −0.40 (−1.00 to +0.55) | 90.3% | 3% | 2 | 0.624 |

None is clearly better. v1 ties today's prompt but changes more correct texts (7% vs 3%). v2 and v3 are slightly
worse and v2 failed 4 answers. **The saving is small because the prompt is cached**: with a 97% cache discount
the prompt costs almost nothing; the answer (the text written back) is two thirds of the bill. v3 cost more than
v2 despite a shorter prompt, because it wrote longer answers. No prompt change is recommended.

## 6. Recommendation

1. **Move DeepSeek 1017 to a cheaper host; keep the model and the app path.** PR "feat(ai): pick the Tibetan
   model's host by config, off by default" adds `AI_TIBETAN_PRIMARY_HOSTS`. Empty keeps today's host. Suggested
   value after native review: `cohere/fp8,deepinfra/fp8` (fp8 like today, 22% cheaper, about $0.50 per 1M words),
   or `sail-research/fp4,deepinfra/fp8` (44% cheaper, about $0.35, but fp4 and a smaller company). The second host
   is a fallback for the same model before the chain moves on to v4.1 flash.
2. **Use about $0.60 per 1M counted Tibetan words for pricing today** ($0.50 on Cohere, $0.35 on Sail), not $3.20
   or $1.50. Allow for the DeepInfra discount ending: the undiscounted list price with the cache is about $1.25.
   Short checks cost more per word, because the prompt is paid per check ($0.71 at 30 syllables).
3. **Do not switch to rules-first, a cheaper model or a shorter prompt.** None wins at equal accuracy.
4. **Measure the rules-only gate on real traffic before deciding.** It could skip the AI on most real checks, but
   it misses real-word typos. A safe first step is to log, without any text, whether the rules found nothing on
   each Tibetan check, and later A/B test the gate on a small share of users.
5. **Follow-ups:** `models.ts` still lists Novita as 1017's second host, but Novita no longer serves 1017 or
   v4.1 flash; hy3 as chain step 3 changes 22% of correct texts (hy4-flash or Gemini may be a better third step).

These Tibetan results were judged by Claude, not a native reader. **They wait for native review before any change
ships.**

### Questions for the native reviewer

The judges flagged these as uncertain:

- bo-657 and bo-440 (clean controls) write ཡམ་འབྲོག; is ཡར་འབྲོག the standard spelling?
- bo-225: is གདན་འདྲེན་ཞུ valid?
- bo-425: དྲང་བོ or དྲང་པོ?
- bo-652: is སྐུ་ལུས acceptable?
- bo-443: is འཁྲུད་སྟངས acceptable?

## 7. Method and how to reproduce

- Prices: `node benchmark/scripts/price-probe.mjs --model <id> --host <tag> --cache --calls 8` (needs
  `OPENROUTER_API_KEY`; about $0.01 per model).
- Answers: `node benchmark/scripts/tibetan-four-way.mjs --model <id> [--host <tag>] [--prompt <file> --tag <name>]
  --reviewed-only --out benchmark/results/tib-cost-2026-12-09/four-way`.
- Pipelines and cost: `node benchmark/scripts/tibetan-cost-export.mjs --from benchmark/results/tib-cost-2026-12-09/four-way
  --out benchmark/results/tib-cost-2026-12-09-judged`, then the usual `score.mjs`, `judge-prep.mjs`,
  `judge-ingest.mjs`, `report.mjs`.
- Judging: blind Claude judges, each answer under a random letter, `benchmark/JUDGE_GUIDE.md`. Some judges used
  small text-diff helpers to spot what an answer changed; scores were still set by reading.
- Spend: about $3.60 for all runs and $0.05 for the price probes.
