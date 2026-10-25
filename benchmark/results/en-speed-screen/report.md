# Benchmark report — en-speed-screen

Generated 2026-10-23 15:53 · judge: claude-session · prompts: grammar@80ff806156c6, translation@8755509b8984, tone@2fe1f73a6ef6, humanize@a51b0964dcf9 · git 104a3b1

Quality = weighted rubric total (0–100, RUBRICS.md). "pending" = outputs whose judged criteria are not scored yet; their quality uses automatic criteria only and will change after judging. Scores on unreviewed Tibetan cases are provisional until native review.

## Overall

| # | Model | Quality | Short | Medium | Long | Judged / pending | Failed | Median s | p90 s | $ / 1k req |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | xiaomi/mimo-v2.6-pro | **94.8** | 98.6 | 94.8 | 90.4 | 0 / 18 | 0 | 1.9 | 3.0 | 0.34 |
| 2 | claude-sonnet-5-5 | **94.3** | 97.2 | 94.8 | 90.4 | 0 / 18 | 0 | 1.9 | 4.7 | 4.06 |
| 3 | deepseek/deepseek-v4.1-flash-1017 | **94.3** | 98.6 | 94.8 | 88.7 | 0 / 18 | 0 | 0.7 | 1.4 | 0.05 |
| 4 | gpt-5.4-mini | **94.0** | 95.8 | 93.7 | 92.1 | 0 / 18 | 0 | 1.4 | 2.6 | 0.89 |
| 5 | inclusionai/ling-3.1-flash | **93.8** | 97.2 | 93.3 | 90.4 | 0 / 18 | 0 | 1.2 | 1.9 | 0.06 |
| 6 | claude-haiku-5-5 | **93.7** | 97.2 | 93.1 | 90.4 | 0 / 18 | 0 | 1.4 | 4.4 | 0.24 |
| 7 | z-ai/glm-5.3 | **93.6** | 97.2 | 94.8 | 87.8 | 0 / 18 | 0 | 1.9 | 2.4 | 0.49 |
| 8 | gpt-4.1-mini | **93.0** | 100.0 | 94.8 | 82.6 | 0 / 18 | 0 | 1.3 | 2.7 | 0.40 |
| 9 | gpt-5.4-nano | **92.6** | 100.0 | 92.3 | 84.1 | 0 / 18 | 0 | 1.2 | 2.4 | 0.25 |
| 10 | z-ai/glm-5.3-flashx | **92.5** | 93.4 | 93.4 | 90.4 | 0 / 18 | 0 | 1.9 | 2.2 | 0.34 |
| 11 | inclusionai/ling-3.0-flash | **92.1** | 98.6 | 90.6 | 86.2 | 0 / 18 | 0 | 1.2 | 1.8 | 0.01 |
| 12 | z-ai/glm-5.2 | **92.1** | 97.2 | 90.6 | 87.8 | 0 / 18 | 0 | 2.5 | 2.8 | 1.28 |
| 13 | bytedance-seed/seed-2.0-mini | **92.1** | 97.2 | 100.0 | 76.5 | 0 / 18 | 0 | 0.7 | 1.0 | 0.11 |
| 14 | meituan/longcat-2.0 | **92.0** | 98.6 | 93.9 | 81.9 | 0 / 18 | 0 | 1.7 | 2.4 | 0.28 |
| 15 | deepseek/deepseek-v4.1-flash | **92.0** | 97.6 | 90.6 | 87.1 | 0 / 18 | 0 | 0.8 | 1.4 | 0.07 |
| 16 | gpt-4o-mini | **91.2** | 96.2 | 92.7 | 83.6 | 0 / 18 | 0 | 1.5 | 2.7 | 0.15 |
| 17 | tencent/hy4-preview | **90.9** | 97.2 | 89.8 | 84.5 | 0 / 18 | 0 | 2.0 | 3.2 | 0.78 |
| 18 | google/gemma-4-26b-a4b-it | **90.6** | 98.6 | 90.6 | 81.0 | 0 / 18 | 0 | 1.0 | 1.5 | 0.14 |
| 19 | gemini-3.8-flash | **90.4** | 98.6 | 88.4 | 82.8 | 0 / 18 | 0 | 3.6 | 5.7 | 1.27 |
| 20 | bytedance-seed/seed-2-1-turbo | **90.2** | 94.4 | 89.8 | 85.6 | 0 / 18 | 0 | 1.5 | 3.0 | 0.62 |
| 21 | gemini-3.1-flash-lite | **90.0** | 93.1 | 95.8 | 79.3 | 0 / 18 | 0 | 1.5 | 2.4 | 0.28 |
| 22 | qwen/qwen3.6-35b-a3b | **90.0** | 97.9 | 89.6 | 80.9 | 0 / 18 | 0 | 0.9 | 1.0 | 0.16 |
| 23 | qwen/qwen3.8-flash | **89.7** | 97.2 | 94.4 | 75.0 | 0 / 18 | 0 | 3.5 | 7.1 | 0.10 |
| 24 | nvidia/nemotron-3.5-lightning | **89.7** | 98.6 | 93.1 | 74.9 | 0 / 18 | 0 | 0.7 | 1.2 | 0.06 |
| 25 | deepseek/deepseek-v4-flash | **89.6** | 98.6 | 90.6 | 77.5 | 0 / 18 | 0 | 0.4 | 1.0 | 0.05 |
| 26 | deepseek/deepseek-v4-pro | **89.2** | 98.6 | 92.4 | 74.2 | 0 / 18 | 0 | 1.5 | 2.3 | 0.32 |
| 27 | google/gemma-4-31b-it | **89.1** | 98.6 | 89.2 | 77.5 | 0 / 18 | 0 | 1.1 | 1.6 | 0.13 |
| 28 | gemini-2.5-flash-lite **(production)** | **89.0** | 98.6 | 90.6 | 75.6 | 0 / 18 | 0 | 1.7 | 3.0 | 0.10 |
| 29 | moonshotai/kimi-k2.6 | **88.8** | 97.2 | 91.8 | 75.1 | 0 / 18 | 0 | 1.1 | 1.3 | 0.94 |
| 30 | stepfun/step-3.7-flash | **88.7** | 93.1 | 89.1 | 82.9 | 0 / 18 | 0 | 2.7 | 3.6 | 1.59 |
| 31 | meta-llama/llama-4-maverick | **87.4** | 97.2 | 88.4 | 74.3 | 0 / 18 | 0 | 0.9 | 1.1 | 0.25 |
| 32 | deepseek/deepseek-v3.2 | **87.2** | 97.2 | 85.4 | 77.5 | 0 / 18 | 0 | 1.3 | 1.8 | 0.20 |
| 33 | qwen/qwen3.7-plus | **86.8** | 94.4 | 88.2 | 75.9 | 0 / 18 | 0 | 1.6 | 1.8 | 0.29 |
| 34 | gemini-3.5-flash-lite | **86.5** | 97.2 | 85.6 | 74.8 | 0 / 18 | 0 | 1.1 | 1.4 | 0.38 |
| 35 | xiaomi/mimo-v2.6-flash | **86.2** | 93.1 | 93.9 | 68.7 | 0 / 17 | 1 | 1.7 | 5.5 | 0.17 |
| 36 | bytedance-seed/seed-1.6-flash | **85.1** | 98.6 | 94.4 | 57.8 | 0 / 17 | 1 | 0.6 | 0.8 | 0.09 |
| 37 | qwen/qwen3-235b-a22b-2507 | **84.8** | 91.7 | 87.1 | 73.8 | 0 / 18 | 0 | 0.9 | 1.4 | 0.14 |
| 38 | qwen/qwen3.8-27b | **84.2** | 97.2 | 78.1 | 75.8 | 0 / 17 | 1 | 0.7 | 1.3 | 0.35 |
| 39 | qwen/qwen3.7-flash | **82.3** | 92.4 | 77.1 | 76.7 | 0 / 17 | 1 | 0.5 | 0.7 | 0.03 |
| 40 | gpt-5-nano | **81.5** | 80.6 | 80.8 | 83.5 | 0 / 18 | 0 | 2.6 | 3.8 | 0.07 |
| 41 | gpt-4.1-nano | **81.4** | 87.8 | 90.6 | 62.5 | 0 / 17 | 1 | 1.1 | 2.0 | 0.10 |
| 42 | tencent/hy3 | **79.0** | 91.0 | 72.5 | 72.5 | 0 / 16 | 2 | 1.6 | 1.9 | 0.12 |

## grammar-en

| Model | Quality | G1 exact fix | G2 error recall | G3 error precision | G5 meaning preserved | G6 language lock & orthography | G7 minimal edit | G8 explanation | G4 clean control untouched | Failed |
|---|---|---|---|---|---|---|---|---|---|---|
| tencent/hy3 | **93.7** | 80.0 | 100.0 | 100.0 | pending | 100.0 | 99.8 | pending | FPR 100% | 0 |
| bytedance-seed/seed-2.0-mini | **92.1** | 80.0 | 93.4 | 100.0 | pending | 100.0 | 100.0 | pending | FPR 0% | 0 |
| bytedance-seed/seed-1.6-flash | **90.4** | 80.0 | 86.6 | 100.0 | pending | 100.0 | 99.8 | pending | FPR 0% | 0 |
| deepseek/deepseek-v4-pro | **90.4** | 80.0 | 86.6 | 100.0 | pending | 100.0 | 99.8 | pending | FPR 100% | 0 |
| gemini-3.1-flash-lite | **90.4** | 80.0 | 86.6 | 100.0 | pending | 100.0 | 99.8 | pending | FPR 100% | 0 |
| qwen/qwen3.8-flash | **90.4** | 80.0 | 86.6 | 100.0 | pending | 100.0 | 99.8 | pending | FPR 100% | 0 |
| xiaomi/mimo-v2.6-pro | **85.8** | 60.0 | 93.4 | 100.0 | pending | 100.0 | 99.8 | pending | FPR 100% | 0 |
| gpt-5.4-mini | **85.8** | 60.0 | 93.4 | 100.0 | pending | 100.0 | 99.6 | pending | FPR 100% | 0 |
| bytedance-seed/seed-2-1-turbo | **84.8** | 60.0 | 89.4 | 100.0 | pending | 100.0 | 99.6 | pending | FPR 0% | 0 |
| claude-sonnet-5-5 | **84.1** | 60.0 | 86.6 | 100.0 | pending | 100.0 | 99.6 | pending | FPR 0% | 0 |
| deepseek/deepseek-v3.2 | **84.1** | 60.0 | 86.6 | 100.0 | pending | 100.0 | 99.6 | pending | FPR 100% | 0 |
| deepseek/deepseek-v4-flash | **84.1** | 60.0 | 86.6 | 100.0 | pending | 100.0 | 99.6 | pending | FPR 0% | 0 |
| deepseek/deepseek-v4.1-flash | **84.1** | 60.0 | 86.6 | 100.0 | pending | 100.0 | 99.6 | pending | FPR 0% | 0 |
| deepseek/deepseek-v4.1-flash-1017 | **84.1** | 60.0 | 86.6 | 100.0 | pending | 100.0 | 99.6 | pending | FPR 0% | 0 |
| gemini-2.5-flash-lite | **84.1** | 60.0 | 86.6 | 100.0 | pending | 100.0 | 99.6 | pending | FPR 100% | 0 |
| google/gemma-4-26b-a4b-it | **84.1** | 60.0 | 86.6 | 100.0 | pending | 100.0 | 99.6 | pending | FPR 100% | 0 |
| google/gemma-4-31b-it | **84.1** | 60.0 | 86.6 | 100.0 | pending | 100.0 | 99.6 | pending | FPR 100% | 0 |
| gpt-4.1-mini | **84.1** | 60.0 | 86.6 | 100.0 | pending | 100.0 | 99.6 | pending | FPR 100% | 0 |
| gpt-4o-mini | **84.1** | 60.0 | 86.6 | 100.0 | pending | 100.0 | 99.6 | pending | FPR 100% | 0 |
| inclusionai/ling-3.0-flash | **84.1** | 60.0 | 86.6 | 100.0 | pending | 100.0 | 99.6 | pending | FPR 0% | 0 |
| qwen/qwen3-235b-a22b-2507 | **84.1** | 60.0 | 86.6 | 100.0 | pending | 100.0 | 99.6 | pending | FPR 100% | 0 |
| qwen/qwen3.6-35b-a3b | **84.1** | 60.0 | 86.6 | 100.0 | pending | 100.0 | 99.6 | pending | FPR 100% | 0 |
| qwen/qwen3.7-flash | **84.1** | 60.0 | 86.6 | 100.0 | pending | 100.0 | 99.6 | pending | FPR 0% | 0 |
| qwen/qwen3.7-plus | **84.1** | 60.0 | 86.6 | 100.0 | pending | 100.0 | 99.6 | pending | FPR 100% | 0 |
| z-ai/glm-5.2 | **84.1** | 60.0 | 86.6 | 100.0 | pending | 100.0 | 99.6 | pending | FPR 100% | 0 |
| z-ai/glm-5.3 | **84.1** | 60.0 | 86.6 | 100.0 | pending | 100.0 | 99.6 | pending | FPR 0% | 0 |
| z-ai/glm-5.3-flashx | **84.1** | 60.0 | 86.6 | 100.0 | pending | 100.0 | 99.6 | pending | FPR 0% | 0 |
| gpt-4.1-nano | **84.1** | 60.0 | 86.6 | 100.0 | pending | 100.0 | 99.4 | pending | FPR 100% | 0 |
| qwen/qwen3.8-27b | **84.1** | 60.0 | 86.6 | 100.0 | pending | 100.0 | 99.4 | pending | FPR 100% | 0 |
| gemini-3.5-flash-lite | **83.1** | 60.0 | 82.6 | 100.0 | pending | 100.0 | 99.6 | pending | FPR 100% | 0 |
| meta-llama/llama-4-maverick | **83.1** | 60.0 | 82.6 | 100.0 | pending | 100.0 | 99.6 | pending | FPR 100% | 0 |
| tencent/hy4-preview | **83.1** | 60.0 | 82.6 | 100.0 | pending | 100.0 | 99.6 | pending | FPR 100% | 0 |
| xiaomi/mimo-v2.6-flash | **83.1** | 60.0 | 82.6 | 100.0 | pending | 100.0 | 99.6 | pending | FPR 100% | 0 |
| gemini-3.8-flash | **83.1** | 60.0 | 82.6 | 100.0 | pending | 100.0 | 99.4 | pending | FPR 0% | 0 |
| meituan/longcat-2.0 | **83.1** | 60.0 | 82.6 | 100.0 | pending | 100.0 | 99.4 | pending | FPR 100% | 0 |
| moonshotai/kimi-k2.6 | **83.1** | 60.0 | 82.6 | 100.0 | pending | 100.0 | 99.4 | pending | FPR 0% | 0 |
| gpt-5-nano | **82.3** | 60.0 | 82.6 | 96.0 | pending | 100.0 | 99.4 | pending | FPR 100% | 0 |
| inclusionai/ling-3.1-flash | **82.3** | 60.0 | 82.6 | 96.0 | pending | 100.0 | 99.4 | pending | FPR 100% | 0 |
| stepfun/step-3.7-flash | **82.3** | 60.0 | 82.6 | 96.0 | pending | 100.0 | 99.4 | pending | FPR 100% | 0 |
| claude-haiku-5-5 | **82.1** | 60.0 | 78.6 | 100.0 | pending | 100.0 | 99.4 | pending | FPR 0% | 0 |
| gpt-5.4-nano | **80.4** | 60.0 | 82.6 | 86.0 | pending | 100.0 | 99.2 | pending | FPR 100% | 0 |
| nvidia/nemotron-3.5-lightning | **80.4** | 60.0 | 72.0 | 100.0 | pending | 100.0 | 99.4 | pending | FPR 0% | 0 |

## humanize-en

| Model | Quality | H1 naturalness | H2 pattern removal | H3 meaning & facts | H4 preservation | H5 voice match | H6 language lock | H7 length discipline | Failed |
|---|---|---|---|---|---|---|---|---|---|
| claude-haiku-5-5 | **100.0** | pending | 100.0 | pending | 100.0 | pending | 100.0 | 100.0 | 0 |
| claude-sonnet-5-5 | **100.0** | pending | 100.0 | pending | 100.0 | pending | 100.0 | 100.0 | 0 |
| deepseek/deepseek-v4.1-flash-1017 | **100.0** | pending | 100.0 | pending | 100.0 | pending | 100.0 | 100.0 | 0 |
| gemini-2.5-flash-lite | **100.0** | pending | 100.0 | pending | 100.0 | pending | 100.0 | 100.0 | 0 |
| google/gemma-4-26b-a4b-it | **100.0** | pending | 100.0 | pending | 100.0 | pending | 100.0 | 100.0 | 0 |
| google/gemma-4-31b-it | **100.0** | pending | 100.0 | pending | 100.0 | pending | 100.0 | 100.0 | 0 |
| inclusionai/ling-3.1-flash | **100.0** | pending | 100.0 | pending | 100.0 | pending | 100.0 | 100.0 | 0 |
| xiaomi/mimo-v2.6-pro | **100.0** | pending | 100.0 | pending | 100.0 | pending | 100.0 | 100.0 | 0 |
| gemini-3.8-flash | **99.3** | pending | 100.0 | pending | 97.2 | pending | 100.0 | 100.0 | 0 |
| inclusionai/ling-3.0-flash | **99.3** | pending | 100.0 | pending | 97.2 | pending | 100.0 | 100.0 | 0 |
| tencent/hy4-preview | **99.3** | pending | 100.0 | pending | 97.2 | pending | 100.0 | 100.0 | 0 |
| z-ai/glm-5.2 | **99.3** | pending | 100.0 | pending | 97.2 | pending | 100.0 | 100.0 | 0 |
| z-ai/glm-5.3 | **99.3** | pending | 100.0 | pending | 97.2 | pending | 100.0 | 100.0 | 0 |
| deepseek/deepseek-v4.1-flash | **99.0** | pending | 100.0 | pending | 100.0 | pending | 100.0 | 91.7 | 0 |
| gpt-5.4-nano | **99.0** | pending | 100.0 | pending | 100.0 | pending | 100.0 | 91.7 | 0 |
| deepseek/deepseek-v4-flash | **98.6** | pending | 100.0 | pending | 94.5 | pending | 100.0 | 100.0 | 0 |
| bytedance-seed/seed-2.0-mini | **97.9** | pending | 95.8 | pending | 100.0 | pending | 100.0 | 100.0 | 0 |
| meituan/longcat-2.0 | **97.9** | pending | 95.8 | pending | 100.0 | pending | 100.0 | 100.0 | 0 |
| meta-llama/llama-4-maverick | **97.9** | pending | 95.8 | pending | 100.0 | pending | 100.0 | 100.0 | 0 |
| qwen/qwen3.8-flash | **97.9** | pending | 100.0 | pending | 91.7 | pending | 100.0 | 100.0 | 0 |
| gpt-4.1-mini | **97.2** | pending | 95.8 | pending | 97.2 | pending | 100.0 | 100.0 | 0 |
| qwen/qwen3.8-27b | **97.2** | pending | 95.8 | pending | 97.2 | pending | 100.0 | 100.0 | 0 |
| gpt-4o-mini | **96.9** | pending | 100.0 | pending | 100.0 | pending | 100.0 | 75.0 | 0 |
| nvidia/nemotron-3.5-lightning | **96.5** | pending | 95.8 | pending | 94.5 | pending | 100.0 | 100.0 | 0 |
| xiaomi/mimo-v2.6-flash | **95.8** | pending | 100.0 | pending | 83.3 | pending | 100.0 | 100.0 | 0 |
| qwen/qwen3.6-35b-a3b | **95.5** | pending | 100.0 | pending | 94.5 | pending | 100.0 | 75.0 | 0 |
| bytedance-seed/seed-1.6-flash | **95.1** | pending | 91.7 | pending | 97.2 | pending | 100.0 | 100.0 | 0 |
| deepseek/deepseek-v4-pro | **95.1** | pending | 95.8 | pending | 97.2 | pending | 100.0 | 83.3 | 0 |
| gemini-3.1-flash-lite | **95.1** | pending | 100.0 | pending | 80.5 | pending | 100.0 | 100.0 | 0 |
| moonshotai/kimi-k2.6 | **95.1** | pending | 95.8 | pending | 97.2 | pending | 100.0 | 83.3 | 0 |
| gpt-5.4-mini | **94.8** | pending | 100.0 | pending | 83.3 | pending | 100.0 | 91.7 | 0 |
| stepfun/step-3.7-flash | **94.8** | pending | 100.0 | pending | 83.3 | pending | 100.0 | 91.7 | 0 |
| z-ai/glm-5.3-flashx | **94.8** | pending | 100.0 | pending | 83.3 | pending | 100.0 | 91.7 | 0 |
| gemini-3.5-flash-lite | **94.5** | pending | 100.0 | pending | 77.8 | pending | 100.0 | 100.0 | 0 |
| bytedance-seed/seed-2-1-turbo | **94.1** | pending | 100.0 | pending | 80.5 | pending | 100.0 | 91.7 | 0 |
| deepseek/deepseek-v3.2 | **93.4** | pending | 100.0 | pending | 77.7 | pending | 100.0 | 91.7 | 0 |
| tencent/hy3 | **93.0** | pending | 100.0 | pending | 80.5 | pending | 100.0 | 83.3 | 0 |
| qwen/qwen3.7-plus | **92.7** | pending | 100.0 | pending | 75.0 | pending | 100.0 | 91.7 | 0 |
| qwen/qwen3.7-flash | **90.6** | pending | 100.0 | pending | 75.0 | pending | 100.0 | 75.0 | 0 |
| gpt-4.1-nano | **87.8** | pending | 79.2 | pending | 97.2 | pending | 100.0 | 91.7 | 0 |
| qwen/qwen3-235b-a22b-2507 | **85.1** | pending | 95.8 | pending | 77.8 | pending | 100.0 | 41.7 | 0 |
| gpt-5-nano | **72.9** | pending | 45.8 | pending | 100.0 | pending | 100.0 | 100.0 | 0 |

## tone-en

| Model | Quality | N1 tone match | N2 meaning preserved | N3 preservation | N4 fluency | N5 language lock | N6 length fit | Failed |
|---|---|---|---|---|---|---|---|---|
| gpt-5.4-mini | **100.0** | pending | pending | 100.0 | pending | 100.0 | 100.0 | 0 |
| claude-haiku-5-5 | **97.2** | pending | pending | 100.0 | pending | 100.0 | 83.3 | 0 |
| claude-sonnet-5-5 | **97.2** | pending | pending | 100.0 | pending | 100.0 | 83.3 | 0 |
| inclusionai/ling-3.1-flash | **97.2** | pending | pending | 100.0 | pending | 100.0 | 83.3 | 0 |
| z-ai/glm-5.3-flashx | **97.2** | pending | pending | 100.0 | pending | 100.0 | 83.3 | 0 |
| xiaomi/mimo-v2.6-pro | **97.2** | pending | pending | 97.2 | pending | 100.0 | 91.7 | 0 |
| deepseek/deepseek-v4.1-flash-1017 | **97.2** | pending | pending | 97.2 | pending | 100.0 | 91.7 | 0 |
| gpt-4.1-mini | **96.3** | pending | pending | 92.7 | pending | 100.0 | 100.0 | 0 |
| gpt-5.4-nano | **96.3** | pending | pending | 92.7 | pending | 100.0 | 100.0 | 0 |
| z-ai/glm-5.3 | **95.8** | pending | pending | 97.2 | pending | 100.0 | 83.3 | 0 |
| meituan/longcat-2.0 | **93.6** | pending | pending | 90.0 | pending | 100.0 | 91.7 | 0 |
| deepseek/deepseek-v4.1-flash | **91.7** | pending | pending | 86.2 | pending | 100.0 | 91.7 | 0 |
| inclusionai/ling-3.0-flash | **91.7** | pending | pending | 86.2 | pending | 100.0 | 91.7 | 0 |
| z-ai/glm-5.2 | **91.6** | pending | pending | 88.8 | pending | 100.0 | 83.3 | 0 |
| gpt-4o-mini | **91.6** | pending | pending | 88.7 | pending | 100.0 | 83.3 | 0 |
| bytedance-seed/seed-2-1-turbo | **90.8** | pending | pending | 84.3 | pending | 100.0 | 91.7 | 0 |
| nvidia/nemotron-3.5-lightning | **90.5** | pending | pending | 83.8 | pending | 100.0 | 91.7 | 0 |
| gpt-5-nano | **89.4** | pending | pending | 84.3 | pending | 100.0 | 83.3 | 0 |
| qwen/qwen3.6-35b-a3b | **89.3** | pending | pending | 78.7 | pending | 100.0 | 100.0 | 0 |
| tencent/hy4-preview | **88.9** | pending | pending | 83.3 | pending | 100.0 | 83.3 | 0 |
| stepfun/step-3.7-flash | **87.9** | pending | pending | 81.3 | pending | 100.0 | 83.3 | 0 |
| gemini-3.8-flash | **87.5** | pending | pending | 80.5 | pending | 100.0 | 83.3 | 0 |
| moonshotai/kimi-k2.6 | **87.3** | pending | pending | 82.8 | pending | 100.0 | 75.0 | 0 |
| google/gemma-4-26b-a4b-it | **86.6** | pending | pending | 76.0 | pending | 100.0 | 91.7 | 0 |
| bytedance-seed/seed-2.0-mini | **86.3** | pending | pending | 78.2 | pending | 100.0 | 83.3 | 0 |
| deepseek/deepseek-v4-flash | **85.1** | pending | pending | 73.0 | pending | 100.0 | 91.7 | 0 |
| qwen/qwen3-235b-a22b-2507 | **85.1** | pending | pending | 73.0 | pending | 100.0 | 91.7 | 0 |
| gemini-3.1-flash-lite | **84.5** | pending | pending | 77.3 | pending | 100.0 | 75.0 | 0 |
| deepseek/deepseek-v3.2 | **83.7** | pending | pending | 73.0 | pending | 100.0 | 83.3 | 0 |
| qwen/qwen3.7-plus | **83.1** | pending | pending | 74.5 | pending | 100.0 | 75.0 | 0 |
| deepseek/deepseek-v4-pro | **82.4** | pending | pending | 70.3 | pending | 100.0 | 83.3 | 0 |
| google/gemma-4-31b-it | **82.3** | pending | pending | 73.0 | pending | 100.0 | 75.0 | 0 |
| gemini-2.5-flash-lite | **82.1** | pending | pending | 69.8 | pending | 100.0 | 83.3 | 0 |
| gemini-3.5-flash-lite | **81.4** | pending | pending | 71.2 | pending | 100.0 | 75.0 | 0 |
| qwen/qwen3.8-flash | **80.9** | pending | pending | 73.0 | pending | 100.0 | 66.7 | 0 |
| meta-llama/llama-4-maverick | **80.4** | pending | pending | 71.8 | pending | 100.0 | 66.7 | 0 |
| xiaomi/mimo-v2.6-flash | **79.1** | pending | pending | 96.6 | pending | 100.0 | 80.0 | 1 |
| gpt-4.1-nano | **72.6** | pending | pending | 81.0 | pending | 100.0 | 80.0 | 1 |
| qwen/qwen3.7-flash | **72.6** | pending | pending | 77.6 | pending | 100.0 | 90.0 | 1 |
| qwen/qwen3.8-27b | **71.2** | pending | pending | 77.6 | pending | 100.0 | 80.0 | 1 |
| bytedance-seed/seed-1.6-flash | **70.8** | pending | pending | 76.6 | pending | 100.0 | 80.0 | 1 |
| tencent/hy3 | **52.8** | pending | pending | 75.0 | pending | 100.0 | 50.0 | 2 |

Flags: xiaomi/mimo-v2.6-flash: format_failure×1; gpt-4.1-nano: format_failure×1; qwen/qwen3.7-flash: format_failure×1; qwen/qwen3.8-27b: format_failure×1; bytedance-seed/seed-1.6-flash: format_failure×1; tencent/hy3: format_failure×2

## Speed and cost: listed vs measured

Listed = the price the host publishes (OpenRouter: cheapest / median across its hosts; vendors: models.json). Measured = what this run saw. Latency is the full response time (the app does not stream). "Billed ÷ list" > 1 means a request cost more than the list price predicts, e.g. hidden reasoning tokens or a pricier host.

Tokens are averages per request. Output total = answer + reasoning; both are billed at the output rate. "$ on reasoning" is the share of the bill spent on reasoning tokens.

| Model | Listed $/1M in · out | Hosts (quant.) | Avg in | Output total | Answer | Reasoning | $ on reasoning | Median out tok/s | Median s | p90 s | Retried | $ / 1k req | Billed ÷ list | Served by |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| xiaomi/mimo-v2.6-pro | 0.39–0.43 · 0.78–0.87 | 5 (fp8, bf16, unknown) | 696.4 | 90.2 | 90.2 | 0.0 | – | 24.9 | 1.9 | 3.0 | 0% | 0.34 (provider) | 0.90 | Xiaomi 18 |
| claude-sonnet-5-5 | 2.00 · 10.00 | 1 (vendor) | 1084.6 | 188.6 | 188.6 | 0.0 | – | 45.6 | 1.9 | 4.7 | 0% | 4.06 (list_price) | – | anthropic 18 |
| deepseek/deepseek-v4.1-flash-1017 | 0.02–0.17 · 0.15–0.66 | 33 (fp8, fp4, unknown, mxfp4) | 680.7 | 84.7 | 84.7 | 0.0 | – | 57.5 | 0.7 | 1.4 | 0% | 0.05 (provider) | 0.56 | DeepInfra 18 |
| gpt-5.4-mini | 0.75 · 4.50 | 1 (vendor) | 688.1 | 83.9 | 83.9 | 0.0 | – | 34.7 | 1.4 | 2.6 | 6% | 0.89 (list_price) | – | openai 18 |
| inclusionai/ling-3.1-flash | 0.07–0.07 · 0.23–0.23 | 2 (fp4, unknown) | 761.7 | 110.9 | 110.9 | 0.0 | – | 56.4 | 1.2 | 1.9 | 0% | 0.06 (provider) | 0.77 | Novita 18 |
| claude-haiku-5-5 | 0.10 · 0.50 | 1 (vendor) | 1084.6 | 270.1 | 270.1 | 0.0 | – | 71.6 | 1.4 | 4.4 | 0% | 0.24 (list_price) | – | anthropic 18 |
| z-ai/glm-5.3 | 0.08–1.20 · 1.40–4.40 | 48 (fp4, unknown, fp8, nvfp4) | 685.7 | 92.0 | 88.9 | 3.1 | – | 29.5 | 1.9 | 2.4 | 0% | 0.49 (provider) | 0.71 | SiliconFlow 18 |
| gpt-4.1-mini | 0.40 · 1.60 | 1 (vendor) | 689.1 | 79.7 | 79.7 | 0.0 | – | 39.5 | 1.3 | 2.7 | 0% | 0.40 (list_price) | – | openai 18 |
| gpt-5.4-nano | 0.20 · 1.25 | 1 (vendor) | 688.1 | 89.6 | 89.6 | 0.0 | – | 44.1 | 1.2 | 2.4 | 0% | 0.25 (list_price) | – | openai 18 |
| z-ai/glm-5.3-flashx | 0.37–0.37 · 1.25–1.25 | 1 (fp8) | 685.7 | 90.0 | 83.7 | 6.3 | – | 23.7 | 1.9 | 2.2 | 0% | 0.34 (provider) | 0.93 | Z.AI 18 |
| inclusionai/ling-3.0-flash | 0.02–0.02 · 0.06–0.06 | 2 (unknown, bf16) | 761.7 | 87.1 | 87.1 | 0.0 | – | 31.8 | 1.2 | 1.8 | 0% | 0.01 (provider) | 0.24 | Novita 18 |
| z-ai/glm-5.2 | 0.03–0.97 · 1.44–4.40 | 35 (fp4, fp8, unknown, nvfp4) | 679.7 | 93.9 | 93.9 | 0.0 | – | 19.4 | 2.5 | 2.8 | 0% | 1.28 (provider) | 0.94 | Z.AI 18 |
| bytedance-seed/seed-2.0-mini | 0.10–0.10 · 0.40–0.40 | 1 (fp8) | 761.4 | 89.3 | 89.3 | 0.0 | – | 69.7 | 0.7 | 1.0 | 0% | 0.11 (provider) | 1.00 | Seed 18 |
| meituan/longcat-2.0 | 0.30–0.30 · 1.20–1.20 | 1 (fp8) | 716.6 | 85.1 | 85.1 | 0.0 | – | 26.8 | 1.7 | 2.4 | 0% | 0.28 (provider) | 0.87 | AtlasCloud 18 |
| deepseek/deepseek-v4.1-flash | 0.02–0.20 · 0.18–0.78 | 40 (fp8, fp4, unknown, mxfp4) | 680.7 | 81.5 | 81.5 | 0.0 | – | 59.0 | 0.8 | 1.4 | 0% | 0.07 (provider) | 0.52 | DeepInfra 18 |
| gpt-4o-mini | 0.15 · 0.60 | 1 (vendor) | 689.1 | 84.2 | 84.2 | 0.0 | – | 32.6 | 1.5 | 2.7 | 0% | 0.15 (list_price) | – | openai 18 |
| tencent/hy4-preview | 0.83–0.83 · 2.50–2.50 | 5 (unknown, fp4, fp8) | 716.8 | 79.2 | 79.2 | 0.0 | – | 24.0 | 2.0 | 3.2 | 0% | 0.78 (provider) | 1.09 | Tencent 18 |
| google/gemma-4-26b-a4b-it | 0.04–0.10 · 0.22–0.33 | 13 (unknown, bf16, fp8) | 697.1 | 83.4 | 83.4 | 0.0 | – | 59.4 | 1.0 | 1.5 | 11% | 0.14 (provider) | 0.91 | Google 14, CoreWeave 4 |
| gemini-3.8-flash | 0.82 · 4.13 | 1 (vendor) | 680.1 | 172.7 | 82.3 | 90.4 | – | 37.3 | 3.6 | 5.7 | 0% | 1.27 (list_price) | – | google 18 |
| bytedance-seed/seed-2-1-turbo | 0.50–0.50 · 2.50–2.50 | 1 (fp8) | 761.4 | 97.4 | 97.4 | 0.0 | – | 40.0 | 1.5 | 3.0 | 0% | 0.62 (provider) | 1.00 | Seed 18 |
| gemini-3.1-flash-lite | 0.25 · 1.50 | 1 (vendor) | 680.1 | 76.1 | 76.1 | 0.0 | – | 45.0 | 1.5 | 2.4 | 0% | 0.28 (list_price) | – | google 18 |
| qwen/qwen3.6-35b-a3b | 0.05–0.10 · 0.70–1.00 | 10 (fp4, fp8, unknown) | 726.4 | 86.7 | 86.7 | 0.0 | – | 49.8 | 0.9 | 1.0 | 0% | 0.16 (provider) | 0.79 | Parasail 18 |
| qwen/qwen3.8-flash | 0.15–0.15 · 0.47–0.47 | 2 (unknown) | 726.4 | 82.4 | 82.4 | 0.0 | – | 19.1 | 3.5 | 7.1 | 0% | 0.10 (provider) | 0.68 | Alibaba 18 |
| nvidia/nemotron-3.5-lightning | 0.03–0.05 · 0.12–0.13 | 4 (int4, unknown, bf16) | 747.6 | 78.3 | 78.3 | 0.0 | – | 113.2 | 0.7 | 1.2 | 0% | 0.06 (provider) | 1.05 | DeepInfra 12, CoreWeave 6 |
| deepseek/deepseek-v4-flash | 0.05–0.13 · 0.10–0.28 | 15 (fp4, fp8, unknown, mxfp4) | 679.7 | 75.7 | 75.7 | 0.0 | – | 88.9 | 0.4 | 1.0 | 0% | 0.05 (provider) | 0.71 | DeepInfra 18 |
| deepseek/deepseek-v4-pro | 0.89–1.30 · 1.50–2.60 | 15 (fp8, fp4, unknown) | 679.7 | 87.3 | 87.3 | 0.0 | – | 35.3 | 1.5 | 2.3 | 0% | 0.32 (provider) | 1.80 | StreamLake 17, Baidu 1 |
| google/gemma-4-31b-it | 0.10–0.14 · 0.32–0.40 | 16 (fp4, unknown, bf16, fp8) | 697.1 | 82.4 | 82.4 | 0.0 | – | 36.5 | 1.1 | 1.6 | 0% | 0.13 (provider) | 0.97 | Parasail 18 |
| gemini-2.5-flash-lite | 0.10 · 0.40 | 1 (vendor) | 680.1 | 83.5 | 83.5 | 0.0 | – | 30.9 | 1.7 | 3.0 | 0% | 0.10 (list_price) | – | google 18 |
| moonshotai/kimi-k2.6 | 0.45–0.75 · 1.89–3.50 | 17 (fp4, int4, unknown, fp8, bf16) | 679.0 | 84.1 | 83.1 | 1.0 | – | 48.0 | 1.1 | 1.3 | 0% | 0.94 (provider) | 0.95 | Moonshot AI 18 |
| stepfun/step-3.7-flash | 0.20–0.20 · 1.15–1.15 | 2 (fp8) | 697.7 | 1286.9 | 1286.9 | 0.0 | – | 447.9 | 2.7 | 3.6 | 0% | 1.59 (provider) | 0.98 | StepFun 18 |
| meta-llama/llama-4-maverick | 0.19–0.35 · 0.65–1.00 | 3 (unknown, fp8) | 680.7 | 79.4 | 79.4 | 0.0 | – | 51.6 | 0.9 | 1.1 | 0% | 0.25 (provider) | 0.99 | Parasail 18 |
| deepseek/deepseek-v3.2 | 0.21–0.28 · 0.31–0.80 | 12 (fp8, fp4, unknown) | 679.7 | 84.6 | 84.6 | 0.0 | – | 41.0 | 1.3 | 1.8 | 0% | 0.20 (provider) | 0.87 | Baidu 18 |
| qwen/qwen3.7-plus | 0.32–0.32 · 1.28–1.28 | 2 (unknown) | 726.4 | 71.4 | 71.4 | 0.0 | – | 28.0 | 1.6 | 1.8 | 0% | 0.29 (provider) | 0.89 | Alibaba 18 |
| gemini-3.5-flash-lite | 0.30 · 2.50 | 1 (vendor) | 680.1 | 72.1 | 72.1 | 0.0 | – | 39.9 | 1.1 | 1.4 | 0% | 0.38 (list_price) | – | google 18 |
| xiaomi/mimo-v2.6-flash | 0.10–0.13 · 0.24–0.28 | 10 (fp8, fp4, bf16, mxfp4, unknown) | 692.5 | 70.9 | 70.9 | 0.0 | – | 22.7 | 1.7 | 5.5 | 0% | 0.17 (provider) | 0.94 | Xiaomi 16, DeepInfra 1 |
| bytedance-seed/seed-1.6-flash | 0.07–0.07 · 0.30–0.30 | 1 (fp8) | 739.1 | 75.5 | 75.5 | 0.0 | – | 82.5 | 0.6 | 0.8 | 0% | 0.09 (provider) | 1.00 | Seed 17 |
| qwen/qwen3-235b-a22b-2507 | 0.09–0.14 · 0.35–0.75 | 6 (fp8, unknown) | 696.4 | 92.0 | 92.0 | 0.0 | – | 59.5 | 0.9 | 1.4 | 0% | 0.14 (provider) | 0.84 | Parasail 18 |
| qwen/qwen3.8-27b | 0.02–0.20 · 0.50–2.30 | 21 (fp4, fp8, unknown, bf16, fp16) | 739.4 | 89.5 | 89.5 | 0.0 | – | 60.5 | 0.7 | 1.3 | 0% | 0.35 (provider) | 1.29 | DeepInfra 11, Alibaba 6 |
| qwen/qwen3.7-flash | 0.03–0.03 · 0.13–0.13 | 2 (unknown) | 739.4 | 81.4 | 81.4 | 0.0 | – | 98.3 | 0.5 | 0.7 | 0% | 0.03 (provider) | 1.00 | Alibaba 17 |
| gpt-5-nano | 0.05 · 0.40 | 1 (vendor) | 688.1 | 94.6 | 94.6 | 0.0 | – | 35.2 | 2.6 | 3.8 | 0% | 0.07 (list_price) | – | openai 18 |
| gpt-4.1-nano | 0.10 · 0.40 | 1 (vendor) | 691.3 | 78.5 | 78.5 | 0.0 | – | 50.3 | 1.1 | 2.0 | 0% | 0.10 (list_price) | – | openai 17 |
| tencent/hy3 | 0.13–0.14 · 0.53–0.58 | 5 (fp8, unknown, bf16) | 705.3 | 68.8 | 68.8 | 0.0 | – | 29.4 | 1.6 | 1.9 | 0% | 0.12 (provider) | 1.50 | Tencent 16 |

## Weakest criterion per model

- **xiaomi/mimo-v2.6-pro**: G4 clean control untouched (0.0)
- **claude-sonnet-5-5**: G1 exact fix (60.0)
- **deepseek/deepseek-v4.1-flash-1017**: G1 exact fix (60.0)
- **gpt-5.4-mini**: G4 clean control untouched (0.0)
- **inclusionai/ling-3.1-flash**: G4 clean control untouched (0.0)
- **claude-haiku-5-5**: G1 exact fix (60.0)
- **z-ai/glm-5.3**: G1 exact fix (60.0)
- **gpt-4.1-mini**: G4 clean control untouched (0.0)
- **gpt-5.4-nano**: G4 clean control untouched (0.0)
- **z-ai/glm-5.3-flashx**: G1 exact fix (60.0)
- **inclusionai/ling-3.0-flash**: G1 exact fix (60.0)
- **z-ai/glm-5.2**: G4 clean control untouched (0.0)
- **bytedance-seed/seed-2.0-mini**: N3 preservation (78.2)
- **meituan/longcat-2.0**: G4 clean control untouched (0.0)
- **deepseek/deepseek-v4.1-flash**: G1 exact fix (60.0)
- **gpt-4o-mini**: G4 clean control untouched (0.0)
- **tencent/hy4-preview**: G4 clean control untouched (0.0)
- **google/gemma-4-26b-a4b-it**: G4 clean control untouched (0.0)
- **gemini-3.8-flash**: G1 exact fix (60.0)
- **bytedance-seed/seed-2-1-turbo**: G1 exact fix (60.0)
- **gemini-3.1-flash-lite**: G4 clean control untouched (0.0)
- **qwen/qwen3.6-35b-a3b**: G4 clean control untouched (0.0)
- **qwen/qwen3.8-flash**: G4 clean control untouched (0.0)
- **nvidia/nemotron-3.5-lightning**: G1 exact fix (60.0)
- **deepseek/deepseek-v4-flash**: G1 exact fix (60.0)
- **deepseek/deepseek-v4-pro**: G4 clean control untouched (0.0)
- **google/gemma-4-31b-it**: G4 clean control untouched (0.0)
- **gemini-2.5-flash-lite**: G4 clean control untouched (0.0)
- **moonshotai/kimi-k2.6**: G1 exact fix (60.0)
- **stepfun/step-3.7-flash**: G4 clean control untouched (0.0)
- **meta-llama/llama-4-maverick**: G4 clean control untouched (0.0)
- **deepseek/deepseek-v3.2**: G4 clean control untouched (0.0)
- **qwen/qwen3.7-plus**: G4 clean control untouched (0.0)
- **gemini-3.5-flash-lite**: G4 clean control untouched (0.0)
- **xiaomi/mimo-v2.6-flash**: G4 clean control untouched (0.0)
- **bytedance-seed/seed-1.6-flash**: N3 preservation (76.6)
- **qwen/qwen3-235b-a22b-2507**: G4 clean control untouched (0.0)
- **qwen/qwen3.8-27b**: G4 clean control untouched (0.0)
- **qwen/qwen3.7-flash**: G1 exact fix (60.0)
- **gpt-5-nano**: G4 clean control untouched (0.0)
- **gpt-4.1-nano**: G4 clean control untouched (0.0)
- **tencent/hy3**: G4 clean control untouched (0.0)
