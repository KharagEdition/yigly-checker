# Benchmark report — tib-2026-10-27

Generated 2026-10-27 05:42 · judge: claude-session · prompts: grammar@a4a0adf2a1ef, translation@8755509b8984, tone@2fe1f73a6ef6, humanize@a51b0964dcf9 · git 6bb6ddd

Three scores per answer, all 0–100: **Auto** (the computer's checks), **Judge** (Claude reading the answer against JUDGE_GUIDE.md) and **Combined** = 70% Judge + 30% Auto. Failed or unparsable answers score 0 on all three; a wrong-language answer is capped at 20. Rankings use Combined. Overall = the three tasks averaged equally. Scores on unreviewed Tibetan cases are provisional until native review.

> **Judging incomplete:** 48 answers are not judged yet. Judge and Combined average only the judged answers; Auto covers all.

## Overall (all tasks)

| # | Model | Combined | Judge | Auto | Grammar | Translation | Short | Medium | Long | Failed | Median s | p90 s | $ / 1k req |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | gemini-3.8-flash | **88.5** | 92.9 | 78.4 | 83.1 | 94.0 | 94.7 | 87.7 | 83.5 | 0 | 3.7 | 8.4 | 2.62 |
| 2 | z-ai/glm-5.2 | **88.1** | 92.0 | 78.8 | 83.2 | 92.9 | 91.4 | 88.2 | 84.6 | 2 | 2.2 | 3.0 | 2.67 |
| 3 | gemini-3.5-flash-lite | **87.9** | 91.7 | 79.1 | 82.6 | 93.2 | 92.6 | 87.3 | 84.0 | 0 | 1.2 | 2.0 | 0.86 |
| 4 | deepseek/deepseek-v4.1-flash-1017 | **87.0** | 90.1 | 79.6 | 82.6 | 91.3 | 90.3 | 87.4 | 83.1 | 4 | 0.8 | 1.3 | 0.13 |
| 5 | z-ai/glm-5.3 | **86.5** | 90.8 | 76.6 | 79.8 | 93.3 | 90.3 | 86.5 | 82.8 | 9 | 1.7 | 3.2 | 1.35 |
| 6 | gemini-3.1-flash-lite | **86.1** | 90.7 | 75.4 | 78.4 | 93.8 | 90.4 | 86.4 | 81.6 | 0 | 1.4 | 2.6 | 0.60 |
| 7 | z-ai/glm-5.3-flashx | **85.8** | 90.1 | 75.9 | 79.3 | 92.3 | 90.3 | 86.0 | 81.2 | 11 | 2.0 | 2.6 | 0.67 |
| 8 | deepseek/deepseek-v4.1-flash | **85.6** | 88.9 | 78.0 | 80.1 | 91.1 | 89.3 | 85.8 | 81.6 | 2 | 0.8 | 1.3 | 0.19 |
| 9 | xiaomi/mimo-v2.6-pro | **85.5** | 89.4 | 76.3 | 78.5 | 92.4 | 88.3 | 84.8 | 83.5 | 0 | 2.1 | 5.5 | 0.55 |
| 10 | moonshotai/kimi-k2.6 | **84.3** | 88.3 | 75.1 | 77.8 | 90.9 | 87.6 | 84.4 | 80.9 | 0 | 1.5 | 2.0 | 1.87 |
| 11 | gpt-5.4-mini | **84.3** | 87.9 | 76.0 | 76.4 | 92.2 | 92.4 | 86.4 | 73.5 | 58 | 2.2 | 5.2 | 2.97 |
| 12 | tencent/hy4-preview | **84.2** | 87.9 | 75.5 | 77.2 | 91.2 | 86.8 | 84.1 | 81.7 | 2 | 2.3 | 3.6 | 1.61 |
| 13 | qwen/qwen3.7-plus | **84.1** | 88.5 | 73.8 | 77.6 | 90.7 | 89.5 | 84.0 | 79.0 | 3 | 1.9 | 2.5 | 0.76 |
| 14 | deepseek/deepseek-v4-pro | **83.8** | 87.4 | 75.4 | 77.5 | 90.1 | 87.0 | 85.7 | 78.1 | 10 | 1.4 | 2.2 | 0.81 |
| 15 | tencent/hy3 | **83.1** | 86.4 | 75.3 | 76.4 | 89.7 | 86.2 | 83.8 | 78.9 | 1 | 1.5 | 2.1 | 0.21 |
| 16 | gemini-2.5-flash-lite **(production)** | **82.9** | 86.7 | 74.2 | 74.5 | 91.4 | 86.7 | 82.9 | 79.2 | 0 | 1.7 | 3.2 | 0.20 |
| 17 | qwen/qwen3.8-flash | **82.1** | 86.3 | 72.3 | 75.5 | 88.8 | 85.5 | 82.4 | 78.4 | 1 | 2.2 | 7.4 | 0.28 |
| 18 | xiaomi/mimo-v2.6-flash | **81.6** | 85.3 | 72.9 | 71.9 | 91.2 | 85.7 | 82.0 | 77.0 | 0 | 1.5 | 5.5 | 0.17 |
| 19 | bytedance-seed/seed-2-1-turbo | **81.5** | 85.2 | 72.8 | 75.1 | 87.9 | 85.4 | 81.5 | 77.7 | 3 | 1.6 | 2.8 | 2.16 |
| 20 | deepseek/deepseek-v3.2 | **80.7** | 84.4 | 72.1 | 72.9 | 88.5 | 84.3 | 81.0 | 76.7 | 0 | 3.6 | 6.7 | 0.33 |
| 21 | deepseek/deepseek-v4-flash | **79.3** | 82.8 | 71.2 | 68.8 | 89.7 | 81.3 | 81.9 | 73.8 | 26 | 2.1 | 4.3 | 0.23 |
| 22 | qwen/qwen3.6-35b-a3b | **78.6** | 82.2 | 70.3 | 72.2 | 85.0 | 83.0 | 78.0 | 75.0 | 0 | 1.0 | 1.7 | 0.46 |
| 23 | meituan/longcat-2.0 | **78.1** | 81.5 | 70.3 | 69.0 | 87.3 | 84.2 | 78.0 | 72.2 | 0 | 2.0 | 2.9 | 0.69 |
| 24 | google/gemma-4-31b-it | **77.9** | 81.5 | 69.3 | 67.8 | 88.0 | 82.6 | 78.0 | 73.0 | 0 | 1.4 | 2.9 | 0.22 |
| 25 | qwen/qwen3.7-flash | **77.4** | 81.0 | 69.0 | 70.6 | 84.1 | 81.9 | 77.0 | 73.3 | 1 | 0.6 | 1.2 | 0.08 |
| 26 | meta-llama/llama-4-maverick | **76.8** | 80.4 | 68.3 | 67.1 | 86.4 | 84.0 | 76.7 | 69.6 | 4 | 0.9 | 1.3 | 0.58 |
| 27 | qwen/qwen3.8-27b | **75.2** | 78.0 | 68.7 | 65.4 | 85.0 | 80.4 | 76.1 | 68.8 | 0 | 0.8 | 1.4 | 0.97 |
| 28 | bytedance-seed/seed-2.0-mini | **73.4** | 76.3 | 66.5 | 62.6 | 84.1 | 78.0 | 73.8 | 68.2 | 0 | 0.8 | 1.2 | 0.38 |
| 29 | google/gemma-4-26b-a4b-it | **72.4** | 75.6 | 64.8 | 59.9 | 84.9 | 77.7 | 72.0 | 67.6 | 2 | 1.2 | 2.4 | 0.26 |
| 30 | gpt-5.4-nano | **65.3** | 66.6 | 62.2 | 59.1 | 71.5 | 70.8 | 66.6 | 58.0 | 4 | 2.5 | 7.0 | 0.82 |
| 31 | qwen/qwen3-235b-a22b-2507 | **64.7** | 66.8 | 59.9 | 54.7 | 74.7 | 71.3 | 65.1 | 57.6 | 2 | 1.0 | 1.6 | 0.40 |
| 32 | stepfun/step-3.7-flash | **55.9** | 56.9 | 53.5 | 37.6 | 74.2 | 66.8 | 57.2 | 43.4 | 201 | 2.7 | 5.0 | 8.60 |
| 33 | gpt-4.1-mini | **55.5** | 55.1 | 56.5 | 49.8 | 61.2 | 62.8 | 56.0 | 47.7 | 0 | 2.5 | 7.6 | 1.29 |
| 34 | gpt-4o-mini | **52.3** | 51.4 | 54.3 | 52.1 | 52.5 | 59.4 | 51.1 | 46.8 | 1 | 3.2 | 10.4 | 0.49 |
| 35 | inclusionai/ling-3.0-flash | **51.8** | 50.6 | 54.4 | 50.0 | 53.5 | 58.7 | 51.3 | 45.5 | 0 | 1.2 | 1.8 | 0.06 |
| 36 | inclusionai/ling-3.1-flash | **45.0** | 43.9 | 47.7 | 26.3 | 63.7 | 56.6 | 40.0 | 40.1 | 372 | 1.7 | 2.1 | 0.56 |
| 37 | gpt-5-nano | **38.9** | 34.9 | 48.1 | 40.0 | 37.7 | 48.8 | 36.1 | 32.6 | 1 | 2.3 | 6.2 | 0.24 |
| 38 | bytedance-seed/seed-1.6-flash | **38.5** | 35.1 | 46.5 | 40.6 | 36.5 | 44.2 | 38.6 | 32.8 | 27 | 0.6 | 1.0 | 0.29 |
| 39 | nvidia/nemotron-3.5-lightning | **35.8** | 32.9 | 42.6 | 39.3 | 32.4 | 47.2 | 37.3 | 22.6 | 52 | 0.5 | 1.1 | 0.25 |
| 40 | claude-sonnet-5-5 | **35.7** | 38.0 | 33.8 | 71.4 | 0.0 | 41.5 | 38.6 | 26.1 | 319 | 11.0 | 21.0 | 15.73 |
| 41 | claude-haiku-5-5 | **24.7** | 26.5 | 23.9 | 49.3 | 0.0 | 35.7 | 27.5 | 10.0 | 426 | 9.7 | 16.2 | 1.05 |
| 42 | tencent/hy-mt2-1.8b | **–** | – | – | – | 72.9 | – | – | – | 0 | 0.4 | 0.5 | 0.03 |
| 43 | tencent/hy-mt2-30b-a3b | **–** | – | – | – | 83.8 | – | – | – | 3 | 0.7 | 0.9 | 0.05 |
| 44 | tencent/hy-mt2-7b | **–** | – | – | – | 81.8 | – | – | – | 0 | 0.7 | 0.8 | 0.05 |

## Grammar

| # | Model | Combined | Judge | Auto | Short | Medium | Long | JG1 Errors fixed | JG2 No harm | JG3 Meaning & voice kept | JG4 Final text quality | G1 Exact fix | G2 Errors found | G3 No wrong edits | G6 Language & orthography | G7 Minimal edit | G4 Clean text untouched | Failed |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | z-ai/glm-5.2 | **83.2** | 88.1 | 71.9 | 88.5 | 82.3 | 79.1 | 87.0 | 86.3 | 95.9 | 85.1 | 40.1 | 79.5 | 88.1 | 94.7 | 98.2 | changed 42% | 1 |
| 2 | gemini-3.8-flash | **83.1** | 88.2 | 71.3 | 94.3 | 80.6 | 75.3 | 94.6 | 75.8 | 94.4 | 86.2 | 39.0 | 87.2 | 85.4 | 94.7 | 97.3 | changed 61% | 0 |
| 3 | gemini-3.5-flash-lite | **82.6** | 86.7 | 73.0 | 90.8 | 80.6 | 77.2 | 82.5 | 88.8 | 96.7 | 81.7 | 38.5 | 75.2 | 89.9 | 94.8 | 98.6 | changed 16% | 0 |
| 4 | deepseek/deepseek-v4.1-flash-1017 | **82.6** | 86.3 | 74.0 | 88.5 | 82.2 | 77.3 | 75.8 | 97.1 | 99.3 | 80.6 | 40.3 | 72.4 | 93.5 | 94.7 | 99.0 | changed 6% | 4 |
| 5 | deepseek/deepseek-v4.1-flash | **80.1** | 84.0 | 70.9 | 87.5 | 78.7 | 74.6 | 70.2 | 98.0 | 99.4 | 76.5 | 33.8 | 65.9 | 91.7 | 94.4 | 98.8 | changed 1% | 2 |
| 6 | z-ai/glm-5.3 | **79.8** | 85.1 | 67.4 | 86.5 | 78.9 | 74.3 | 83.5 | 85.0 | 96.4 | 81.9 | 33.0 | 75.1 | 86.6 | 94.4 | 97.7 | changed 46% | 9 |
| 7 | z-ai/glm-5.3-flashx | **79.3** | 84.3 | 67.8 | 87.2 | 78.0 | 73.2 | 78.1 | 90.2 | 97.7 | 80.1 | 32.1 | 70.1 | 87.5 | 94.8 | 98.2 | changed 27% | 10 |
| 8 | xiaomi/mimo-v2.6-pro | **78.5** | 82.9 | 68.2 | 83.2 | 75.9 | 77.3 | 73.0 | 90.5 | 97.7 | 76.2 | 31.0 | 66.2 | 88.2 | 94.7 | 98.1 | changed 21% | 0 |
| 9 | gemini-3.1-flash-lite | **78.4** | 84.0 | 65.4 | 85.9 | 78.0 | 71.6 | 91.8 | 69.8 | 91.0 | 81.1 | 30.6 | 83.2 | 80.6 | 94.3 | 96.2 | changed 81% | 0 |
| 10 | moonshotai/kimi-k2.6 | **77.8** | 82.7 | 66.4 | 83.1 | 76.3 | 74.5 | 71.1 | 92.3 | 98.0 | 75.4 | 27.6 | 62.5 | 87.7 | 94.6 | 98.1 | changed 19% | 0 |
| 11 | qwen/qwen3.7-plus | **77.6** | 82.5 | 66.1 | 85.6 | 75.9 | 71.8 | 78.8 | 81.5 | 95.7 | 77.1 | 28.6 | 72.3 | 84.0 | 94.4 | 97.6 | changed 45% | 0 |
| 12 | deepseek/deepseek-v4-pro | **77.5** | 81.7 | 67.7 | 80.7 | 78.4 | 73.1 | 71.0 | 90.9 | 97.0 | 75.8 | 29.9 | 64.6 | 89.3 | 94.4 | 98.1 | changed 15% | 4 |
| 13 | tencent/hy4-preview | **77.2** | 81.8 | 66.4 | 80.7 | 76.4 | 74.7 | 67.8 | 93.9 | 98.6 | 74.3 | 26.2 | 60.5 | 89.2 | 93.9 | 98.2 | changed 10% | 0 |
| 14 | tencent/hy3 | **76.4** | 80.9 | 65.9 | 81.9 | 76.2 | 71.3 | 71.8 | 87.6 | 95.6 | 74.0 | 27.6 | 65.4 | 87.1 | 94.6 | 98.0 | changed 31% | 0 |
| 15 | gpt-5.4-mini | **76.4** | 80.2 | 67.5 | 91.6 | 79.3 | 57.5 | 80.1 | 92.2 | 98.3 | 82.0 | 40.1 | 75.1 | 91.1 | 94.6 | 98.8 | changed 21% | 58 |
| 16 | qwen/qwen3.8-flash | **75.5** | 80.2 | 64.6 | 80.7 | 73.9 | 72.3 | 66.8 | 91.1 | 97.8 | 72.2 | 24.3 | 59.2 | 85.5 | 94.4 | 97.9 | changed 15% | 0 |
| 17 | bytedance-seed/seed-2-1-turbo | **75.1** | 79.7 | 64.4 | 80.1 | 73.3 | 72.7 | 65.3 | 92.1 | 97.8 | 71.4 | 23.2 | 58.5 | 87.1 | 94.0 | 98.1 | changed 15% | 0 |
| 18 | gemini-2.5-flash-lite **(production)** | **74.5** | 79.5 | 62.9 | 79.9 | 73.9 | 70.0 | 68.5 | 88.2 | 95.4 | 71.9 | 24.4 | 58.5 | 80.6 | 93.5 | 97.3 | changed 22% | 0 |
| 19 | deepseek/deepseek-v3.2 | **72.9** | 77.7 | 61.7 | 77.3 | 72.6 | 69.0 | 69.3 | 82.0 | 94.6 | 70.2 | 21.7 | 61.7 | 81.6 | 93.9 | 97.2 | changed 39% | 0 |
| 20 | qwen/qwen3.6-35b-a3b | **72.2** | 77.0 | 61.1 | 78.3 | 68.9 | 70.6 | 62.3 | 89.4 | 95.8 | 68.2 | 18.7 | 54.1 | 82.5 | 94.7 | 97.5 | changed 18% | 0 |
| 21 | xiaomi/mimo-v2.6-flash | **71.9** | 76.5 | 61.4 | 77.3 | 71.9 | 66.7 | 59.2 | 91.9 | 97.0 | 66.9 | 19.0 | 51.6 | 82.4 | 93.9 | 97.7 | changed 7% | 0 |
| 22 | claude-sonnet-5-5 | **71.4** | 76.1 | 60.5 | 83.0 | 77.2 | 52.3 | 75.1 | 86.5 | 97.4 | 76.6 | 27.9 | 67.6 | 86.8 | 92.3 | 98.0 | changed 36% | 59 |
| 23 | qwen/qwen3.7-flash | **70.6** | 75.4 | 59.3 | 76.3 | 67.6 | 68.9 | 59.9 | 88.4 | 95.6 | 66.2 | 16.6 | 52.1 | 80.6 | 94.5 | 97.3 | changed 22% | 0 |
| 24 | meituan/longcat-2.0 | **69.0** | 73.6 | 58.1 | 77.9 | 67.1 | 62.6 | 62.4 | 79.9 | 93.9 | 65.0 | 17.4 | 55.5 | 79.6 | 94.0 | 97.3 | changed 46% | 0 |
| 25 | deepseek/deepseek-v4-flash | **68.8** | 73.0 | 59.0 | 71.8 | 72.3 | 61.3 | 52.8 | 96.6 | 99.1 | 66.2 | 19.5 | 46.3 | 84.8 | 94.1 | 97.7 | changed 4% | 26 |
| 26 | google/gemma-4-31b-it | **67.8** | 72.8 | 55.9 | 75.4 | 65.9 | 62.6 | 59.4 | 81.7 | 94.2 | 64.0 | 15.7 | 49.2 | 77.8 | 93.1 | 97.1 | changed 45% | 0 |
| 27 | meta-llama/llama-4-maverick | **67.1** | 72.1 | 55.5 | 77.2 | 63.7 | 61.6 | 71.1 | 65.8 | 89.4 | 64.5 | 16.6 | 63.9 | 74.2 | 93.4 | 96.5 | changed 87% | 0 |
| 28 | qwen/qwen3.8-27b | **65.4** | 69.1 | 57.0 | 73.1 | 64.8 | 58.7 | 50.5 | 85.2 | 92.5 | 58.0 | 15.9 | 44.0 | 79.5 | 93.7 | 97.4 | changed 22% | 0 |
| 29 | bytedance-seed/seed-2.0-mini | **62.6** | 67.0 | 52.5 | 68.8 | 61.2 | 58.4 | 54.2 | 74.9 | 89.2 | 57.2 | 12.3 | 45.0 | 67.4 | 94.2 | 95.5 | changed 40% | 0 |
| 30 | google/gemma-4-26b-a4b-it | **59.9** | 64.8 | 48.5 | 68.7 | 57.1 | 54.9 | 47.4 | 76.5 | 91.2 | 55.2 | 10.1 | 37.0 | 64.9 | 92.3 | 95.9 | changed 51% | 2 |
| 31 | gpt-5.4-nano | **59.1** | 63.7 | 48.3 | 65.0 | 58.9 | 53.5 | 34.2 | 90.7 | 97.0 | 50.1 | 7.5 | 27.2 | 67.8 | 92.8 | 96.8 | changed 24% | 4 |
| 32 | qwen/qwen3-235b-a22b-2507 | **54.7** | 59.1 | 44.4 | 64.5 | 53.2 | 47.0 | 43.0 | 66.1 | 90.0 | 48.1 | 7.1 | 34.9 | 58.2 | 91.8 | 95.4 | changed 70% | 1 |
| 33 | gpt-4o-mini | **52.1** | 57.3 | 40.0 | 56.4 | 51.1 | 49.1 | 12.4 | 98.6 | 99.4 | 42.0 | 0.7 | 4.2 | 50.7 | 90.7 | 96.5 | changed 1% | 0 |
| 34 | inclusionai/ling-3.0-flash | **50.0** | 54.4 | 39.8 | 57.4 | 49.0 | 44.1 | 18.2 | 85.6 | 92.3 | 41.0 | 3.0 | 9.5 | 46.8 | 92.7 | 95.4 | changed 19% | 0 |
| 35 | gpt-4.1-mini | **49.8** | 54.0 | 40.1 | 53.6 | 50.9 | 44.7 | 27.4 | 73.1 | 89.4 | 41.4 | 4.2 | 19.8 | 52.0 | 91.0 | 95.3 | changed 57% | 0 |
| 36 | claude-haiku-5-5 | **49.3** | 53.0 | 40.7 | 71.4 | 55.0 | 19.9 | 48.1 | 83.7 | 94.5 | 59.1 | 14.3 | 39.1 | 71.8 | 95.0 | 96.7 | changed 43% | 166 |
| 37 | bytedance-seed/seed-1.6-flash | **40.6** | 43.9 | 32.9 | 42.7 | 39.0 | 40.5 | 12.1 | 67.7 | 83.5 | 30.7 | 0.9 | 6.5 | 38.6 | 89.1 | 94.6 | changed 64% | 2 |
| 38 | gpt-5-nano | **40.0** | 43.1 | 32.9 | 50.7 | 36.5 | 34.1 | 10.0 | 67.4 | 82.1 | 31.6 | 1.2 | 4.0 | 35.0 | 88.9 | 92.8 | changed 49% | 0 |
| 39 | nvidia/nemotron-3.5-lightning | **39.3** | 42.3 | 32.1 | 51.0 | 38.6 | 28.5 | 8.4 | 68.9 | 81.0 | 32.6 | 0.2 | 1.3 | 34.3 | 90.1 | 92.6 | changed 43% | 9 |
| 40 | stepfun/step-3.7-flash | **37.6** | 41.0 | 29.7 | 55.8 | 37.6 | 19.6 | 26.2 | 79.4 | 91.1 | 45.1 | 5.0 | 16.4 | 53.8 | 92.6 | 94.9 | changed 49% | 199 |
| 41 | inclusionai/ling-3.1-flash | **26.3** | 28.3 | 21.7 | 45.6 | 13.1 | 24.6 | 26.6 | 82.0 | 91.2 | 46.9 | 5.6 | 17.4 | 66.4 | 92.4 | 95.4 | changed 42% | 372 |

Flags: z-ai/glm-5.2: bo_missing_tsheg×146, bo_shad_after_ga×8, bo_tsheg_before_shad×1, format_failure×1; gemini-3.8-flash: bo_missing_tsheg×151, bo_shad_after_ga×6; gemini-3.5-flash-lite: bo_missing_tsheg×151, bo_shad_after_ga×3; deepseek/deepseek-v4.1-flash-1017: bo_missing_tsheg×145, bo_shad_after_ga×11, format_failure×4; deepseek/deepseek-v4.1-flash: bo_missing_tsheg×146, bo_shad_after_ga×17, format_failure×2; z-ai/glm-5.3: bo_missing_tsheg×141, bo_shad_after_ga×22, format_failure×9; z-ai/glm-5.3-flashx: bo_missing_tsheg×138, bo_shad_after_ga×13, format_failure×10; xiaomi/mimo-v2.6-pro: bo_missing_tsheg×148, bo_shad_after_ga×6, bo_tsheg_before_shad×1; gemini-3.1-flash-lite: bo_shad_after_ga×17, bo_missing_tsheg×149; moonshotai/kimi-k2.6: bo_missing_tsheg×146, bo_shad_after_ga×13; qwen/qwen3.7-plus: bo_missing_tsheg×147, bo_shad_after_ga×16; deepseek/deepseek-v4-pro: bo_missing_tsheg×147, bo_shad_after_ga×16, format_failure×4; tencent/hy4-preview: bo_missing_tsheg×146, bo_tsheg_before_shad×2, bo_shad_after_ga×30; tencent/hy3: bo_missing_tsheg×151, bo_tsheg_before_shad×1, bo_shad_after_ga×7; gpt-5.4-mini: bo_missing_tsheg×119, bo_shad_after_ga×27, format_failure×58; qwen/qwen3.8-flash: bo_missing_tsheg×155, bo_shad_after_ga×8, bo_tsheg_before_shad×1; bytedance-seed/seed-2-1-turbo: bo_missing_tsheg×148, bo_shad_after_ga×28; gemini-2.5-flash-lite: bo_tsheg_before_shad×13, bo_missing_tsheg×151, bo_shad_after_ga×27; deepseek/deepseek-v3.2: bo_missing_tsheg×146, bo_shad_after_ga×32; qwen/qwen3.6-35b-a3b: bo_missing_tsheg×149, bo_shad_after_ga×8; xiaomi/mimo-v2.6-flash: bo_missing_tsheg×155, bo_shad_after_ga×25; claude-sonnet-5-5: format_failure×59, bo_missing_tsheg×123, bo_shad_after_ga×85; qwen/qwen3.7-flash: bo_missing_tsheg×150, bo_shad_after_ga×11; meituan/longcat-2.0: bo_missing_tsheg×157, bo_tsheg_before_shad×1, bo_shad_after_ga×18, bo_missing_final_shad×1; deepseek/deepseek-v4-flash: bo_missing_tsheg×141, bo_missing_final_shad×3, bo_shad_after_ga×24, format_failure×26; google/gemma-4-31b-it: bo_tsheg_before_shad×7, bo_missing_tsheg×173, bo_shad_after_ga×18; meta-llama/llama-4-maverick: bo_missing_tsheg×149, bo_shad_after_ga×41, bo_tsheg_before_shad×3; qwen/qwen3.8-27b: bo_missing_final_shad×5, bo_missing_tsheg×155, bo_shad_after_ga×24, bo_tsheg_before_shad×1; bytedance-seed/seed-2.0-mini: bo_missing_tsheg×154, bo_shad_after_ga×15; google/gemma-4-26b-a4b-it: bo_missing_tsheg×174, bo_shad_after_ga×37, bo_tsheg_before_shad×15, format_failure×2; gpt-5.4-nano: bo_tsheg_before_shad×2, bo_missing_tsheg×161, bo_shad_after_ga×44, format_failure×4; qwen/qwen3-235b-a22b-2507: bo_missing_tsheg×157, bo_shad_after_ga×80, bo_tsheg_before_shad×3, format_failure×1; gpt-4o-mini: bo_tsheg_before_shad×26, bo_missing_tsheg×211, bo_shad_after_ga×35; inclusionai/ling-3.0-flash: bo_missing_tsheg×174, bo_shad_after_ga×39, bo_tsheg_before_shad×2; gpt-4.1-mini: bo_missing_tsheg×167, bo_tsheg_before_shad×3, bo_shad_after_ga×94; claude-haiku-5-5: bo_missing_tsheg×82, bo_missing_final_shad×1, bo_tsheg_before_shad×1, bo_shad_after_ga×30, format_failure×166; bytedance-seed/seed-1.6-flash: bo_tsheg_before_shad×22, bo_missing_tsheg×229, bo_shad_after_ga×68, bo_missing_final_shad×1, format_failure×2; gpt-5-nano: bo_tsheg_before_shad×35, bo_missing_tsheg×229, bo_missing_final_shad×10, language_lock_failure×5, bo_shad_after_ga×31; nvidia/nemotron-3.5-lightning: bo_missing_tsheg×219, bo_missing_final_shad×10, bo_tsheg_before_shad×30, format_failure×9, bo_shad_after_ga×29; stepfun/step-3.7-flash: bo_tsheg_before_shad×23, bo_missing_tsheg×102, bo_missing_final_shad×1, format_failure×199, bo_shad_after_ga×32; inclusionai/ling-3.1-flash: format_failure×372, bo_tsheg_before_shad×2, bo_missing_tsheg×86, bo_shad_after_ga×22

## Translation

| # | Model | Combined | Judge | Auto | Short | Medium | Long | T1 Adequacy | T2 Fluency | T6 Register | T3 chrF | T4 Facts kept | T5 Language & script | Failed |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | gemini-3.8-flash | **94.0** | 97.6 | 85.5 | 95.1 | 94.8 | 91.7 | 98.7 | 95.7 | 98.4 | 72.6 | 90.3 | 100.0 | 0 |
| 2 | gemini-3.1-flash-lite | **93.8** | 97.5 | 85.4 | 94.9 | 94.8 | 91.5 | 98.2 | 96.1 | 98.2 | 72.7 | 89.7 | 100.0 | 0 |
| 3 | z-ai/glm-5.3 | **93.3** | 96.6 | 85.7 | 94.2 | 94.2 | 91.3 | 96.9 | 95.3 | 97.9 | 73.4 | 89.8 | 100.0 | 0 |
| 4 | gemini-3.5-flash-lite | **93.2** | 96.6 | 85.2 | 94.5 | 94.1 | 90.7 | 97.6 | 94.6 | 98.1 | 71.1 | 91.6 | 100.0 | 0 |
| 5 | z-ai/glm-5.2 | **92.9** | 96.0 | 85.7 | 94.2 | 94.1 | 90.1 | 96.6 | 95.1 | 97.9 | 71.8 | 93.2 | 100.0 | 1 |
| 6 | xiaomi/mimo-v2.6-pro | **92.4** | 95.8 | 84.4 | 93.5 | 93.6 | 89.7 | 95.6 | 94.9 | 97.9 | 73.3 | 85.4 | 100.0 | 0 |
| 7 | z-ai/glm-5.3-flashx | **92.3** | 95.8 | 84.0 | 93.3 | 93.9 | 89.1 | 96.5 | 94.7 | 98.0 | 72.6 | 86.2 | 100.0 | 1 |
| 8 | gpt-5.4-mini | **92.2** | 95.5 | 84.5 | 93.2 | 93.6 | 89.4 | 95.4 | 94.5 | 97.6 | 71.0 | 89.1 | 100.0 | 0 |
| 9 | gemini-2.5-flash-lite **(production)** | **91.4** | 93.8 | 85.6 | 93.5 | 91.9 | 88.5 | 92.4 | 93.5 | 97.5 | 69.1 | 95.9 | 100.0 | 0 |
| 10 | deepseek/deepseek-v4.1-flash-1017 | **91.3** | 93.9 | 85.2 | 92.1 | 92.6 | 88.8 | 93.2 | 92.8 | 97.5 | 70.4 | 92.7 | 100.0 | 0 |
| 11 | xiaomi/mimo-v2.6-flash | **91.2** | 94.1 | 84.4 | 94.0 | 92.1 | 87.2 | 92.7 | 94.0 | 97.7 | 71.0 | 88.8 | 100.0 | 0 |
| 12 | tencent/hy4-preview | **91.2** | 94.0 | 84.5 | 92.8 | 91.8 | 88.7 | 94.0 | 93.9 | 97.6 | 70.8 | 91.6 | 100.0 | 2 |
| 13 | deepseek/deepseek-v4.1-flash | **91.1** | 93.7 | 85.0 | 91.1 | 92.9 | 88.5 | 92.8 | 92.6 | 97.5 | 69.9 | 92.6 | 100.0 | 0 |
| 14 | moonshotai/kimi-k2.6 | **90.9** | 94.0 | 83.8 | 92.2 | 92.6 | 87.4 | 92.7 | 93.6 | 97.5 | 69.7 | 88.7 | 100.0 | 0 |
| 15 | qwen/qwen3.7-plus | **90.7** | 94.6 | 81.6 | 93.4 | 92.1 | 86.2 | 94.8 | 95.4 | 97.8 | 68.9 | 85.3 | 100.0 | 3 |
| 16 | deepseek/deepseek-v4-pro | **90.1** | 93.1 | 83.0 | 93.3 | 92.9 | 83.1 | 94.1 | 94.8 | 97.9 | 71.0 | 90.3 | 100.0 | 6 |
| 17 | deepseek/deepseek-v4-flash | **89.7** | 92.5 | 83.4 | 90.8 | 91.6 | 86.2 | 89.7 | 93.4 | 97.2 | 67.9 | 90.0 | 100.0 | 0 |
| 18 | tencent/hy3 | **89.7** | 91.9 | 84.6 | 90.5 | 91.4 | 86.6 | 90.7 | 91.3 | 97.1 | 67.6 | 95.8 | 100.0 | 1 |
| 19 | qwen/qwen3.8-flash | **88.8** | 92.5 | 80.0 | 90.2 | 90.9 | 84.4 | 89.9 | 93.9 | 97.7 | 65.0 | 83.5 | 100.0 | 1 |
| 20 | deepseek/deepseek-v3.2 | **88.5** | 91.1 | 82.5 | 91.3 | 89.4 | 84.4 | 86.9 | 93.2 | 96.7 | 67.1 | 88.1 | 100.0 | 0 |
| 21 | google/gemma-4-31b-it | **88.0** | 90.2 | 82.6 | 89.8 | 90.0 | 83.4 | 85.3 | 92.6 | 97.2 | 65.6 | 90.8 | 99.8 | 0 |
| 22 | bytedance-seed/seed-2-1-turbo | **87.9** | 90.8 | 81.2 | 90.8 | 89.7 | 82.7 | 87.8 | 93.4 | 97.5 | 67.1 | 86.7 | 100.0 | 3 |
| 23 | meituan/longcat-2.0 | **87.3** | 89.4 | 82.4 | 90.6 | 89.0 | 81.7 | 85.3 | 90.7 | 96.5 | 65.0 | 91.0 | 99.8 | 0 |
| 24 | meta-llama/llama-4-maverick | **86.4** | 88.7 | 81.1 | 90.8 | 89.7 | 77.6 | 86.7 | 90.4 | 96.6 | 64.3 | 91.6 | 100.0 | 4 |
| 25 | qwen/qwen3.8-27b | **85.0** | 87.0 | 80.4 | 87.8 | 87.5 | 78.9 | 79.4 | 91.9 | 95.6 | 64.1 | 85.3 | 100.0 | 0 |
| 26 | qwen/qwen3.6-35b-a3b | **85.0** | 87.3 | 79.5 | 87.6 | 87.1 | 79.5 | 80.1 | 91.9 | 95.6 | 61.7 | 85.7 | 100.0 | 0 |
| 27 | google/gemma-4-26b-a4b-it | **84.9** | 86.5 | 81.2 | 86.7 | 86.9 | 80.2 | 79.6 | 89.8 | 96.0 | 62.3 | 90.7 | 100.0 | 0 |
| 28 | bytedance-seed/seed-2.0-mini | **84.1** | 85.7 | 80.5 | 87.2 | 86.4 | 78.1 | 77.7 | 90.5 | 95.3 | 62.0 | 88.7 | 100.0 | 0 |
| 29 | qwen/qwen3.7-flash | **84.1** | 86.5 | 78.6 | 87.5 | 86.3 | 77.8 | 78.9 | 91.7 | 95.7 | 60.6 | 85.3 | 100.0 | 1 |
| 30 | tencent/hy-mt2-30b-a3b | **83.8** | 85.5 | 79.9 | 87.1 | 85.9 | 77.7 | 79.0 | 91.6 | 94.0 | 62.0 | 89.6 | 100.0 | 3 |
| 31 | tencent/hy-mt2-7b | **81.8** | 82.2 | 81.0 | 85.6 | 83.1 | 76.3 | 72.4 | 89.0 | 92.1 | 58.8 | 95.3 | 100.0 | 0 |
| 32 | qwen/qwen3-235b-a22b-2507 | **74.7** | 74.4 | 75.4 | 78.2 | 77.0 | 68.2 | 59.1 | 86.8 | 88.6 | 53.7 | 84.2 | 100.0 | 1 |
| 33 | stepfun/step-3.7-flash | **74.2** | 72.9 | 77.4 | 77.7 | 76.8 | 67.3 | 57.3 | 85.1 | 89.1 | 53.4 | 92.8 | 99.8 | 2 |
| 34 | tencent/hy-mt2-1.8b | **72.9** | 70.9 | 77.6 | 81.3 | 74.5 | 62.3 | 56.7 | 80.8 | 85.2 | 51.3 | 94.6 | 100.0 | 0 |
| 35 | gpt-5.4-nano | **71.5** | 69.5 | 76.1 | 76.6 | 74.4 | 62.5 | 59.6 | 72.0 | 87.4 | 52.0 | 88.2 | 100.0 | 0 |
| 36 | inclusionai/ling-3.1-flash | **63.7** | 59.5 | 73.6 | 67.6 | 66.8 | 55.7 | 39.4 | 75.6 | 76.4 | 47.0 | 87.9 | 99.3 | 0 |
| 37 | gpt-4.1-mini | **61.2** | 56.2 | 72.8 | 71.9 | 61.0 | 50.7 | 34.3 | 74.7 | 72.9 | 44.7 | 88.0 | 100.0 | 0 |
| 38 | inclusionai/ling-3.0-flash | **53.5** | 46.8 | 69.1 | 60.0 | 53.6 | 46.9 | 19.5 | 74.0 | 60.7 | 36.4 | 87.3 | 100.0 | 0 |
| 39 | gpt-4o-mini | **52.5** | 45.6 | 68.7 | 62.5 | 51.0 | 44.6 | 19.5 | 70.8 | 60.9 | 36.5 | 86.3 | 100.0 | 1 |
| 40 | gpt-5-nano | **37.7** | 26.7 | 63.4 | 46.9 | 35.7 | 31.1 | 6.7 | 44.1 | 41.5 | 31.4 | 76.1 | 99.6 | 1 |
| 41 | bytedance-seed/seed-1.6-flash | **36.5** | 26.4 | 60.2 | 45.7 | 38.2 | 25.1 | 3.5 | 55.9 | 38.9 | 26.3 | 91.7 | 99.8 | 25 |
| 42 | nvidia/nemotron-3.5-lightning | **32.4** | 23.5 | 53.2 | 43.5 | 36.0 | 16.6 | 0.6 | 61.3 | 29.9 | 19.3 | 90.5 | 100.0 | 43 |
| 43 | claude-sonnet-5-5 | **0.0** | 0.0 | 7.2 | 0.0 | 0.0 | 0.0 | pending | pending | pending | 65.4 | 100.0 | 100.0 | 260 |
| 44 | claude-haiku-5-5 | **0.0** | 0.0 | 7.0 | 0.0 | 0.0 | 0.0 | pending | pending | pending | 61.3 | 100.0 | 100.0 | 260 |

Flags: z-ai/glm-5.2: format_failure×1; z-ai/glm-5.3-flashx: format_failure×1; tencent/hy4-preview: format_failure×2; qwen/qwen3.7-plus: format_failure×3; deepseek/deepseek-v4-pro: format_failure×6; tencent/hy3: format_failure×1; qwen/qwen3.8-flash: format_failure×1; bytedance-seed/seed-2-1-turbo: format_failure×3; meta-llama/llama-4-maverick: format_failure×4; qwen/qwen3.7-flash: format_failure×1; tencent/hy-mt2-30b-a3b: format_failure×3; qwen/qwen3-235b-a22b-2507: format_failure×1; stepfun/step-3.7-flash: format_failure×2; gpt-4o-mini: format_failure×1; gpt-5-nano: format_failure×1; bytedance-seed/seed-1.6-flash: format_failure×25; nvidia/nemotron-3.5-lightning: format_failure×43; claude-sonnet-5-5: format_failure×260; claude-haiku-5-5: format_failure×260

## Speed and cost: listed vs measured

Listed = the price the host publishes (OpenRouter: cheapest / median across its hosts; vendors: models.json). Measured = what this run saw. Latency is the full response time (the app does not stream). "Billed ÷ list" > 1 means a request cost more than the list price predicts, e.g. hidden reasoning tokens or a pricier host.

Tokens are averages per request. Output total = answer + reasoning; both are billed at the output rate.

| Model | Listed $/1M in · out | Hosts (quant.) | Avg in | Output total | Answer | Reasoning | Median out tok/s | Median s | p90 s | Retried | $ / 1k req | Billed ÷ list | Served by |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| gemini-3.8-flash | 0.82 · 4.13 | 1 (vendor) | 1203.5 | 394.1 | 200.8 | 193.2 | 68.5 | 3.7 | 8.4 | 0% | 2.62 (list_price) | – | google 1018 |
| z-ai/glm-5.2 | 0.03–0.99 · 0.59–4.40 | 34 (unknown, fp4, fp8, nvfp4) | 1378.3 | 276.1 | 276.1 | 0.0 | 77.6 | 2.2 | 3.0 | 0% | 2.67 (provider) | 0.85 | Z.AI 999, SiliconFlow 17 |
| gemini-3.5-flash-lite | 0.30 · 2.50 | 1 (vendor) | 1203.5 | 198.8 | 198.8 | 0.0 | 124.3 | 1.2 | 2.0 | 0% | 0.86 (list_price) | – | google 1018 |
| deepseek/deepseek-v4.1-flash-1017 | 0.04–0.18 · 0.01–0.78 | 35 (unknown, fp8, fp4, mxfp4) | 1419.4 | 300.9 | 300.9 | 0.0 | 218.6 | 0.8 | 1.3 | 0% | 0.13 (provider) | 0.39 | DeepInfra 1014 |
| z-ai/glm-5.3 | 0.07–1.20 · 1.40–4.40 | 48 (fp4, unknown, fp8, nvfp4) | 1378.0 | 391.2 | 271.6 | 119.6 | 143.6 | 1.7 | 3.2 | 0% | 1.35 (provider) | 0.73 | SiliconFlow 999, Novita 10 |
| gemini-3.1-flash-lite | 0.25 · 1.50 | 1 (vendor) | 1203.5 | 201.4 | 201.4 | 0.0 | 93.8 | 1.4 | 2.6 | 0% | 0.60 (list_price) | – | google 1018 |
| z-ai/glm-5.3-flashx | 0.37–0.37 · 1.25–1.25 | 1 (fp8) | 1377.4 | 348.3 | 274.0 | 74.3 | 116.3 | 2.0 | 2.6 | 0% | 0.67 (provider) | 0.70 | Z.AI 1007 |
| deepseek/deepseek-v4.1-flash | 0.04–0.20 · 0.01–0.84 | 41 (fp4, fp8, unknown, mxfp4) | 1421.3 | 303.9 | 303.9 | 0.0 | 231.4 | 0.8 | 1.3 | 0% | 0.19 (provider) | 0.58 | DeepInfra 1016 |
| xiaomi/mimo-v2.6-pro | 0.39–0.43 · 0.78–0.87 | 5 (fp8, bf16, unknown) | 1616.2 | 353.7 | 353.7 | 0.0 | 104.0 | 2.1 | 5.5 | 0% | 0.55 (provider) | 0.55 | Xiaomi 989, DeepInfra 29 |
| moonshotai/kimi-k2.6 | 0.39–0.75 · 1.64–3.50 | 17 (fp4, int4, unknown, fp8, bf16) | 1339.2 | 251.9 | 251.9 | 0.0 | 120.3 | 1.5 | 2.0 | 0% | 1.87 (provider) | 0.82 | SiliconFlow 1018 |
| gpt-5.4-mini | 0.75 · 4.50 | 1 (vendor) | 1654.3 | 316.3 | 316.3 | 0.0 | 87.0 | 2.2 | 5.2 | 0% | 2.97 (list_price) | – | openai 960 |
| tencent/hy4-preview | 0.75–0.83 · 2.25–2.50 | 5 (fp8, fp4, unknown) | 1787.3 | 420.4 | 420.4 | 0.0 | 99.0 | 2.3 | 3.6 | 0% | 1.61 (provider) | 0.70 | Tencent 1016 |
| qwen/qwen3.7-plus | 0.32–0.32 · 1.28–1.28 | 2 (unknown) | 1679.5 | 366.0 | 366.0 | 0.0 | 126.2 | 1.9 | 2.5 | 0% | 0.76 (provider) | 0.76 | Alibaba 1015 |
| deepseek/deepseek-v4-pro | 0.71–1.30 · 1.43–2.60 | 16 (fp8, unknown, fp4) | 1417.7 | 299.7 | 299.7 | 0.0 | 126.5 | 1.4 | 2.2 | 0% | 0.81 (provider) | 1.91 | StreamLake 990, Baidu 18 |
| tencent/hy3 | 0.08–0.14 · 0.33–0.58 | 5 (fp8, unknown, bf16) | 1394.1 | 290.4 | 290.4 | 0.0 | 127.5 | 1.5 | 2.1 | 0% | 0.21 (provider) | 1.00 | Tencent 1017 |
| gemini-2.5-flash-lite | 0.10 · 0.40 | 1 (vendor) | 1203.5 | 202.2 | 202.2 | 0.0 | 80.2 | 1.7 | 3.2 | 0% | 0.20 (list_price) | – | google 1018 |
| qwen/qwen3.8-flash | 0.15–0.15 · 0.47–0.47 | 2 (unknown) | 1679.0 | 365.3 | 365.3 | 0.0 | 65.8 | 2.2 | 7.4 | 0% | 0.28 (provider) | 0.66 | Alibaba 1017 |
| xiaomi/mimo-v2.6-flash | 0.09–0.13 · 0.18–0.28 | 10 (fp8, fp4, bf16, mxfp4, unknown) | 1616.2 | 352.1 | 352.1 | 0.0 | 98.1 | 1.5 | 5.5 | 0% | 0.17 (provider) | 0.52 | Xiaomi 977, DeepInfra 41 |
| bytedance-seed/seed-2-1-turbo | 0.50–0.50 · 2.50–2.50 | 1 (fp8) | 1976.1 | 469.3 | 469.3 | 0.0 | 159.6 | 1.6 | 2.8 | 1% | 2.16 (provider) | 1.00 | Seed 1015 |
| deepseek/deepseek-v3.2 | 0.21–0.28 · 0.31–0.80 | 11 (fp8, fp4, unknown) | 1423.8 | 303.2 | 303.2 | 0.0 | 56.6 | 3.6 | 6.7 | 5% | 0.33 (provider) | 0.62 | AtlasCloud 718, Baidu 300 |
| deepseek/deepseek-v4-flash | 0.04–0.13 · 0.09–0.28 | 17 (fp4, fp8, unknown, mxfp4) | 1400.8 | 281.4 | 281.4 | 0.0 | 70.3 | 2.1 | 4.3 | 0% | 0.23 (provider) | 1.27 | SiliconFlow 974, DeepInfra 18 |
| qwen/qwen3.6-35b-a3b | 0.05–0.10 · 0.70–0.95 | 10 (fp4, fp8, unknown) | 1678.8 | 365.8 | 365.8 | 0.0 | 196.9 | 1.0 | 1.7 | 0% | 0.46 (provider) | 0.90 | Parasail 975, Venice 43 |
| meituan/longcat-2.0 | 0.30–0.30 · 1.20–1.20 | 1 (fp8) | 1856.7 | 424.7 | 424.7 | 0.0 | 128.1 | 2.0 | 2.9 | 0% | 0.69 (provider) | 0.65 | AtlasCloud 1018 |
| google/gemma-4-31b-it | 0.10–0.14 · 0.32–0.40 | 16 (fp4, unknown, bf16, fp8) | 1220.6 | 201.0 | 201.0 | 0.0 | 85.8 | 1.4 | 2.9 | 0% | 0.22 (provider) | 0.84 | Parasail 925, DeepInfra 93 |
| qwen/qwen3.7-flash | 0.03–0.03 · 0.13–0.13 | 2 (unknown) | 1679.0 | 364.1 | 364.1 | 0.0 | 292.0 | 0.6 | 1.2 | 0% | 0.08 (provider) | 0.77 | Alibaba 1017 |
| meta-llama/llama-4-maverick | 0.19–0.35 · 0.65–1.00 | 3 (unknown, fp8) | 1408.8 | 278.9 | 278.9 | 0.0 | 193.1 | 0.9 | 1.3 | 2% | 0.58 (provider) | 0.75 | Parasail 1014 |
| qwen/qwen3.8-27b | 0.02–0.18 · 0.50–2.30 | 21 (fp4, fp8, unknown, bf16, fp16) | 1679.6 | 373.6 | 373.6 | 0.0 | 274.7 | 0.8 | 1.4 | 0% | 0.97 (provider) | 1.02 | DeepInfra 934, Alibaba 84 |
| bytedance-seed/seed-2.0-mini | 0.10–0.10 · 0.40–0.40 | 1 (fp8) | 1974.7 | 461.2 | 461.2 | 0.0 | 317.6 | 0.8 | 1.2 | 0% | 0.38 (provider) | 1.00 | Seed 1018 |
| google/gemma-4-26b-a4b-it | 0.04–0.10 · 0.22–0.33 | 13 (unknown, bf16, fp8) | 1220.1 | 201.8 | 201.8 | 0.0 | 102.7 | 1.2 | 2.4 | 2% | 0.26 (provider) | 0.85 | Google 789, CoreWeave 227 |
| gpt-5.4-nano | 0.20 · 1.25 | 1 (vendor) | 1714.3 | 380.6 | 380.6 | 0.0 | 97.8 | 2.5 | 7.0 | 0% | 0.82 (list_price) | – | openai 1014 |
| qwen/qwen3-235b-a22b-2507 | 0.09–0.14 · 0.35–0.75 | 6 (fp8, unknown) | 1616.9 | 351.5 | 351.5 | 0.0 | 206.5 | 1.0 | 1.6 | 0% | 0.40 (provider) | 0.86 | Parasail 993, DeepInfra 23 |
| stepfun/step-3.7-flash | 0.20–0.20 · 1.15–1.15 | 2 (fp8) | 1341.8 | 5202.1 | 5202.1 | 0.0 | 1277.4 | 2.7 | 5.0 | 0% | 8.60 (provider) | 0.99 | StepFun 815, Novita 2 |
| gpt-4.1-mini | 0.40 · 1.60 | 1 (vendor) | 1718.9 | 377.6 | 377.6 | 0.0 | 92.7 | 2.5 | 7.6 | 0% | 1.29 (list_price) | – | openai 1018 |
| gpt-4o-mini | 0.15 · 0.60 | 1 (vendor) | 1718.8 | 378.0 | 378.0 | 0.0 | 69.5 | 3.2 | 10.4 | 0% | 0.49 (list_price) | – | openai 1017 |
| inclusionai/ling-3.0-flash | 0.02–0.02 · 0.06–0.06 | 2 (unknown, bf16) | 2181.2 | 566.0 | 566.0 | 0.0 | 273.0 | 1.2 | 1.8 | 0% | 0.06 (provider) | 0.26 | Novita 1009, DeepInfra 9 |
| inclusionai/ling-3.1-flash | 0.07–0.07 · 0.23–0.23 | 2 (fp4, unknown) | 1981.3 | 1061.1 | 1061.1 | 0.0 | 394.8 | 1.7 | 2.1 | 0% | 0.56 (provider) | 0.87 | Novita 646 |
| gpt-5-nano | 0.05 · 0.40 | 1 (vendor) | 1718.8 | 382.8 | 382.8 | 0.0 | 106.2 | 2.3 | 6.2 | 0% | 0.24 (list_price) | – | openai 1017 |
| bytedance-seed/seed-1.6-flash | 0.07–0.07 · 0.30–0.30 | 1 (fp8) | 1948.0 | 468.9 | 468.9 | 0.0 | 419.3 | 0.6 | 1.0 | 0% | 0.29 (provider) | 1.00 | Seed 991 |
| nvidia/nemotron-3.5-lightning | 0.03–0.05 · 0.12–0.13 | 4 (int4, unknown, bf16) | 2134.0 | 565.2 | 565.2 | 0.0 | 507.1 | 0.5 | 1.1 | 0% | 0.25 (provider) | 1.01 | DeepInfra 810, CoreWeave 156 |
| claude-sonnet-5-5 | 2.00 · 10.00 | 1 (vendor) | 1938.7 | 1531.8 | 1531.8 | 0.0 | 126.3 | 11.0 | 21.0 | 0% | 15.73 (list_price) | – | anthropic 699 |
| claude-haiku-5-5 | 0.10 · 0.50 | 1 (vendor) | 1841.7 | 1953.7 | 1953.7 | 0.0 | 200.4 | 9.7 | 16.2 | 0% | 1.05 (list_price) | – | anthropic 592 |
| tencent/hy-mt2-1.8b | 0.04–0.04 · 0.18–0.18 | 1 (fp8) | 340.3 | 74.5 | 74.5 | 0.0 | 121.0 | 0.4 | 0.5 | 0% | 0.03 (provider) | 1.00 | Tencent 284 |
| tencent/hy-mt2-30b-a3b | 0.07–0.07 · 0.29–0.29 | 1 (fp8) | 344.2 | 71.7 | 71.7 | 0.0 | 67.0 | 0.7 | 0.9 | 0% | 0.05 (provider) | 1.00 | Tencent 281 |
| tencent/hy-mt2-7b | 0.07–0.07 · 0.29–0.29 | 1 (fp8) | 358.2 | 75.6 | 75.6 | 0.0 | 73.2 | 0.7 | 0.8 | 0% | 0.05 (provider) | 1.00 | Tencent 284 |

## Weakest criterion per model

- **gemini-3.8-flash**: Grammar: Clean text untouched (38.8)
- **z-ai/glm-5.2**: Grammar: Exact fix (40.1)
- **gemini-3.5-flash-lite**: Grammar: Exact fix (38.5)
- **deepseek/deepseek-v4.1-flash-1017**: Grammar: Exact fix (40.3)
- **z-ai/glm-5.3**: Grammar: Exact fix (33.0)
- **gemini-3.1-flash-lite**: Grammar: Clean text untouched (19.4)
- **z-ai/glm-5.3-flashx**: Grammar: Exact fix (32.1)
- **deepseek/deepseek-v4.1-flash**: Grammar: Exact fix (33.8)
- **xiaomi/mimo-v2.6-pro**: Grammar: Exact fix (31.0)
- **moonshotai/kimi-k2.6**: Grammar: Exact fix (27.6)
- **gpt-5.4-mini**: Grammar: Exact fix (40.1)
- **tencent/hy4-preview**: Grammar: Exact fix (26.2)
- **qwen/qwen3.7-plus**: Grammar: Exact fix (28.6)
- **deepseek/deepseek-v4-pro**: Grammar: Exact fix (29.9)
- **tencent/hy3**: Grammar: Exact fix (27.6)
- **gemini-2.5-flash-lite**: Grammar: Exact fix (24.4)
- **qwen/qwen3.8-flash**: Grammar: Exact fix (24.3)
- **xiaomi/mimo-v2.6-flash**: Grammar: Exact fix (19.0)
- **bytedance-seed/seed-2-1-turbo**: Grammar: Exact fix (23.2)
- **deepseek/deepseek-v3.2**: Grammar: Exact fix (21.7)
- **deepseek/deepseek-v4-flash**: Grammar: Exact fix (19.5)
- **qwen/qwen3.6-35b-a3b**: Grammar: Exact fix (18.7)
- **meituan/longcat-2.0**: Grammar: Exact fix (17.4)
- **google/gemma-4-31b-it**: Grammar: Exact fix (15.7)
- **qwen/qwen3.7-flash**: Grammar: Exact fix (16.6)
- **meta-llama/llama-4-maverick**: Grammar: Clean text untouched (13.4)
- **qwen/qwen3.8-27b**: Grammar: Exact fix (15.9)
- **bytedance-seed/seed-2.0-mini**: Grammar: Exact fix (12.3)
- **google/gemma-4-26b-a4b-it**: Grammar: Exact fix (10.1)
- **gpt-5.4-nano**: Grammar: Exact fix (7.5)
- **qwen/qwen3-235b-a22b-2507**: Grammar: Exact fix (7.1)
- **stepfun/step-3.7-flash**: Grammar: Exact fix (5.0)
- **gpt-4.1-mini**: Grammar: Exact fix (4.2)
- **gpt-4o-mini**: Grammar: Exact fix (0.7)
- **inclusionai/ling-3.0-flash**: Grammar: Exact fix (3.0)
- **inclusionai/ling-3.1-flash**: Grammar: Exact fix (5.6)
- **gpt-5-nano**: Grammar: Exact fix (1.2)
- **bytedance-seed/seed-1.6-flash**: Grammar: Exact fix (0.9)
- **nvidia/nemotron-3.5-lightning**: Grammar: Exact fix (0.2)
- **claude-sonnet-5-5**: Grammar: Exact fix (27.9)
- **claude-haiku-5-5**: Grammar: Exact fix (14.3)
- **tencent/hy-mt2-1.8b**: Translation: chrF (51.3)
- **tencent/hy-mt2-30b-a3b**: Translation: chrF (62.0)
- **tencent/hy-mt2-7b**: Translation: chrF (58.8)
