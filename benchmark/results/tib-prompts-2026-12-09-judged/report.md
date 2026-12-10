# Benchmark report — tib-prompts-2026-12-09-judged

Generated 2026-12-09 12:36 · judge: claude-session · prompts:  · git 53992a53

Three scores per answer, all 0–100: **Auto** (the computer's checks), **Judge** (Claude reading the answer against JUDGE_GUIDE.md) and **Combined** = 70% Judge + 30% Auto. Failed or unparsable answers score 0 on all three; a wrong-language answer is capped at 20. Rankings use Combined. Overall = the three tasks averaged equally. Scores on unreviewed Tibetan cases are provisional until native review.

## Overall (all tasks)

| # | Model | Combined | Judge | Auto | Grammar | Short | Medium | Long | Failed | Median s | p90 s | $ / 1k req |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | deepseek-v4.1-flash-1017@v4b/app | **94.4** | 96.4 | 89.6 | 94.4 | 97.9 | 94.2 | 91.1 | 0 | 2.5 | 3.2 | 0.16 |
| 2 | deepseek-v4.1-flash-1017@v7/app | **94.4** | 96.5 | 89.5 | 94.4 | 98.5 | 94.6 | 90.1 | 1 | 2.6 | 3.1 | 0.16 |
| 3 | deepseek-v4.1-flash-1017@v0/app | **94.3** | 96.4 | 89.5 | 94.3 | 98.7 | 94.0 | 90.4 | 0 | 2.7 | 3.4 | 0.13 |
| 4 | deepseek-v4.1-flash-1017@v8/app | **94.2** | 96.3 | 89.5 | 94.2 | 98.9 | 93.9 | 90.0 | 2 | 2.6 | 3.2 | 0.16 |
| 5 | deepseek-v4.1-flash-1017@v5b/app | **94.1** | 96.1 | 89.2 | 94.1 | 98.4 | 93.6 | 90.4 | 0 | 2.5 | 3.2 | 0.16 |
| 6 | deepseek-v4.1-flash-1017/app | **94.0** | 96.1 | 89.2 | 94.0 | 98.4 | 93.9 | 90.0 | 2 | 2.7 | 3.3 | 0.16 |
| 7 | deepseek-v4.1-flash-1017@v6/app | **88.1** | 91.0 | 81.3 | 88.1 | 95.2 | 88.6 | 80.3 | 4 | 3.0 | 3.7 | 0.20 |

## Grammar

| # | Model | Combined | Judge | Auto | Short | Medium | Long | JG1 Errors fixed | JG2 No harm | JG3 Meaning & voice kept | JG4 Final text quality | G1 Exact fix | G2 Errors found | G3 No wrong edits | G6 Language & orthography | G7 Minimal edit | G4 Clean text untouched | Failed |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | deepseek-v4.1-flash-1017@v4b/app | **94.4** | 96.4 | 89.6 | 97.9 | 94.2 | 91.1 | 94.5 | 98.0 | 99.5 | 94.9 | 74.1 | 92.8 | 97.9 | 94.8 | 99.6 | changed 4% | 0 |
| 2 | deepseek-v4.1-flash-1017@v7/app | **94.4** | 96.5 | 89.5 | 98.5 | 94.6 | 90.1 | 95.1 | 97.7 | 99.4 | 95.1 | 73.7 | 93.3 | 97.8 | 94.8 | 99.6 | changed 4% | 1 |
| 3 | deepseek-v4.1-flash-1017@v0/app | **94.3** | 96.4 | 89.5 | 98.7 | 94.0 | 90.4 | 94.6 | 97.9 | 99.3 | 94.9 | 73.6 | 92.9 | 97.7 | 94.8 | 99.7 | changed 4% | 0 |
| 4 | deepseek-v4.1-flash-1017@v8/app | **94.2** | 96.3 | 89.5 | 98.9 | 93.9 | 90.0 | 94.9 | 97.8 | 99.3 | 95.0 | 73.8 | 93.3 | 97.5 | 94.8 | 99.7 | changed 3% | 2 |
| 5 | deepseek-v4.1-flash-1017@v5b/app | **94.1** | 96.1 | 89.2 | 98.4 | 93.6 | 90.4 | 94.5 | 97.2 | 99.2 | 94.6 | 72.9 | 93.0 | 97.4 | 94.8 | 99.6 | changed 4% | 0 |
| 6 | deepseek-v4.1-flash-1017/app | **94.0** | 96.1 | 89.2 | 98.4 | 93.9 | 90.0 | 94.6 | 97.7 | 99.3 | 94.9 | 73.5 | 92.8 | 97.3 | 94.8 | 99.6 | changed 3% | 2 |
| 7 | deepseek-v4.1-flash-1017@v6/app | **88.1** | 91.0 | 81.3 | 95.2 | 88.6 | 80.3 | 91.1 | 89.7 | 97.0 | 89.1 | 56.7 | 88.7 | 93.5 | 94.8 | 99.1 | changed 19% | 4 |

Flags: deepseek-v4.1-flash-1017@v4b/app: bo_missing_tsheg×147, bo_shad_after_ga×5; deepseek-v4.1-flash-1017@v7/app: bo_missing_tsheg×146, bo_shad_after_ga×5, format_failure×1; deepseek-v4.1-flash-1017@v0/app: bo_missing_tsheg×147, bo_shad_after_ga×5; deepseek-v4.1-flash-1017@v8/app: bo_missing_tsheg×146, bo_shad_after_ga×5, format_failure×2; deepseek-v4.1-flash-1017@v5b/app: bo_missing_tsheg×147, bo_shad_after_ga×5; deepseek-v4.1-flash-1017/app: bo_missing_tsheg×147, bo_shad_after_ga×5, format_failure×2; deepseek-v4.1-flash-1017@v6/app: bo_missing_tsheg×146, bo_shad_after_ga×6, format_failure×4

## Speed and cost: listed vs measured

Listed = the price the host publishes (OpenRouter: cheapest / median across its hosts; vendors: models.json). Measured = what this run saw. Latency is the full response time (the app does not stream). "Billed ÷ list" > 1 means a request cost more than the list price predicts, e.g. hidden reasoning tokens or a pricier host.

Tokens are averages per request. Output total = answer + reasoning; both are billed at the output rate.

| Model | Listed $/1M in · out | Hosts (quant.) | Avg in | Output total | Answer | Reasoning | Median out tok/s | Median s | p90 s | Retried | $ / 1k req | Billed ÷ list | Served by |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| deepseek-v4.1-flash-1017@v4b/app | – | 1 (vendor) | 2121.5 | 381.3 | 381.3 | 0.0 | – | 2.5 | 3.2 | 0% | 0.16 (provider) | 114794436400.00 | null 734 |
| deepseek-v4.1-flash-1017@v7/app | – | 1 (vendor) | 1680.2 | 380.5 | 380.5 | 0.0 | – | 2.6 | 3.1 | 0% | 0.16 (provider) | 117939922800.00 | null 733 |
| deepseek-v4.1-flash-1017@v0/app | – | 1 (vendor) | 1894.9 | 385.5 | 385.5 | 0.0 | – | 2.7 | 3.4 | 0% | 0.13 (provider) | 92661775360.00 | null 734 |
| deepseek-v4.1-flash-1017@v8/app | – | 1 (vendor) | 2364.3 | 383.8 | 383.8 | 0.0 | – | 2.6 | 3.2 | 0% | 0.16 (provider) | 113933518160.00 | null 732 |
| deepseek-v4.1-flash-1017@v5b/app | – | 1 (vendor) | 2596.9 | 381.3 | 381.3 | 0.0 | – | 2.5 | 3.2 | 0% | 0.16 (provider) | 115484685680.00 | null 734 |
| deepseek-v4.1-flash-1017/app | – | 1 (vendor) | 1890.5 | 383.6 | 383.6 | 0.0 | – | 2.7 | 3.3 | 0% | 0.16 (provider) | 118024947600.00 | null 732 |
| deepseek-v4.1-flash-1017@v6/app | – | 1 (vendor) | 2165.0 | 497.8 | 497.8 | 0.0 | – | 3.0 | 3.7 | 0% | 0.20 (provider) | 143325607600.00 | null 730 |

## Weakest criterion per model

- **deepseek-v4.1-flash-1017@v4b/app**: Grammar: Exact fix (74.1)
- **deepseek-v4.1-flash-1017@v7/app**: Grammar: Exact fix (73.7)
- **deepseek-v4.1-flash-1017@v0/app**: Grammar: Exact fix (73.6)
- **deepseek-v4.1-flash-1017@v8/app**: Grammar: Exact fix (73.8)
- **deepseek-v4.1-flash-1017@v5b/app**: Grammar: Exact fix (72.9)
- **deepseek-v4.1-flash-1017/app**: Grammar: Exact fix (73.5)
- **deepseek-v4.1-flash-1017@v6/app**: Grammar: Exact fix (56.7)
