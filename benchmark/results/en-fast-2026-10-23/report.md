# Benchmark report — en-fast-2026-10-23

Generated 2026-10-24 01:11 · judge: claude-session · prompts: grammar@80ff806156c6, translation@8755509b8984, tone@2fe1f73a6ef6, humanize@a51b0964dcf9 · git 104a3b1

Three scores per answer, all 0–100: **Auto** (the computer's checks), **Judge** (Claude reading the answer against JUDGE_GUIDE.md) and **Combined** = 70% Judge + 30% Auto. Failed or unparsable answers score 0 on all three; a wrong-language answer is capped at 20. Rankings use Combined. Overall = the three tasks averaged equally. Scores on unreviewed Tibetan cases are provisional until native review.

## Overall (all tasks)

| # | Model | Combined | Judge | Auto | Grammar | Humanize | Tone | Short | Medium | Long | Failed | Median s | p90 s | $ / 1k req |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | deepseek/deepseek-v4.1-flash | **89.9** | 88.7 | 92.8 | 93.9 | 85.3 | 90.6 | 92.4 | 90.6 | 86.6 | 0 | 0.7 | 1.2 | 0.05 |
| 2 | deepseek/deepseek-v4.1-flash-1017 | **89.2** | 87.7 | 92.8 | 93.7 | 83.6 | 90.3 | 92.1 | 90.0 | 85.3 | 0 | 1.3 | 1.9 | 0.06 |
| 3 | google/gemma-4-31b-it | **88.4** | 88.0 | 89.3 | 92.5 | 84.5 | 88.2 | 90.6 | 89.5 | 84.7 | 0 | 1.0 | 1.8 | 0.08 |
| 4 | inclusionai/ling-3.1-flash | **88.0** | 86.9 | 90.5 | 90.7 | 83.4 | 89.9 | 89.1 | 89.1 | 85.4 | 3 | 1.2 | 1.6 | 0.04 |
| 5 | google/gemma-4-26b-a4b-it | **87.4** | 86.9 | 88.7 | 91.5 | 83.8 | 86.9 | 90.0 | 89.0 | 82.7 | 0 | 1.0 | 2.7 | 0.13 |
| 6 | deepseek/deepseek-v4-flash | **87.1** | 86.4 | 88.8 | 92.5 | 81.0 | 87.8 | 88.1 | 88.7 | 84.0 | 0 | 0.4 | 0.7 | 0.04 |
| 7 | inclusionai/ling-3.0-flash | **85.5** | 84.1 | 88.7 | 91.5 | 78.8 | 86.3 | 89.8 | 86.1 | 80.5 | 4 | 1.1 | 1.7 | 0.01 |
| 8 | gemini-3.1-flash-lite | **85.5** | 84.8 | 87.2 | 88.3 | 83.1 | 85.1 | 89.5 | 88.1 | 78.0 | 0 | 1.0 | 1.3 | 0.28 |
| 9 | qwen/qwen3.7-flash | **85.3** | 84.1 | 87.9 | 91.1 | 77.7 | 87.0 | 88.4 | 86.2 | 80.8 | 1 | 0.5 | 0.7 | 0.02 |
| 10 | gemini-2.5-flash-lite **(production)** | **85.0** | 84.0 | 87.1 | 90.7 | 79.4 | 84.7 | 88.3 | 86.1 | 80.1 | 0 | 1.1 | 1.5 | 0.10 |
| 11 | qwen/qwen3.6-35b-a3b | **84.6** | 83.4 | 87.4 | 91.0 | 76.8 | 86.0 | 89.0 | 85.6 | 78.8 | 4 | 0.9 | 1.3 | 0.15 |
| 12 | bytedance-seed/seed-2.0-mini | **84.4** | 82.5 | 88.8 | 91.1 | 76.4 | 85.6 | 87.3 | 85.5 | 79.9 | 0 | 0.7 | 1.0 | 0.11 |
| 13 | meta-llama/llama-4-maverick | **82.1** | 80.7 | 85.3 | 86.3 | 80.1 | 79.9 | 86.8 | 84.3 | 74.4 | 23 | 0.8 | 1.0 | 0.21 |
| 14 | nvidia/nemotron-3.5-lightning | **79.0** | 76.4 | 85.2 | 86.3 | 68.4 | 82.4 | 82.9 | 80.5 | 73.2 | 3 | 0.4 | 0.8 | 0.06 |
| 15 | bytedance-seed/seed-1.6-flash | **76.9** | 75.0 | 81.4 | 81.9 | 69.4 | 79.5 | 82.4 | 80.9 | 66.2 | 37 | 0.6 | 0.7 | 0.09 |
| 16 | qwen/qwen3-235b-a22b-2507 | **57.5** | 54.6 | 64.2 | 60.0 | 54.2 | 58.3 | 58.4 | 58.8 | 54.8 | 181 | 1.0 | 1.7 | 0.11 |

## Grammar

| # | Model | Combined | Judge | Auto | Short | Medium | Long | JG1 Errors fixed | JG2 No harm | JG3 Meaning & voice kept | JG4 Final text quality | G1 Exact fix | G2 Errors found | G3 No wrong edits | G6 Language & orthography | G7 Minimal edit | G4 Clean text untouched | Failed |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | deepseek/deepseek-v4.1-flash | **93.9** | 97.0 | 86.9 | 99.0 | 94.4 | 88.1 | 95.3 | 97.7 | 99.5 | 96.3 | 64.9 | 88.1 | 99.0 | 100.0 | 99.6 | changed 3% | 0 |
| 2 | deepseek/deepseek-v4.1-flash-1017 | **93.7** | 97.0 | 86.0 | 98.9 | 94.0 | 88.2 | 96.0 | 96.9 | 99.3 | 96.7 | 62.7 | 87.2 | 99.0 | 100.0 | 99.5 | changed 3% | 0 |
| 3 | deepseek/deepseek-v4-flash | **92.5** | 96.2 | 83.9 | 97.8 | 93.4 | 86.1 | 95.3 | 95.2 | 99.1 | 96.2 | 58.4 | 87.1 | 98.4 | 100.0 | 99.4 | changed 13% | 0 |
| 4 | google/gemma-4-31b-it | **92.5** | 96.9 | 82.3 | 98.2 | 93.1 | 86.0 | 97.7 | 92.9 | 99.3 | 97.9 | 56.8 | 87.3 | 98.5 | 100.0 | 99.5 | changed 28% | 0 |
| 5 | google/gemma-4-26b-a4b-it | **91.5** | 95.9 | 81.4 | 98.3 | 92.6 | 83.3 | 98.1 | 89.2 | 98.9 | 97.6 | 54.3 | 87.9 | 98.1 | 100.0 | 99.4 | changed 31% | 0 |
| 6 | inclusionai/ling-3.0-flash | **91.5** | 95.2 | 82.8 | 98.2 | 91.9 | 84.1 | 94.1 | 94.4 | 98.4 | 94.7 | 55.3 | 85.4 | 98.1 | 100.0 | 99.4 | changed 9% | 0 |
| 7 | bytedance-seed/seed-2.0-mini | **91.1** | 94.6 | 82.9 | 96.9 | 92.7 | 83.2 | 93.7 | 93.5 | 97.8 | 94.6 | 58.4 | 84.7 | 97.4 | 100.0 | 99.3 | changed 16% | 0 |
| 8 | qwen/qwen3.7-flash | **91.1** | 95.1 | 81.6 | 97.9 | 90.5 | 85.1 | 94.6 | 93.0 | 98.5 | 95.4 | 54.7 | 84.4 | 96.6 | 100.0 | 99.2 | changed 16% | 0 |
| 9 | qwen/qwen3.6-35b-a3b | **91.0** | 95.1 | 81.5 | 97.5 | 91.8 | 83.4 | 95.7 | 90.7 | 98.4 | 96.1 | 53.7 | 85.7 | 97.0 | 100.0 | 99.2 | changed 19% | 0 |
| 10 | gemini-2.5-flash-lite **(production)** | **90.7** | 94.7 | 81.2 | 96.9 | 92.4 | 82.1 | 95.2 | 90.5 | 98.3 | 95.7 | 51.6 | 85.4 | 97.7 | 100.0 | 99.2 | changed 16% | 0 |
| 11 | inclusionai/ling-3.1-flash | **90.7** | 94.5 | 81.6 | 95.2 | 91.3 | 85.3 | 94.6 | 93.6 | 98.6 | 95.6 | 54.5 | 85.8 | 97.3 | 100.0 | 99.3 | changed 13% | 3 |
| 12 | gemini-3.1-flash-lite | **88.3** | 91.7 | 80.3 | 97.9 | 92.7 | 72.8 | 97.7 | 82.2 | 92.5 | 92.2 | 55.0 | 86.7 | 98.4 | 100.0 | 99.4 | changed 44% | 0 |
| 13 | meta-llama/llama-4-maverick | **86.3** | 90.7 | 76.1 | 96.5 | 91.0 | 70.0 | 95.5 | 87.3 | 96.4 | 94.3 | 51.0 | 83.8 | 97.6 | 100.0 | 99.3 | changed 44% | 10 |
| 14 | nvidia/nemotron-3.5-lightning | **86.3** | 89.8 | 78.2 | 93.9 | 87.5 | 77.1 | 83.3 | 95.8 | 98.4 | 87.5 | 49.1 | 75.7 | 94.5 | 100.0 | 98.8 | changed 3% | 2 |
| 15 | bytedance-seed/seed-1.6-flash | **81.9** | 85.0 | 74.6 | 96.1 | 90.9 | 55.6 | 92.5 | 88.7 | 95.6 | 91.7 | 54.6 | 83.1 | 96.6 | 100.0 | 99.0 | changed 22% | 27 |
| 16 | qwen/qwen3-235b-a22b-2507 | **60.0** | 62.8 | 53.5 | 71.0 | 55.2 | 55.5 | 97.5 | 86.2 | 97.7 | 96.7 | 54.5 | 88.7 | 95.5 | 100.0 | 99.2 | changed 35% | 119 |

Flags: inclusionai/ling-3.1-flash: format_failure×3; meta-llama/llama-4-maverick: format_failure×10; nvidia/nemotron-3.5-lightning: format_failure×2; bytedance-seed/seed-1.6-flash: format_failure×27; qwen/qwen3-235b-a22b-2507: format_failure×119

## Humanize

| # | Model | Combined | Judge | Auto | Short | Medium | Long | JH1 Naturalness | JH2 AI patterns removed | JH3 Meaning & facts | JH4 Voice match | JH5 Restraint | H2 AI phrases removed | H4 Facts kept | H6 Language lock | H7 Length | Failed |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | deepseek/deepseek-v4.1-flash | **85.3** | 80.7 | 96.0 | 85.6 | 85.1 | 85.1 | 76.0 | 80.2 | 86.8 | 72.9 | 91.9 | 99.0 | 92.6 | 100.0 | 90.9 | 0 |
| 2 | google/gemma-4-31b-it | **84.5** | 79.9 | 95.2 | 83.7 | 85.4 | 84.0 | 73.9 | 78.9 | 87.8 | 72.3 | 91.2 | 97.0 | 90.8 | 100.0 | 93.5 | 0 |
| 3 | google/gemma-4-26b-a4b-it | **83.8** | 78.7 | 95.9 | 83.6 | 84.8 | 82.8 | 72.0 | 77.2 | 88.4 | 69.5 | 90.9 | 97.6 | 92.1 | 100.0 | 94.6 | 0 |
| 4 | deepseek/deepseek-v4.1-flash-1017 | **83.6** | 78.3 | 96.0 | 83.9 | 84.2 | 82.6 | 71.4 | 75.2 | 89.9 | 67.4 | 92.6 | 97.6 | 94.0 | 100.0 | 92.2 | 0 |
| 5 | inclusionai/ling-3.1-flash | **83.4** | 78.0 | 95.9 | 83.6 | 83.6 | 82.8 | 72.8 | 74.9 | 85.8 | 72.2 | 89.1 | 97.9 | 94.7 | 100.0 | 88.3 | 0 |
| 6 | gemini-3.1-flash-lite | **83.1** | 78.5 | 93.6 | 83.4 | 82.8 | 83.1 | 72.6 | 79.3 | 85.4 | 70.1 | 90.3 | 96.7 | 87.3 | 100.0 | 90.7 | 0 |
| 7 | deepseek/deepseek-v4-flash | **81.0** | 76.2 | 92.0 | 79.9 | 82.0 | 80.7 | 70.7 | 74.1 | 83.9 | 69.5 | 88.0 | 93.9 | 88.2 | 100.0 | 87.0 | 0 |
| 8 | meta-llama/llama-4-maverick | **80.1** | 73.9 | 94.4 | 82.6 | 79.4 | 78.5 | 67.2 | 71.6 | 81.8 | 68.2 | 87.7 | 95.2 | 95.2 | 100.0 | 86.1 | 0 |
| 9 | gemini-2.5-flash-lite **(production)** | **79.4** | 73.1 | 94.3 | 79.4 | 79.8 | 79.0 | 65.2 | 68.7 | 85.7 | 64.5 | 87.0 | 96.8 | 90.1 | 100.0 | 90.9 | 0 |
| 10 | inclusionai/ling-3.0-flash | **78.8** | 72.5 | 93.3 | 80.9 | 79.1 | 76.1 | 62.1 | 65.4 | 91.3 | 59.9 | 89.9 | 91.8 | 94.6 | 100.0 | 90.9 | 0 |
| 11 | qwen/qwen3.7-flash | **77.7** | 71.6 | 91.9 | 79.5 | 78.8 | 74.3 | 64.0 | 67.7 | 82.6 | 63.9 | 86.0 | 95.4 | 84.7 | 100.0 | 87.6 | 0 |
| 12 | qwen/qwen3.6-35b-a3b | **76.8** | 70.3 | 91.9 | 79.8 | 77.8 | 72.4 | 63.1 | 66.5 | 80.8 | 63.5 | 83.9 | 96.7 | 83.6 | 100.0 | 85.0 | 0 |
| 13 | bytedance-seed/seed-2.0-mini | **76.4** | 69.4 | 92.8 | 78.6 | 76.9 | 73.6 | 60.3 | 59.5 | 88.2 | 57.6 | 87.2 | 91.9 | 93.2 | 100.0 | 90.4 | 0 |
| 14 | bytedance-seed/seed-1.6-flash | **69.4** | 62.5 | 85.5 | 70.6 | 69.8 | 67.7 | 54.0 | 56.7 | 77.5 | 54.5 | 74.4 | 85.6 | 88.0 | 97.0 | 76.7 | 0 |
| 15 | nvidia/nemotron-3.5-lightning | **68.4** | 60.8 | 86.1 | 69.2 | 68.1 | 67.9 | 51.1 | 54.1 | 76.7 | 52.5 | 76.1 | 83.9 | 85.2 | 100.0 | 82.4 | 0 |
| 16 | qwen/qwen3-235b-a22b-2507 | **54.2** | 43.8 | 78.4 | 51.9 | 55.1 | 55.3 | 39.4 | 58.5 | 42.6 | 44.4 | 39.8 | 93.2 | 60.3 | 98.7 | 64.0 | 5 |

Flags: bytedance-seed/seed-1.6-flash: language_lock_failure×7; qwen/qwen3-235b-a22b-2507: format_failure×5, language_lock_failure×3

## Tone

| # | Model | Combined | Judge | Auto | Short | Medium | Long | JT1 Tone match | JT2 Meaning & facts | JT3 Fluency | JT4 Fit for purpose | N3 Facts kept | N5 Language lock | N6 Length fit | Failed |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | deepseek/deepseek-v4.1-flash | **90.6** | 88.5 | 95.4 | 92.5 | 92.2 | 86.5 | 81.2 | 93.7 | 93.7 | 89.8 | 92.7 | 100.0 | 94.3 | 0 |
| 2 | deepseek/deepseek-v4.1-flash-1017 | **90.3** | 87.7 | 96.4 | 93.6 | 91.8 | 85.0 | 78.4 | 94.3 | 93.9 | 89.5 | 93.9 | 100.0 | 96.8 | 0 |
| 3 | inclusionai/ling-3.1-flash | **89.9** | 88.1 | 94.1 | 88.5 | 92.3 | 88.1 | 82.8 | 90.5 | 92.9 | 89.5 | 91.1 | 100.0 | 91.7 | 0 |
| 4 | google/gemma-4-31b-it | **88.2** | 87.2 | 90.4 | 89.7 | 90.1 | 84.0 | 83.5 | 86.5 | 92.5 | 89.2 | 82.7 | 100.0 | 94.3 | 0 |
| 5 | deepseek/deepseek-v4-flash | **87.8** | 86.7 | 90.4 | 86.7 | 90.7 | 85.1 | 84.2 | 84.7 | 92.1 | 88.3 | 83.0 | 100.0 | 93.1 | 0 |
| 6 | qwen/qwen3.7-flash | **87.0** | 85.7 | 90.1 | 87.8 | 89.3 | 83.1 | 82.3 | 85.8 | 91.9 | 87.7 | 83.4 | 100.0 | 93.4 | 1 |
| 7 | google/gemma-4-26b-a4b-it | **86.9** | 86.1 | 88.8 | 88.0 | 89.7 | 82.1 | 82.7 | 85.0 | 91.3 | 88.5 | 80.6 | 100.0 | 90.8 | 0 |
| 8 | inclusionai/ling-3.0-flash | **86.3** | 84.7 | 90.0 | 90.2 | 87.2 | 81.2 | 79.2 | 91.2 | 92.2 | 88.8 | 85.8 | 100.0 | 95.3 | 4 |
| 9 | qwen/qwen3.6-35b-a3b | **86.0** | 84.7 | 88.9 | 89.8 | 87.2 | 80.6 | 82.9 | 86.5 | 91.9 | 88.5 | 84.0 | 100.0 | 94.1 | 4 |
| 10 | bytedance-seed/seed-2.0-mini | **85.6** | 83.3 | 90.7 | 86.3 | 86.9 | 83.0 | 76.2 | 87.5 | 88.6 | 85.4 | 84.4 | 100.0 | 91.1 | 0 |
| 11 | gemini-3.1-flash-lite | **85.1** | 84.0 | 87.6 | 87.2 | 88.9 | 78.0 | 82.1 | 79.8 | 90.8 | 86.1 | 78.9 | 100.0 | 89.1 | 0 |
| 12 | gemini-2.5-flash-lite **(production)** | **84.7** | 84.3 | 85.7 | 88.6 | 85.9 | 79.3 | 82.4 | 81.7 | 89.9 | 85.2 | 74.5 | 100.0 | 91.1 | 0 |
| 13 | nvidia/nemotron-3.5-lightning | **82.4** | 78.6 | 91.2 | 85.5 | 85.9 | 74.6 | 63.7 | 89.0 | 90.7 | 82.0 | 85.5 | 100.0 | 93.9 | 1 |
| 14 | meta-llama/llama-4-maverick | **79.9** | 77.5 | 85.4 | 81.5 | 82.5 | 74.8 | 78.5 | 83.3 | 90.7 | 86.5 | 86.4 | 100.0 | 94.4 | 13 |
| 15 | bytedance-seed/seed-1.6-flash | **79.5** | 77.5 | 84.1 | 80.4 | 81.9 | 75.4 | 75.8 | 86.5 | 86.9 | 83.7 | 80.1 | 100.0 | 95.1 | 10 |
| 16 | qwen/qwen3-235b-a22b-2507 | **58.3** | 57.3 | 60.6 | 52.4 | 66.2 | 53.5 | 78.3 | 88.5 | 91.4 | 86.8 | 81.6 | 100.0 | 96.2 | 57 |

Flags: qwen/qwen3.7-flash: format_failure×1; inclusionai/ling-3.0-flash: format_failure×4; qwen/qwen3.6-35b-a3b: format_failure×4; nvidia/nemotron-3.5-lightning: format_failure×1; meta-llama/llama-4-maverick: format_failure×13; bytedance-seed/seed-1.6-flash: format_failure×10; qwen/qwen3-235b-a22b-2507: format_failure×57

## Speed and cost: listed vs measured

Listed = the price the host publishes (OpenRouter: cheapest / median across its hosts; vendors: models.json). Measured = what this run saw. Latency is the full response time (the app does not stream). "Billed ÷ list" > 1 means a request cost more than the list price predicts, e.g. hidden reasoning tokens or a pricier host.

Tokens are averages per request. Output total = answer + reasoning; both are billed at the output rate.

| Model | Listed $/1M in · out | Hosts (quant.) | Avg in | Output total | Answer | Reasoning | Median out tok/s | Median s | p90 s | Retried | $ / 1k req | Billed ÷ list | Served by |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| deepseek/deepseek-v4.1-flash | 0.02–0.20 · 0.18–0.78 | 40 (fp8, fp4, unknown, mxfp4) | 655.1 | 81.2 | 81.2 | 0.0 | 78.1 | 0.7 | 1.2 | 0% | 0.05 (provider) | 0.42 | DeepInfra 758 |
| deepseek/deepseek-v4.1-flash-1017 | 0.02–0.17 · 0.15–0.66 | 33 (fp8, fp4, unknown, mxfp4) | 655.1 | 80.3 | 80.3 | 0.0 | 41.1 | 1.3 | 1.9 | 0% | 0.06 (provider) | 0.64 | DeepInfra 746, Novita 12 |
| google/gemma-4-31b-it | 0.10–0.14 · 0.32–0.40 | 16 (fp4, unknown, bf16, fp8) | 669.2 | 81.1 | 81.1 | 0.0 | 51.2 | 1.0 | 1.8 | 0% | 0.08 (provider) | 0.64 | Parasail 757, DeepInfra 1 |
| inclusionai/ling-3.1-flash | 0.07–0.07 · 0.23–0.23 | 2 (fp4, unknown) | 739.7 | 103.2 | 103.2 | 0.0 | 58.9 | 1.2 | 1.6 | 0% | 0.04 (provider) | 0.55 | Novita 755 |
| google/gemma-4-26b-a4b-it | 0.04–0.10 · 0.22–0.33 | 13 (unknown, bf16, fp8) | 669.2 | 82.3 | 82.3 | 0.0 | 47.8 | 1.0 | 2.7 | 14% | 0.13 (provider) | 0.86 | Google 546, CoreWeave 212 |
| deepseek/deepseek-v4-flash | 0.05–0.13 · 0.10–0.28 | 15 (fp4, fp8, unknown, mxfp4) | 654.1 | 80.9 | 80.9 | 0.0 | 131.8 | 0.4 | 0.7 | 0% | 0.04 (provider) | 0.61 | DeepInfra 756, SiliconFlow 2 |
| inclusionai/ling-3.0-flash | 0.02–0.02 · 0.06–0.06 | 2 (unknown, bf16) | 739.7 | 82.1 | 82.1 | 0.0 | 58.0 | 1.1 | 1.7 | 0% | 0.01 (provider) | 0.20 | Novita 734, DeepInfra 20 |
| gemini-3.1-flash-lite | 0.25 · 1.50 | 1 (vendor) | 652.2 | 78.4 | 78.4 | 0.0 | 59.7 | 1.0 | 1.3 | 0% | 0.28 (list_price) | – | google 758 |
| qwen/qwen3.7-flash | 0.03–0.03 · 0.13–0.13 | 2 (unknown) | 701.0 | 82.7 | 82.7 | 0.0 | 103.5 | 0.5 | 0.7 | 0% | 0.02 (provider) | 0.73 | Alibaba 757 |
| gemini-2.5-flash-lite | 0.10 · 0.40 | 1 (vendor) | 652.2 | 84.5 | 84.5 | 0.0 | 52.8 | 1.1 | 1.5 | 7% | 0.10 (list_price) | – | google 758 |
| qwen/qwen3.6-35b-a3b | 0.05–0.10 · 0.70–1.00 | 10 (fp4, fp8, unknown) | 701.6 | 83.8 | 83.8 | 0.0 | 63.7 | 0.9 | 1.3 | 0% | 0.15 (provider) | 0.79 | Parasail 754 |
| bytedance-seed/seed-2.0-mini | 0.10–0.10 · 0.40–0.40 | 1 (fp8) | 736.0 | 85.2 | 85.2 | 0.0 | 83.3 | 0.7 | 1.0 | 0% | 0.11 (provider) | 1.00 | Seed 758 |
| meta-llama/llama-4-maverick | 0.19–0.35 · 0.65–1.00 | 3 (unknown, fp8) | 658.1 | 77.2 | 77.2 | 0.0 | 64.9 | 0.8 | 1.0 | 4% | 0.21 (provider) | 0.85 | Parasail 735 |
| nvidia/nemotron-3.5-lightning | 0.03–0.05 · 0.12–0.13 | 4 (int4, unknown, bf16) | 723.8 | 80.4 | 80.4 | 0.0 | 143.3 | 0.4 | 0.8 | 0% | 0.06 (provider) | 1.00 | DeepInfra 755 |
| bytedance-seed/seed-1.6-flash | 0.07–0.07 · 0.30–0.30 | 1 (fp8) | 721.2 | 124.5 | 124.5 | 0.0 | 106.6 | 0.6 | 0.7 | 0% | 0.09 (provider) | 1.00 | Seed 721 |
| qwen/qwen3-235b-a22b-2507 | 0.09–0.14 · 0.35–0.75 | 6 (fp8, unknown) | 718.3 | 93.1 | 93.1 | 0.0 | 62.9 | 1.0 | 1.7 | 6% | 0.11 (provider) | 0.69 | Parasail 364, DeepInfra 213 |

## Weakest criterion per model

- **deepseek/deepseek-v4.1-flash**: Grammar: Exact fix (64.9)
- **deepseek/deepseek-v4.1-flash-1017**: Grammar: Exact fix (62.7)
- **google/gemma-4-31b-it**: Grammar: Exact fix (56.8)
- **inclusionai/ling-3.1-flash**: Grammar: Exact fix (54.5)
- **google/gemma-4-26b-a4b-it**: Grammar: Exact fix (54.3)
- **deepseek/deepseek-v4-flash**: Grammar: Exact fix (58.4)
- **inclusionai/ling-3.0-flash**: Grammar: Exact fix (55.3)
- **gemini-3.1-flash-lite**: Grammar: Exact fix (55.0)
- **qwen/qwen3.7-flash**: Grammar: Exact fix (54.7)
- **gemini-2.5-flash-lite**: Grammar: Exact fix (51.6)
- **qwen/qwen3.6-35b-a3b**: Grammar: Exact fix (53.7)
- **bytedance-seed/seed-2.0-mini**: Humanize: Voice match (57.6)
- **meta-llama/llama-4-maverick**: Grammar: Exact fix (51.0)
- **nvidia/nemotron-3.5-lightning**: Grammar: Exact fix (49.1)
- **bytedance-seed/seed-1.6-flash**: Humanize: Naturalness (54.0)
- **qwen/qwen3-235b-a22b-2507**: Humanize: Naturalness (39.4)
