# Benchmark report — tib-prompts3-2026-12-09-judged

Generated 2026-12-09 12:55 · judge: claude-session · prompts:  · git 53992a53

Three scores per answer, all 0–100: **Auto** (the computer's checks), **Judge** (Claude reading the answer against JUDGE_GUIDE.md) and **Combined** = 70% Judge + 30% Auto. Failed or unparsable answers score 0 on all three; a wrong-language answer is capped at 20. Rankings use Combined. Overall = the three tasks averaged equally. Scores on unreviewed Tibetan cases are provisional until native review.

## Overall (all tasks)

| # | Model | Combined | Judge | Auto | Grammar | Short | Medium | Long | Failed | Median s | p90 s | $ / 1k req |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | deepseek-v4.1-flash-1017@v0/app | **94.3** | 96.4 | 89.5 | 94.3 | 98.7 | 93.9 | 90.5 | 0 | 2.7 | 3.4 | 0.13 |
| 2 | deepseek-v4.1-flash-1017@v9/app | **94.1** | 96.2 | 89.4 | 94.1 | 98.3 | 93.7 | 90.6 | 0 | 2.5 | 3.2 | 0.16 |
| 3 | deepseek-v4.1-flash-1017@v10/app | **94.1** | 96.2 | 89.2 | 94.1 | 98.3 | 93.6 | 90.6 | 0 | 2.5 | 3.2 | 0.16 |
| 4 | deepseek-v4.1-flash-1017/app | **94.0** | 96.1 | 89.2 | 94.0 | 98.3 | 93.9 | 89.9 | 2 | 2.7 | 3.3 | 0.16 |

## Grammar

| # | Model | Combined | Judge | Auto | Short | Medium | Long | JG1 Errors fixed | JG2 No harm | JG3 Meaning & voice kept | JG4 Final text quality | G1 Exact fix | G2 Errors found | G3 No wrong edits | G6 Language & orthography | G7 Minimal edit | G4 Clean text untouched | Failed |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | deepseek-v4.1-flash-1017@v0/app | **94.3** | 96.4 | 89.5 | 98.7 | 93.9 | 90.5 | 94.5 | 97.9 | 99.3 | 95.0 | 73.6 | 92.9 | 97.7 | 94.8 | 99.7 | changed 4% | 0 |
| 2 | deepseek-v4.1-flash-1017@v9/app | **94.1** | 96.2 | 89.4 | 98.3 | 93.7 | 90.6 | 94.3 | 97.6 | 99.1 | 94.8 | 73.0 | 92.8 | 97.7 | 94.8 | 99.7 | changed 3% | 0 |
| 3 | deepseek-v4.1-flash-1017@v10/app | **94.1** | 96.2 | 89.2 | 98.3 | 93.6 | 90.6 | 94.7 | 97.0 | 99.1 | 95.0 | 73.0 | 93.2 | 97.4 | 94.8 | 99.6 | changed 6% | 0 |
| 4 | deepseek-v4.1-flash-1017/app | **94.0** | 96.1 | 89.2 | 98.3 | 93.9 | 89.9 | 94.6 | 97.7 | 99.2 | 95.1 | 73.5 | 92.8 | 97.3 | 94.8 | 99.6 | changed 3% | 2 |

Flags: deepseek-v4.1-flash-1017@v0/app: bo_missing_tsheg×147, bo_shad_after_ga×5; deepseek-v4.1-flash-1017@v9/app: bo_missing_tsheg×147, bo_shad_after_ga×5; deepseek-v4.1-flash-1017@v10/app: bo_missing_tsheg×147, bo_shad_after_ga×5; deepseek-v4.1-flash-1017/app: bo_missing_tsheg×147, bo_shad_after_ga×5, format_failure×2

## Speed and cost: listed vs measured

Listed = the price the host publishes (OpenRouter: cheapest / median across its hosts; vendors: models.json). Measured = what this run saw. Latency is the full response time (the app does not stream). "Billed ÷ list" > 1 means a request cost more than the list price predicts, e.g. hidden reasoning tokens or a pricier host.

Tokens are averages per request. Output total = answer + reasoning; both are billed at the output rate.

| Model | Listed $/1M in · out | Hosts (quant.) | Avg in | Output total | Answer | Reasoning | Median out tok/s | Median s | p90 s | Retried | $ / 1k req | Billed ÷ list | Served by |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| deepseek-v4.1-flash-1017@v0/app | – | 1 (vendor) | 1894.9 | 385.5 | 385.5 | 0.0 | – | 2.7 | 3.4 | 0% | 0.13 (provider) | 92661775360.00 | null 734 |
| deepseek-v4.1-flash-1017@v9/app | – | 1 (vendor) | 1961.1 | 385.5 | 385.5 | 0.0 | – | 2.5 | 3.2 | 0% | 0.16 (provider) | 120619897440.00 | null 734 |
| deepseek-v4.1-flash-1017@v10/app | – | 1 (vendor) | 1815.8 | 381.3 | 381.3 | 0.0 | – | 2.5 | 3.2 | 0% | 0.16 (provider) | 119571332720.00 | null 734 |
| deepseek-v4.1-flash-1017/app | – | 1 (vendor) | 1890.5 | 383.6 | 383.6 | 0.0 | – | 2.7 | 3.3 | 0% | 0.16 (provider) | 118024947600.00 | null 732 |

## Weakest criterion per model

- **deepseek-v4.1-flash-1017@v0/app**: Grammar: Exact fix (73.6)
- **deepseek-v4.1-flash-1017@v9/app**: Grammar: Exact fix (73.0)
- **deepseek-v4.1-flash-1017@v10/app**: Grammar: Exact fix (73.0)
- **deepseek-v4.1-flash-1017/app**: Grammar: Exact fix (73.5)
