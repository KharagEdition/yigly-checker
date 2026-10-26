# Real cost and thinking: en-fast-2026-10-23

Overall score and what the 16 models really cost. Prices are USD per million tokens, **measured** with `scripts/price-probe.mjs` (about 550 tokens in, 600 out, no prompt caching) on each model's pinned host, not read from a price list. An asterisk marks a list price that could not be measured.

| # | Model | Combined (Judge / Auto) | Median s | Fastest s | Slowest 10% s | Total time for 758 requests | Real $/1M input | Real $/1M output | Input cached in this run | Real $ per 1,000 requests | Thinking |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | deepseek/deepseek-v4.1-flash | 89.9 (88.7 / 92.8) | 0.68 | 0.62 | 1.20 | 10.1 min | 0.14 | 0.42 | 82% | 0.053 | No |
| 2 | deepseek/deepseek-v4.1-flash-1017 | 89.2 (87.7 / 92.8) | 1.33 | 0.64 | 1.89 | 18.0 min | 0.147 | 0.441 | 81% | 0.056 | No |
| 3 | google/gemma-4-31b-it | 88.4 (88.0 / 89.3) | 0.96 | 0.75 | 1.84 | 15.4 min | 0.149 | 0.399 | 80% | 0.085 | No |
| 4 | inclusionai/ling-3.1-flash | 88.0 (86.9 / 90.5) | 1.25 | 0.93 | 1.58 | 16.3 min | 0.075 | 0.225 | 80% | 0.044 | No |
| 5 | google/gemma-4-26b-a4b-it | 87.4 (86.9 / 88.7) | 0.98 | 0.73 | 2.73 | 21.2 min | 0.150 | 0.600 | 67% | 0.128 | No |
| 6 | deepseek/deepseek-v4-flash | 87.1 (86.4 / 88.8) | 0.38 | 0.34 | 0.69 | 5.8 min | 0.090 | 0.180 | 62% | 0.045 | No |
| 7 | inclusionai/ling-3.0-flash | 85.5 (84.1 / 88.7) | 1.13 | 0.33 | 1.69 | 13.9 min | 0.060 | 0.180 | 80% | 0.012 | No |
| 8 | gemini-3.1-flash-lite | 85.5 (84.8 / 87.2) | 0.95 | 0.68 | 1.33 | 12.9 min | 0.25* | 1.50* | not measured | 0.281* | No |
| 9 | qwen/qwen3.7-flash | 85.3 (84.1 / 87.9) | 0.52 | 0.39 | 0.71 | 7.3 min | 0.030 | 0.130 | 51% | 0.023 | No |
| 10 | gemini-2.5-flash-lite (production) | 85.0 (84.0 / 87.1) | 1.10 | 0.78 | 1.54 | 14.9 min | 0.10* | 0.40* | not measured | 0.099* | No |
| 11 | qwen/qwen3.6-35b-a3b | 84.6 (83.4 / 87.4) | 0.88 | 0.69 | 1.29 | 12.0 min | 0.100 | 0.950 | 0% | 0.150 | No |
| 12 | bytedance-seed/seed-2.0-mini | 84.4 (82.5 / 88.8) | 0.68 | 0.57 | 0.96 | 9.4 min | 0.100 | 0.400 | 0% | 0.108 | No |
| 13 | meta-llama/llama-4-maverick | 82.1 (80.7 / 85.3) | 0.82 | 0.76 | 1.02 | 11.5 min | 0.350 | 1.000 | 86% | 0.207 | No |
| 14 | nvidia/nemotron-3.5-lightning | 79.0 (76.4 / 85.2) | 0.37 | 0.33 | 0.82 | 5.6 min | 0.060 | 0.160 | 0% | 0.056 | No |
| 15 | bytedance-seed/seed-1.6-flash | 76.9 (75.0 / 81.4) | 0.59 | 0.52 | 0.74 | 8.0 min | 0.075 | 0.300 | 0% | 0.093 | No |
| 16 | qwen/qwen3-235b-a22b-2507 | 57.5 (54.6 / 64.2) | 0.93 | 0.61 | 1.60 | 13.4 min | 0.114 | 0.800 | 38% | 0.114 | No |

## Reading the speed columns

- **Median s** is the typical answer time: half of the requests were faster. **Fastest s** is the single quickest request. **Slowest 10% s** is the time that 9 in 10 requests beat (p90).
- **Total time** is all 758 answer times added together (not wall-clock time: requests ran in parallel, up to 8 at once per model, so the whole run took far less).
- The speeds are for the full answer (the app does not stream), under that parallel load, on each model's pinned host. Failed calls are not counted.

## Reading the cost columns

- **Real input and output prices** are close to the list prices for most models. Four prices in `models.json` were wrong and are corrected with this change: deepseek-v4.1-flash-1017 (0.147 / 0.441, was 0.098 / 0.294), llama-4-maverick (0.35 / 1.00, was 0.27 / 0.85), qwen3.6-35b-a3b (0.10 / 0.95, was 0.15 / 1.00) and qwen3-235b (0.114 / 0.80, was 0.14 / 0.80).
- **Caching lowers the real bill.** Most OpenRouter hosts cache the repeated system prompt automatically, so 50 to 86% of input tokens were billed at a discount. Real cost per 1,000 requests is therefore often below what the price list predicts (DeepSeek V4.1 Flash: $0.053 against $0.126 uncached). The app sends the same system prompt on every request, so production should see the same discount.
- **Gemini costs are not verified.** Google does not report a bill per call, so cost is computed from the prices in `models.json`. Gemini 2.5 Flash-Lite (0.10 / 0.40) matches Google's list. Gemini 3.1 Flash-Lite (0.25 / 1.50) is an estimate that must be checked on Google's pricing page. If Gemini caches, its real cost is lower than shown.

## Thinking

No model used thinking. All 12,128 calls recorded 0 thinking tokens, as did the 56 price-probe calls, and answers averaged only about 80 output tokens, which fits plain answers with no hidden reasoning.

That is by design: thinking is switched off in every request, as the app does (DeepSeek V4, Qwen 3.x, Seed and Gemini 3.1 can all think). The scores are for no-thinking mode; with thinking on, cost and answer time would be higher, which has not been measured. Step 3.7 Flash and GLM-5.3 FlashX cannot turn thinking off (they run at the lowest effort); neither is in this run.
