# Benchmark report — monlam-grammar-2026-11-06

Generated 2026-11-10 03:08 · judge: claude-session · prompts: grammar@a4a0adf2a1ef, translation@8755509b8984, tone@2fe1f73a6ef6, humanize@a51b0964dcf9 · git 64ac39f3

Three scores per answer, all 0–100: **Auto** (the computer's checks), **Judge** (Claude reading the answer against JUDGE_GUIDE.md) and **Combined** = 70% Judge + 30% Auto. Failed or unparsable answers score 0 on all three; a wrong-language answer is capped at 20. Rankings use Combined. Overall = the three tasks averaged equally. Scores on unreviewed Tibetan cases are provisional until native review.

## Overall (all tasks)

| # | Model | Combined | Judge | Auto | Grammar | Short | Medium | Long | Failed | Median s | p90 s | $ / 1k req |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | melong-2.5 | **83.3** | 88.0 | 72.5 | 83.3 | 91.5 | 81.2 | 78.1 | 0 | 4.9 | 12.5 | 0.55 |
| 2 | melong-2.8 | **49.5** | 51.4 | 45.1 | 49.5 | 88.5 | 43.8 | 18.2 | 324 | 1.4 | 1.7 | 1.34 |

## Grammar

| # | Model | Combined | Judge | Auto | Short | Medium | Long | JG1 Errors fixed | JG2 No harm | JG3 Meaning & voice kept | JG4 Final text quality | G1 Exact fix | G2 Errors found | G3 No wrong edits | G6 Language & orthography | G7 Minimal edit | G4 Clean text untouched | Failed |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | melong-2.5 | **83.3** | 88.0 | 72.5 | 91.5 | 81.2 | 78.1 | 84.5 | 87.9 | 96.6 | 85.6 | 41.8 | 78.2 | 90.6 | 93.8 | 98.7 | changed 43% | 0 |
| 2 | melong-2.8 | **49.5** | 51.4 | 45.1 | 88.5 | 43.8 | 18.2 | 88.5 | 93.3 | 97.8 | 90.4 | 57.1 | 82.7 | 94.5 | 96.0 | 98.8 | changed 21% | 324 |

Flags: melong-2.5: bo_missing_tsheg×147, bo_shad_after_ga×34, bo_tsheg_before_shad×1; melong-2.8: bo_missing_tsheg×55, bo_tsheg_before_shad×1, bo_shad_after_ga×10, format_failure×324

## Speed and cost: listed vs measured

Listed = the price the host publishes (OpenRouter: cheapest / median across its hosts; vendors: models.json). Measured = what this run saw. Latency is the full response time (the app does not stream). "Billed ÷ list" > 1 means a request cost more than the list price predicts, e.g. hidden reasoning tokens or a pricier host.

Tokens are averages per request. Output total = answer + reasoning; both are billed at the output rate.

| Model | Listed $/1M in · out | Hosts (quant.) | Avg in | Output total | Answer | Reasoning | Median out tok/s | Median s | p90 s | Retried | $ / 1k req | Billed ÷ list | Served by |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| melong-2.5 | – · – | 1 (vendor) | 1334.4 | 242.6 | 242.6 | 0.0 | 39.2 | 4.9 | 12.5 | 4% | 0.55 (provider) | 406031740000.00 | monlam#key3 260, monlam#key2 244, monlam#key1 230 |
| melong-2.8 | – · – | 1 (vendor) | 1248.3 | 152.1 | 152.1 | 0.0 | 41.5 | 1.4 | 1.7 | 9% | 1.34 (provider) | 552049440000.00 | monlam#key1 140, monlam#key3 137, monlam#key2 133 |

## Weakest criterion per model

- **melong-2.5**: Grammar: Exact fix (41.8)
- **melong-2.8**: Grammar: Exact fix (57.1)
