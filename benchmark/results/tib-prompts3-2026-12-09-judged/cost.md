# Cost of each Tibetan pipeline (tib-prompts3-2026-12-09-judged)

734 reviewed cases, 185,958 counted words (one syllable = 3 words; 84.4 syllables per case on average).
Billed = what OpenRouter charged in this run. "No cache" and "prompt cached" recompute every call from its tokens at the prices measured on 2026-12-09.

| Pipeline | AI calls | Skipped AI | Failed | Cache share of input | $ per 1,000 checks (billed) | $ per 1M words billed | no cache | prompt cached |
|---|---|---|---|---|---|---|---|---|
| deepseek-v4.1-flash-1017/app | 814 | 0 | 2 | 76% | 0.1608 | 0.635 | 1.173 | 0.59 |
| deepseek-v4.1-flash-1017@v0/app | 817 | 0 | 0 | 96% | 0.1262 | 0.498 | 1.18 | 0.594 |
| deepseek-v4.1-flash-1017@v10/app | 794 | 0 | 0 | 74% | 0.1629 | 0.643 | 1.145 | 0.593 |
| deepseek-v4.1-flash-1017@v9/app | 809 | 0 | 0 | 76% | 0.1643 | 0.649 | 1.206 | 0.595 |

## Tokens per call (from the "ai" stage)

| Model | Fixed prompt tokens | Input tokens per syllable | Output tokens per syllable | Fixed output tokens |
|---|---|---|---|---|
| deepseek/deepseek-v4-flash | 1437 | 4.30 | 4.31 | 21 |
| deepseek/deepseek-v4.1-flash-1017 | 1438 | 4.30 | 4.31 | 20 |
| deepseek/deepseek-v4.1-flash-1017.cohere | 1438 | 4.30 | 4.31 | 21 |
| deepseek/deepseek-v4.1-flash-1017.sail | 1438 | 4.30 | 4.31 | 21 |
| deepseek/deepseek-v4.1-flash-1017.v0 | 1438 | 4.30 | 4.31 | 21 |
| deepseek/deepseek-v4.1-flash-1017.v1 | 1240 | 4.30 | 4.31 | 17 |
| deepseek/deepseek-v4.1-flash-1017.v10 | 1387 | 4.30 | 4.31 | 16 |
| deepseek/deepseek-v4.1-flash-1017.v2 | 939 | 4.30 | 4.31 | 16 |
| deepseek/deepseek-v4.1-flash-1017.v3 | 353 | 4.30 | 4.31 | 17 |
| deepseek/deepseek-v4.1-flash-1017.v4 | 1670 | 4.29 | 4.31 | 17 |
| deepseek/deepseek-v4.1-flash-1017.v4b | 1692 | 4.30 | 4.31 | 17 |
| deepseek/deepseek-v4.1-flash-1017.v4r | 1692 | 4.30 | 4.31 | 16 |
| deepseek/deepseek-v4.1-flash-1017.v5 | 2152 | 4.29 | 4.31 | 17 |
| deepseek/deepseek-v4.1-flash-1017.v5b | 2174 | 4.30 | 4.31 | 17 |
| deepseek/deepseek-v4.1-flash-1017.v6 | 1706 | 4.30 | 5.70 | 21 |
| deepseek/deepseek-v4.1-flash-1017.v7 | 1243 | 4.30 | 4.31 | 17 |
| deepseek/deepseek-v4.1-flash-1017.v8 | 1921 | 4.30 | 4.31 | 21 |
| deepseek/deepseek-v4.1-flash-1017.v9 | 1515 | 4.30 | 4.31 | 20 |
| deepseek/deepseek-v4.1-flash | 1438 | 4.30 | 4.31 | 20 |
| inclusionai/ling-3.0-flash.ant | 2022 | 8.82 | 8.38 | 48 |
| qwen/qwen3.7-flash | 1697 | 5.32 | 5.33 | 21 |
| tencent/hy3 | 1412 | 4.08 | 4.08 | 21 |
| tencent/hy4-flash | 1768 | 6.17 | 6.22 | 15 |
