# Benchmark report — en-fast-2026-10-23

Generated 2026-10-23 16:07 · judge: claude-session · prompts: grammar@80ff806156c6, translation@8755509b8984, tone@2fe1f73a6ef6, humanize@a51b0964dcf9 · git 104a3b1

Quality = weighted rubric total (0–100, RUBRICS.md). "pending" = outputs whose judged criteria are not scored yet; their quality uses automatic criteria only and will change after judging. Scores on unreviewed Tibetan cases are provisional until native review.

## Overall

| # | Model | Quality | Short | Medium | Long | Judged / pending | Failed | Median s | p90 s | $ / 1k req |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | deepseek/deepseek-v4.1-flash | **91.3** | 97.1 | 91.3 | 85.5 | 0 / 758 | 0 | 0.7 | 1.2 | 0.05 |
| 2 | deepseek/deepseek-v4.1-flash-1017 | **91.2** | 97.4 | 90.4 | 85.9 | 0 / 758 | 0 | 1.3 | 1.9 | 0.06 |
| 3 | inclusionai/ling-3.1-flash | **88.8** | 93.9 | 88.3 | 84.3 | 0 / 755 | 3 | 1.2 | 1.6 | 0.04 |
| 4 | google/gemma-4-31b-it | **88.6** | 95.2 | 89.0 | 81.5 | 0 / 758 | 0 | 1.0 | 1.8 | 0.08 |
| 5 | google/gemma-4-26b-a4b-it | **88.1** | 95.2 | 88.8 | 80.1 | 0 / 758 | 0 | 1.0 | 2.7 | 0.13 |
| 6 | deepseek/deepseek-v4-flash | **87.8** | 93.7 | 88.2 | 81.3 | 0 / 758 | 0 | 0.4 | 0.7 | 0.04 |
| 7 | bytedance-seed/seed-2.0-mini | **87.8** | 94.8 | 87.6 | 80.9 | 0 / 758 | 0 | 0.7 | 1.0 | 0.11 |
| 8 | inclusionai/ling-3.0-flash | **87.5** | 94.8 | 86.8 | 81.0 | 0 / 754 | 4 | 1.1 | 1.7 | 0.01 |
| 9 | gemini-3.1-flash-lite | **87.1** | 93.8 | 87.7 | 79.5 | 0 / 758 | 0 | 1.0 | 1.3 | 0.28 |
| 10 | qwen/qwen3.7-flash | **86.7** | 93.7 | 86.2 | 80.3 | 0 / 757 | 1 | 0.5 | 0.7 | 0.02 |
| 11 | qwen/qwen3.6-35b-a3b | **86.5** | 94.0 | 86.7 | 78.6 | 0 / 754 | 4 | 0.9 | 1.3 | 0.15 |
| 12 | gemini-2.5-flash-lite **(production)** | **86.2** | 94.5 | 86.0 | 78.1 | 0 / 758 | 0 | 1.1 | 1.5 | 0.10 |
| 13 | meta-llama/llama-4-maverick | **84.8** | 92.4 | 86.0 | 75.6 | 0 / 735 | 23 | 0.8 | 1.0 | 0.21 |
| 14 | nvidia/nemotron-3.5-lightning | **83.0** | 89.9 | 83.9 | 74.9 | 0 / 755 | 3 | 0.4 | 0.8 | 0.06 |
| 15 | bytedance-seed/seed-1.6-flash | **80.1** | 88.7 | 83.0 | 67.4 | 0 / 721 | 37 | 0.6 | 0.7 | 0.09 |
| 16 | qwen/qwen3-235b-a22b-2507 | **62.5** | 68.9 | 61.8 | 56.9 | 0 / 577 | 181 | 1.0 | 1.7 | 0.11 |

## grammar-en

| Model | Quality | G1 exact fix | G2 error recall | G3 error precision | G5 meaning preserved | G6 language lock & orthography | G7 minimal edit | G8 explanation | G4 clean control untouched | Failed |
|---|---|---|---|---|---|---|---|---|---|---|
| deepseek/deepseek-v4.1-flash | **85.8** | 64.9 | 88.1 | 99.0 | pending | 100.0 | 99.6 | pending | FPR 3% | 0 |
| deepseek/deepseek-v4.1-flash-1017 | **84.9** | 62.7 | 87.2 | 99.0 | pending | 100.0 | 99.5 | pending | FPR 3% | 0 |
| deepseek/deepseek-v4-flash | **83.4** | 58.4 | 87.1 | 98.4 | pending | 100.0 | 99.4 | pending | FPR 13% | 0 |
| google/gemma-4-31b-it | **83.0** | 56.8 | 87.3 | 98.5 | pending | 100.0 | 99.5 | pending | FPR 28% | 0 |
| bytedance-seed/seed-2.0-mini | **82.6** | 58.4 | 84.7 | 97.4 | pending | 100.0 | 99.3 | pending | FPR 16% | 0 |
| google/gemma-4-26b-a4b-it | **82.3** | 54.3 | 87.9 | 98.1 | pending | 100.0 | 99.4 | pending | FPR 31% | 0 |
| gemini-3.1-flash-lite | **82.2** | 55.0 | 86.7 | 98.4 | pending | 100.0 | 99.4 | pending | FPR 44% | 0 |
| inclusionai/ling-3.0-flash | **81.9** | 55.3 | 85.4 | 98.1 | pending | 100.0 | 99.4 | pending | FPR 9% | 0 |
| qwen/qwen3.6-35b-a3b | **81.3** | 53.7 | 85.7 | 97.0 | pending | 100.0 | 99.2 | pending | FPR 19% | 0 |
| qwen/qwen3.7-flash | **81.2** | 54.7 | 84.4 | 96.6 | pending | 100.0 | 99.2 | pending | FPR 16% | 0 |
| inclusionai/ling-3.1-flash | **80.9** | 54.5 | 85.8 | 97.3 | pending | 100.0 | 99.3 | pending | FPR 13% | 3 |
| gemini-2.5-flash-lite | **80.7** | 51.6 | 85.4 | 97.7 | pending | 100.0 | 99.2 | pending | FPR 16% | 0 |
| meta-llama/llama-4-maverick | **77.6** | 51.0 | 83.8 | 97.6 | pending | 100.0 | 99.3 | pending | FPR 44% | 10 |
| nvidia/nemotron-3.5-lightning | **76.3** | 49.1 | 75.7 | 94.5 | pending | 100.0 | 98.8 | pending | FPR 3% | 2 |
| bytedance-seed/seed-1.6-flash | **74.0** | 54.6 | 83.1 | 96.6 | pending | 100.0 | 99.0 | pending | FPR 22% | 27 |
| qwen/qwen3-235b-a22b-2507 | **52.3** | 54.5 | 88.7 | 95.5 | pending | 100.0 | 99.2 | pending | FPR 35% | 119 |

Flags: inclusionai/ling-3.1-flash: format_failure×3; meta-llama/llama-4-maverick: format_failure×10; nvidia/nemotron-3.5-lightning: format_failure×2; bytedance-seed/seed-1.6-flash: format_failure×27; qwen/qwen3-235b-a22b-2507: format_failure×119

## humanize-en

| Model | Quality | H1 naturalness | H2 pattern removal | H3 meaning & facts | H4 preservation | H5 voice match | H6 language lock | H7 length discipline | Failed |
|---|---|---|---|---|---|---|---|---|---|
| deepseek/deepseek-v4.1-flash | **96.0** | pending | 99.0 | pending | 92.6 | pending | 100.0 | 90.9 | 0 |
| deepseek/deepseek-v4.1-flash-1017 | **96.0** | pending | 97.6 | pending | 94.0 | pending | 100.0 | 92.2 | 0 |
| google/gemma-4-26b-a4b-it | **95.9** | pending | 97.6 | pending | 92.1 | pending | 100.0 | 94.6 | 0 |
| inclusionai/ling-3.1-flash | **95.9** | pending | 97.9 | pending | 94.7 | pending | 100.0 | 88.3 | 0 |
| google/gemma-4-31b-it | **95.2** | pending | 97.0 | pending | 90.8 | pending | 100.0 | 93.5 | 0 |
| meta-llama/llama-4-maverick | **94.4** | pending | 95.2 | pending | 95.2 | pending | 100.0 | 86.1 | 0 |
| gemini-2.5-flash-lite | **94.3** | pending | 96.8 | pending | 90.1 | pending | 100.0 | 90.9 | 0 |
| gemini-3.1-flash-lite | **93.6** | pending | 96.7 | pending | 87.3 | pending | 100.0 | 90.7 | 0 |
| inclusionai/ling-3.0-flash | **93.3** | pending | 91.8 | pending | 94.6 | pending | 100.0 | 90.9 | 0 |
| bytedance-seed/seed-2.0-mini | **92.8** | pending | 91.9 | pending | 93.2 | pending | 100.0 | 90.4 | 0 |
| deepseek/deepseek-v4-flash | **92.0** | pending | 93.9 | pending | 88.2 | pending | 100.0 | 87.0 | 0 |
| qwen/qwen3.7-flash | **91.9** | pending | 95.4 | pending | 84.7 | pending | 100.0 | 87.6 | 0 |
| qwen/qwen3.6-35b-a3b | **91.9** | pending | 96.7 | pending | 83.6 | pending | 100.0 | 85.0 | 0 |
| nvidia/nemotron-3.5-lightning | **86.1** | pending | 83.9 | pending | 85.2 | pending | 100.0 | 82.4 | 0 |
| bytedance-seed/seed-1.6-flash | **85.5** | pending | 85.6 | pending | 88.0 | pending | 97.0 | 76.7 | 0 |
| qwen/qwen3-235b-a22b-2507 | **78.4** | pending | 93.2 | pending | 60.3 | pending | 98.7 | 64.0 | 5 |

Flags: bytedance-seed/seed-1.6-flash: language_lock_failure×7; qwen/qwen3-235b-a22b-2507: format_failure×5, language_lock_failure×3

## tone-en

| Model | Quality | N1 tone match | N2 meaning preserved | N3 preservation | N4 fluency | N5 language lock | N6 length fit | Failed |
|---|---|---|---|---|---|---|---|---|
| deepseek/deepseek-v4.1-flash-1017 | **96.4** | pending | pending | 93.9 | pending | 100.0 | 96.8 | 0 |
| deepseek/deepseek-v4.1-flash | **95.4** | pending | pending | 92.7 | pending | 100.0 | 94.3 | 0 |
| inclusionai/ling-3.1-flash | **94.1** | pending | pending | 91.1 | pending | 100.0 | 91.7 | 0 |
| nvidia/nemotron-3.5-lightning | **91.2** | pending | pending | 85.5 | pending | 100.0 | 93.9 | 1 |
| bytedance-seed/seed-2.0-mini | **90.7** | pending | pending | 84.4 | pending | 100.0 | 91.1 | 0 |
| google/gemma-4-31b-it | **90.4** | pending | pending | 82.7 | pending | 100.0 | 94.3 | 0 |
| deepseek/deepseek-v4-flash | **90.4** | pending | pending | 83.0 | pending | 100.0 | 93.1 | 0 |
| qwen/qwen3.7-flash | **90.1** | pending | pending | 83.4 | pending | 100.0 | 93.4 | 1 |
| inclusionai/ling-3.0-flash | **90.0** | pending | pending | 85.8 | pending | 100.0 | 95.3 | 4 |
| qwen/qwen3.6-35b-a3b | **88.9** | pending | pending | 84.0 | pending | 100.0 | 94.1 | 4 |
| google/gemma-4-26b-a4b-it | **88.8** | pending | pending | 80.6 | pending | 100.0 | 90.8 | 0 |
| gemini-3.1-flash-lite | **87.6** | pending | pending | 78.9 | pending | 100.0 | 89.1 | 0 |
| gemini-2.5-flash-lite | **85.7** | pending | pending | 74.5 | pending | 100.0 | 91.1 | 0 |
| meta-llama/llama-4-maverick | **85.4** | pending | pending | 86.4 | pending | 100.0 | 94.4 | 13 |
| bytedance-seed/seed-1.6-flash | **84.1** | pending | pending | 80.1 | pending | 100.0 | 95.1 | 10 |
| qwen/qwen3-235b-a22b-2507 | **60.6** | pending | pending | 81.6 | pending | 100.0 | 96.2 | 57 |

Flags: nvidia/nemotron-3.5-lightning: format_failure×1; qwen/qwen3.7-flash: format_failure×1; inclusionai/ling-3.0-flash: format_failure×4; qwen/qwen3.6-35b-a3b: format_failure×4; meta-llama/llama-4-maverick: format_failure×13; bytedance-seed/seed-1.6-flash: format_failure×10; qwen/qwen3-235b-a22b-2507: format_failure×57

## Speed and cost: listed vs measured

Listed = the price the host publishes (OpenRouter: cheapest / median across its hosts; vendors: models.json). Measured = what this run saw. Latency is the full response time (the app does not stream). "Billed ÷ list" > 1 means a request cost more than the list price predicts, e.g. hidden reasoning tokens or a pricier host.

Tokens are averages per request. Output total = answer + reasoning; both are billed at the output rate. "$ on reasoning" is the share of the bill spent on reasoning tokens.

| Model | Listed $/1M in · out | Hosts (quant.) | Avg in | Output total | Answer | Reasoning | $ on reasoning | Median out tok/s | Median s | p90 s | Retried | $ / 1k req | Billed ÷ list | Served by |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| deepseek/deepseek-v4.1-flash | 0.02–0.20 · 0.18–0.78 | 40 (fp8, fp4, unknown, mxfp4) | 655.1 | 81.2 | 81.2 | 0.0 | – | 78.1 | 0.7 | 1.2 | 0% | 0.05 (provider) | 0.42 | DeepInfra 758 |
| deepseek/deepseek-v4.1-flash-1017 | 0.02–0.17 · 0.15–0.66 | 33 (fp8, fp4, unknown, mxfp4) | 655.1 | 80.3 | 80.3 | 0.0 | – | 41.1 | 1.3 | 1.9 | 0% | 0.06 (provider) | 0.64 | DeepInfra 746, Novita 12 |
| inclusionai/ling-3.1-flash | 0.07–0.07 · 0.23–0.23 | 2 (fp4, unknown) | 739.7 | 103.2 | 103.2 | 0.0 | – | 58.9 | 1.2 | 1.6 | 0% | 0.04 (provider) | 0.55 | Novita 755 |
| google/gemma-4-31b-it | 0.10–0.14 · 0.32–0.40 | 16 (fp4, unknown, bf16, fp8) | 669.2 | 81.1 | 81.1 | 0.0 | – | 51.2 | 1.0 | 1.8 | 0% | 0.08 (provider) | 0.64 | Parasail 757, DeepInfra 1 |
| google/gemma-4-26b-a4b-it | 0.04–0.10 · 0.22–0.33 | 13 (unknown, bf16, fp8) | 669.2 | 82.3 | 82.3 | 0.0 | – | 47.8 | 1.0 | 2.7 | 14% | 0.13 (provider) | 0.86 | Google 546, CoreWeave 212 |
| deepseek/deepseek-v4-flash | 0.05–0.13 · 0.10–0.28 | 15 (fp4, fp8, unknown, mxfp4) | 654.1 | 80.9 | 80.9 | 0.0 | – | 131.8 | 0.4 | 0.7 | 0% | 0.04 (provider) | 0.61 | DeepInfra 756, SiliconFlow 2 |
| bytedance-seed/seed-2.0-mini | 0.10–0.10 · 0.40–0.40 | 1 (fp8) | 736.0 | 85.2 | 85.2 | 0.0 | – | 83.3 | 0.7 | 1.0 | 0% | 0.11 (provider) | 1.00 | Seed 758 |
| inclusionai/ling-3.0-flash | 0.02–0.02 · 0.06–0.06 | 2 (unknown, bf16) | 739.7 | 82.1 | 82.1 | 0.0 | – | 58.0 | 1.1 | 1.7 | 0% | 0.01 (provider) | 0.20 | Novita 734, DeepInfra 20 |
| gemini-3.1-flash-lite | 0.25 · 1.50 | 1 (vendor) | 652.2 | 78.4 | 78.4 | 0.0 | – | 59.7 | 1.0 | 1.3 | 0% | 0.28 (list_price) | – | google 758 |
| qwen/qwen3.7-flash | 0.03–0.03 · 0.13–0.13 | 2 (unknown) | 701.0 | 82.7 | 82.7 | 0.0 | – | 103.5 | 0.5 | 0.7 | 0% | 0.02 (provider) | 0.73 | Alibaba 757 |
| qwen/qwen3.6-35b-a3b | 0.05–0.10 · 0.70–1.00 | 10 (fp4, fp8, unknown) | 701.6 | 83.8 | 83.8 | 0.0 | – | 63.7 | 0.9 | 1.3 | 0% | 0.15 (provider) | 0.79 | Parasail 754 |
| gemini-2.5-flash-lite | 0.10 · 0.40 | 1 (vendor) | 652.2 | 84.5 | 84.5 | 0.0 | – | 52.8 | 1.1 | 1.5 | 7% | 0.10 (list_price) | – | google 758 |
| meta-llama/llama-4-maverick | 0.19–0.35 · 0.65–1.00 | 3 (unknown, fp8) | 658.1 | 77.2 | 77.2 | 0.0 | – | 64.9 | 0.8 | 1.0 | 4% | 0.21 (provider) | 0.85 | Parasail 735 |
| nvidia/nemotron-3.5-lightning | 0.03–0.05 · 0.12–0.13 | 4 (int4, unknown, bf16) | 723.8 | 80.4 | 80.4 | 0.0 | – | 143.3 | 0.4 | 0.8 | 0% | 0.06 (provider) | 1.00 | DeepInfra 755 |
| bytedance-seed/seed-1.6-flash | 0.07–0.07 · 0.30–0.30 | 1 (fp8) | 721.2 | 124.5 | 124.5 | 0.0 | – | 106.6 | 0.6 | 0.7 | 0% | 0.09 (provider) | 1.00 | Seed 721 |
| qwen/qwen3-235b-a22b-2507 | 0.09–0.14 · 0.35–0.75 | 6 (fp8, unknown) | 718.3 | 93.1 | 93.1 | 0.0 | – | 62.9 | 1.0 | 1.7 | 6% | 0.11 (provider) | 0.69 | Parasail 364, DeepInfra 213 |

## Weakest criterion per model

- **deepseek/deepseek-v4.1-flash**: G1 exact fix (64.9)
- **deepseek/deepseek-v4.1-flash-1017**: G1 exact fix (62.7)
- **inclusionai/ling-3.1-flash**: G1 exact fix (54.5)
- **google/gemma-4-31b-it**: G1 exact fix (56.8)
- **google/gemma-4-26b-a4b-it**: G1 exact fix (54.3)
- **deepseek/deepseek-v4-flash**: G1 exact fix (58.4)
- **bytedance-seed/seed-2.0-mini**: G1 exact fix (58.4)
- **inclusionai/ling-3.0-flash**: G1 exact fix (55.3)
- **gemini-3.1-flash-lite**: G1 exact fix (55.0)
- **qwen/qwen3.7-flash**: G1 exact fix (54.7)
- **qwen/qwen3.6-35b-a3b**: G1 exact fix (53.7)
- **gemini-2.5-flash-lite**: G1 exact fix (51.6)
- **meta-llama/llama-4-maverick**: G1 exact fix (51.0)
- **nvidia/nemotron-3.5-lightning**: G1 exact fix (49.1)
- **bytedance-seed/seed-1.6-flash**: G1 exact fix (54.6)
- **qwen/qwen3-235b-a22b-2507**: G1 exact fix (54.5)
