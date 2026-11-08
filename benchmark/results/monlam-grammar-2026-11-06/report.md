# Benchmark report — monlam-grammar-2026-11-06

Generated 2026-11-08 17:44 · judge: claude-session · prompts: grammar@a4a0adf2a1ef, translation@8755509b8984, tone@2fe1f73a6ef6, humanize@a51b0964dcf9 · git c03c7bd8

Three scores per answer, all 0–100: **Auto** (the computer's checks), **Judge** (Claude reading the answer against JUDGE_GUIDE.md) and **Combined** = 70% Judge + 30% Auto. Failed or unparsable answers score 0 on all three; a wrong-language answer is capped at 20. Rankings use Combined. Overall = the three tasks averaged equally. Scores on unreviewed Tibetan cases are provisional until native review.

## Overall (all tasks)

| # | Model | Combined | Judge | Auto | Grammar | Short | Medium | Long | Failed | Median s | p90 s | $ / 1k req |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | melong-2.5 | **69.5** | 72.9 | 61.5 | 69.5 | 91.5 | 79.4 | 23.7 | 126 | 3.9 | 8.1 | 0.47 |
| 2 | melong-2.8 | **49.5** | 51.4 | 45.1 | 49.5 | 88.5 | 43.8 | 18.2 | 324 | 1.4 | 1.7 | 1.34 |

## Grammar

| # | Model | Combined | Judge | Auto | Short | Medium | Long | JG1 Errors fixed | JG2 No harm | JG3 Meaning & voice kept | JG4 Final text quality | G1 Exact fix | G2 Errors found | G3 No wrong edits | G6 Language & orthography | G7 Minimal edit | G4 Clean text untouched | Failed |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | melong-2.5 | **69.5** | 72.9 | 61.5 | 91.5 | 79.4 | 23.7 | 86.4 | 89.1 | 96.9 | 87.8 | 49.0 | 79.1 | 90.0 | 95.6 | 98.5 | changed 35% | 126 |
| 2 | melong-2.8 | **49.5** | 51.4 | 45.1 | 88.5 | 43.8 | 18.2 | 88.5 | 93.3 | 97.8 | 90.4 | 57.1 | 82.7 | 94.5 | 96.0 | 98.8 | changed 21% | 324 |

Flags: melong-2.5: bo_missing_tsheg×83, bo_shad_after_ga×13, bo_tsheg_before_shad×1, format_failure×126; melong-2.8: bo_missing_tsheg×55, bo_tsheg_before_shad×1, bo_shad_after_ga×10, format_failure×324

## Speed and cost: listed vs measured

Listed = the price the host publishes (OpenRouter: cheapest / median across its hosts; vendors: models.json). Measured = what this run saw. Latency is the full response time (the app does not stream). "Billed ÷ list" > 1 means a request cost more than the list price predicts, e.g. hidden reasoning tokens or a pricier host.

Tokens are averages per request. Output total = answer + reasoning; both are billed at the output rate.

| Model | Listed $/1M in · out | Hosts (quant.) | Avg in | Output total | Answer | Reasoning | Median out tok/s | Median s | p90 s | Retried | $ / 1k req | Billed ÷ list | Served by |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| melong-2.5 | – · – | 1 (vendor) | 1255.9 | 163.7 | 163.7 | 0.0 | 35.3 | 3.9 | 8.1 | 5% | 0.47 (provider) | 262392240000.00 | monlam#key3 201, monlam#key2 184, monlam#key1 170 |
| melong-2.8 | – · – | 1 (vendor) | 1248.3 | 152.1 | 152.1 | 0.0 | 41.5 | 1.4 | 1.7 | 9% | 1.34 (provider) | 552049440000.00 | monlam#key1 140, monlam#key3 137, monlam#key2 133 |

## Weakest criterion per model

- **melong-2.5**: Grammar: Exact fix (49.0)
- **melong-2.8**: Grammar: Exact fix (57.1)
