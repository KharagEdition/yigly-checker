# Benchmark report — tib-cost-2026-12-09-judged

Generated 2026-12-09 11:42 · judge: claude-session · prompts:  · git ad9f1dcd

Three scores per answer, all 0–100: **Auto** (the computer's checks), **Judge** (Claude reading the answer against JUDGE_GUIDE.md) and **Combined** = 70% Judge + 30% Auto. Failed or unparsable answers score 0 on all three; a wrong-language answer is capped at 20. Rankings use Combined. Overall = the three tasks averaged equally. Scores on unreviewed Tibetan cases are provisional until native review.

## Overall (all tasks)

| # | Model | Combined | Judge | Auto | Grammar | Short | Medium | Long | Failed | Median s | p90 s | $ / 1k req |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | deepseek-v4.1-flash-1017@cohere/gate-app | **94.5** | 96.5 | 89.8 | 94.5 | 98.6 | 93.9 | 91.2 | 0 | 2.6 | 3.6 | 0.12 |
| 2 | deepseek-v4.1-flash-1017@sail/gate-app | **94.4** | 96.4 | 89.7 | 94.4 | 98.2 | 94.0 | 91.2 | 0 | 2.2 | 3.2 | 0.08 |
| 3 | deepseek-v4.1-flash-1017@sail/app | **94.4** | 96.4 | 89.6 | 94.4 | 98.2 | 94.0 | 91.2 | 0 | 2.3 | 3.2 | 0.09 |
| 4 | deepseek-v4.1-flash-1017@cohere/app | **94.3** | 96.4 | 89.4 | 94.3 | 98.6 | 93.8 | 90.8 | 0 | 2.8 | 3.6 | 0.13 |
| 5 | deepseek-v4.1-flash-1017@v1/gate-app | **94.3** | 96.4 | 89.5 | 94.3 | 98.4 | 93.8 | 91.0 | 0 | 2.4 | 3.2 | 0.14 |
| 6 | deepseek-v4.1-flash-1017/gate-app | **94.2** | 96.2 | 89.4 | 94.2 | 98.4 | 93.9 | 90.3 | 2 | 2.4 | 3.3 | 0.15 |
| 7 | deepseek-v4.1-flash-1017@v1/app | **94.1** | 96.3 | 88.9 | 94.1 | 98.4 | 93.7 | 90.4 | 0 | 2.6 | 3.2 | 0.16 |
| 8 | deepseek-v4.1-flash-1017/app | **94.1** | 96.2 | 89.2 | 94.1 | 98.4 | 93.9 | 90.0 | 2 | 2.7 | 3.3 | 0.16 |
| 9 | deepseek-v4.1-flash/app | **93.9** | 96.0 | 89.0 | 93.9 | 98.0 | 93.6 | 90.3 | 0 | 2.0 | 3.1 | 0.23 |
| 10 | deepseek-v4.1-flash/gate-app | **93.9** | 96.0 | 89.0 | 93.9 | 98.0 | 93.6 | 90.3 | 0 | 1.9 | 3.1 | 0.21 |
| 11 | deepseek-v4.1-flash-1017@v2/gate-app | **93.9** | 95.8 | 89.3 | 93.9 | 98.3 | 94.0 | 89.3 | 3 | 2.5 | 3.1 | 0.14 |
| 12 | deepseek-v4.1-flash-1017@v3/gate-app | **93.8** | 96.0 | 88.9 | 93.8 | 98.1 | 93.8 | 89.7 | 1 | 2.4 | 3.3 | 0.15 |
| 13 | deepseek-v4.1-flash-1017@sail/gate-rules-first | **93.8** | 95.8 | 89.0 | 93.8 | 98.4 | 93.4 | 89.7 | 1 | 2.1 | 3.1 | 0.08 |
| 14 | deepseek-v4.1-flash-1017@sail/rules-first | **93.7** | 95.8 | 88.9 | 93.7 | 98.4 | 93.4 | 89.5 | 1 | 2.1 | 3.1 | 0.09 |
| 15 | deepseek-v4.1-flash-1017@v2/app | **93.7** | 95.7 | 89.1 | 93.7 | 98.3 | 93.8 | 88.8 | 4 | 2.6 | 3.2 | 0.15 |
| 16 | deepseek-v4.1-flash-1017@v3/app | **93.7** | 95.8 | 88.7 | 93.7 | 98.1 | 93.7 | 89.3 | 2 | 2.6 | 3.3 | 0.16 |
| 17 | deepseek-v4.1-flash-1017@cohere/gate-rules-first | **93.6** | 95.7 | 88.7 | 93.6 | 97.9 | 93.1 | 90.0 | 1 | 2.4 | 3.1 | 0.11 |
| 18 | deepseek-v4.1-flash-1017/gate-rules-first | **93.6** | 95.7 | 88.8 | 93.6 | 98.2 | 93.2 | 89.7 | 1 | 2.3 | 3.1 | 0.14 |
| 19 | deepseek-v4.1-flash-1017@v1/gate-rules-first | **93.5** | 95.6 | 88.8 | 93.5 | 98.2 | 93.2 | 89.4 | 2 | 2.3 | 3.1 | 0.14 |
| 20 | deepseek-v4.1-flash-1017@cohere/rules-first | **93.5** | 95.7 | 88.5 | 93.5 | 97.9 | 93.0 | 89.8 | 1 | 2.6 | 3.1 | 0.12 |
| 21 | deepseek-v4.1-flash-1017/rules-first | **93.5** | 95.6 | 88.4 | 93.5 | 98.2 | 93.1 | 89.3 | 1 | 2.4 | 3.1 | 0.15 |
| 22 | deepseek-v4.1-flash-1017@v1/rules-first | **93.4** | 95.5 | 88.3 | 93.4 | 98.2 | 93.1 | 88.9 | 2 | 2.5 | 3.1 | 0.16 |
| 23 | deepseek-v4.1-flash/gate-rules-first | **92.9** | 95.2 | 87.4 | 92.9 | 98.1 | 92.2 | 88.5 | 0 | 1.7 | 3.1 | 0.20 |
| 24 | deepseek-v4.1-flash/rules-first | **92.9** | 95.2 | 87.4 | 92.9 | 98.1 | 92.2 | 88.5 | 0 | 1.8 | 3.1 | 0.22 |
| 25 | deepseek-v4.1-flash-1017@v3/gate-rules-first | **92.6** | 94.8 | 87.5 | 92.6 | 97.6 | 92.1 | 88.4 | 2 | 2.3 | 3.1 | 0.13 |
| 26 | deepseek-v4.1-flash-1017@v3/rules-first | **92.4** | 94.7 | 87.2 | 92.4 | 97.6 | 92.0 | 87.9 | 3 | 2.4 | 3.1 | 0.14 |
| 27 | deepseek-v4.1-flash-1017@v2/gate-rules-first | **92.4** | 94.5 | 87.4 | 92.4 | 97.3 | 92.8 | 87.0 | 6 | 2.3 | 3.1 | 0.13 |
| 28 | deepseek-v4-flash/gate-app | **92.2** | 94.8 | 86.2 | 92.2 | 97.6 | 90.7 | 88.9 | 0 | 1.8 | 3.1 | 0.14 |
| 29 | deepseek-v4.1-flash-1017@v2/rules-first | **92.2** | 94.3 | 87.1 | 92.2 | 97.3 | 92.7 | 86.5 | 7 | 2.5 | 3.1 | 0.15 |
| 30 | hy4-flash/gate-app | **92.1** | 94.5 | 86.4 | 92.1 | 96.1 | 91.9 | 88.4 | 2 | 3.0 | 4.4 | 0.28 |
| 31 | deepseek-v4-flash/app | **91.9** | 94.7 | 85.6 | 91.9 | 97.4 | 90.4 | 88.5 | 0 | 1.9 | 3.2 | 0.15 |
| 32 | hy4-flash/app | **91.7** | 94.3 | 85.7 | 91.7 | 95.9 | 91.5 | 87.9 | 2 | 3.1 | 4.5 | 0.30 |
| 33 | hy4-flash/gate-rules-first | **91.2** | 93.7 | 85.5 | 91.2 | 95.9 | 91.4 | 86.3 | 6 | 3.0 | 3.1 | 0.27 |
| 34 | hy4-flash/rules-first | **91.0** | 93.6 | 85.1 | 91.0 | 95.9 | 91.2 | 86.0 | 6 | 3.1 | 3.2 | 0.29 |
| 35 | deepseek-v4-flash/gate-rules-first | **90.7** | 93.3 | 84.6 | 90.7 | 96.2 | 89.0 | 87.5 | 2 | 1.7 | 3.1 | 0.12 |
| 36 | ling-3.0-flash@ant/gate-app | **90.6** | 92.6 | 85.8 | 90.6 | 94.4 | 90.8 | 86.4 | 0 | 2.7 | 3.7 | 0.07 |
| 37 | hy3/gate-app | **90.5** | 93.0 | 84.8 | 90.5 | 96.0 | 91.2 | 84.2 | 0 | 3.1 | 4.5 | 0.29 |
| 38 | hy3/gate-rules-first | **90.5** | 92.8 | 85.2 | 90.5 | 96.1 | 91.4 | 83.8 | 0 | 3.1 | 3.2 | 0.27 |
| 39 | deepseek-v4-flash/rules-first | **90.4** | 93.2 | 84.0 | 90.4 | 96.0 | 88.7 | 87.1 | 2 | 1.8 | 3.1 | 0.13 |
| 40 | ling-3.0-flash@ant/app | **90.2** | 92.4 | 85.0 | 90.2 | 94.4 | 90.2 | 86.0 | 0 | 2.9 | 3.7 | 0.08 |
| 41 | hy3/app | **89.8** | 92.6 | 83.1 | 89.8 | 96.0 | 90.5 | 82.6 | 0 | 3.1 | 4.5 | 0.31 |
| 42 | hy3/rules-first | **89.7** | 92.3 | 83.5 | 89.7 | 96.1 | 90.6 | 82.2 | 0 | 3.1 | 3.2 | 0.30 |
| 43 | rules-only | **89.5** | 92.4 | 82.8 | 89.5 | 94.7 | 88.3 | 86.0 | 0 | 0.0 | 0.0 | 0.00 |
| 44 | qwen3.7-flash/gate-rules-first | **89.0** | 91.8 | 82.5 | 89.0 | 94.5 | 87.5 | 85.6 | 0 | 3.0 | 3.1 | 0.09 |
| 45 | qwen3.7-flash/gate-app | **89.0** | 91.8 | 82.3 | 89.0 | 93.0 | 87.6 | 86.8 | 0 | 3.1 | 3.9 | 0.09 |
| 46 | qwen3.7-flash/app | **88.2** | 91.5 | 80.7 | 88.2 | 92.6 | 86.7 | 85.9 | 0 | 3.1 | 3.9 | 0.10 |
| 47 | qwen3.7-flash/rules-first | **88.1** | 91.3 | 80.7 | 88.1 | 94.5 | 86.3 | 84.2 | 0 | 3.1 | 3.1 | 0.09 |
| 48 | ling-3.0-flash@ant/gate-rules-first | **86.8** | 89.5 | 80.5 | 86.8 | 91.2 | 86.1 | 83.5 | 0 | 2.4 | 3.1 | 0.07 |
| 49 | ling-3.0-flash@ant/rules-first | **86.4** | 89.3 | 79.8 | 86.4 | 91.2 | 85.4 | 83.0 | 0 | 2.5 | 3.1 | 0.07 |

## Grammar

| # | Model | Combined | Judge | Auto | Short | Medium | Long | JG1 Errors fixed | JG2 No harm | JG3 Meaning & voice kept | JG4 Final text quality | G1 Exact fix | G2 Errors found | G3 No wrong edits | G6 Language & orthography | G7 Minimal edit | G4 Clean text untouched | Failed |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | deepseek-v4.1-flash-1017@cohere/gate-app | **94.5** | 96.5 | 89.8 | 98.6 | 93.9 | 91.2 | 94.6 | 98.0 | 99.3 | 95.0 | 73.6 | 92.8 | 97.7 | 94.8 | 99.7 | changed 0% | 0 |
| 2 | deepseek-v4.1-flash-1017@sail/gate-app | **94.4** | 96.4 | 89.7 | 98.2 | 94.0 | 91.2 | 94.6 | 98.0 | 99.3 | 94.9 | 73.5 | 92.8 | 97.6 | 94.8 | 99.6 | changed 0% | 0 |
| 3 | deepseek-v4.1-flash-1017@sail/app | **94.4** | 96.4 | 89.6 | 98.2 | 94.0 | 91.2 | 94.6 | 98.0 | 99.3 | 94.9 | 73.5 | 92.8 | 97.6 | 94.8 | 99.6 | changed 1% | 0 |
| 4 | deepseek-v4.1-flash-1017@cohere/app | **94.3** | 96.4 | 89.4 | 98.6 | 93.8 | 90.8 | 94.6 | 97.9 | 99.3 | 95.0 | 73.6 | 92.8 | 97.7 | 94.8 | 99.7 | changed 4% | 0 |
| 5 | deepseek-v4.1-flash-1017@v1/gate-app | **94.3** | 96.4 | 89.5 | 98.4 | 93.8 | 91.0 | 94.7 | 97.7 | 99.2 | 95.0 | 72.7 | 92.9 | 97.5 | 94.8 | 99.6 | changed 0% | 0 |
| 6 | deepseek-v4.1-flash-1017/gate-app | **94.2** | 96.2 | 89.4 | 98.4 | 93.9 | 90.3 | 94.6 | 97.8 | 99.3 | 95.0 | 73.5 | 92.8 | 97.3 | 94.8 | 99.6 | changed 0% | 2 |
| 7 | deepseek-v4.1-flash-1017@v1/app | **94.1** | 96.3 | 88.9 | 98.4 | 93.7 | 90.4 | 94.6 | 97.6 | 99.2 | 94.9 | 72.7 | 92.9 | 97.5 | 94.8 | 99.6 | changed 7% | 0 |
| 8 | deepseek-v4.1-flash-1017/app | **94.1** | 96.2 | 89.2 | 98.4 | 93.9 | 90.0 | 94.6 | 97.8 | 99.3 | 95.0 | 73.5 | 92.8 | 97.3 | 94.8 | 99.6 | changed 3% | 2 |
| 9 | deepseek-v4.1-flash/app | **93.9** | 96.0 | 89.0 | 98.0 | 93.6 | 90.3 | 93.5 | 98.4 | 99.4 | 94.3 | 72.0 | 91.3 | 97.6 | 94.8 | 99.6 | changed 0% | 0 |
| 10 | deepseek-v4.1-flash/gate-app | **93.9** | 96.0 | 89.0 | 98.0 | 93.6 | 90.3 | 93.5 | 98.4 | 99.4 | 94.3 | 72.0 | 91.3 | 97.6 | 94.8 | 99.6 | changed 0% | 0 |
| 11 | deepseek-v4.1-flash-1017@v2/gate-app | **93.9** | 95.8 | 89.3 | 98.3 | 94.0 | 89.3 | 94.5 | 97.6 | 99.2 | 94.6 | 73.5 | 92.8 | 97.2 | 94.9 | 99.6 | changed 0% | 3 |
| 12 | deepseek-v4.1-flash-1017@v3/gate-app | **93.8** | 96.0 | 88.9 | 98.1 | 93.8 | 89.7 | 93.8 | 98.1 | 99.1 | 94.5 | 72.4 | 91.9 | 97.3 | 94.8 | 99.6 | changed 1% | 1 |
| 13 | deepseek-v4.1-flash-1017@sail/gate-rules-first | **93.8** | 95.8 | 89.0 | 98.4 | 93.4 | 89.7 | 92.9 | 98.8 | 99.5 | 94.1 | 72.7 | 91.6 | 97.0 | 94.8 | 99.6 | changed 0% | 1 |
| 14 | deepseek-v4.1-flash-1017@sail/rules-first | **93.7** | 95.8 | 88.9 | 98.4 | 93.4 | 89.5 | 92.9 | 98.7 | 99.5 | 94.1 | 72.7 | 91.6 | 97.0 | 94.8 | 99.6 | changed 1% | 1 |
| 15 | deepseek-v4.1-flash-1017@v2/app | **93.7** | 95.7 | 89.1 | 98.3 | 93.8 | 88.8 | 94.4 | 97.5 | 99.2 | 94.6 | 73.5 | 92.8 | 97.2 | 94.9 | 99.6 | changed 2% | 4 |
| 16 | deepseek-v4.1-flash-1017@v3/app | **93.7** | 95.8 | 88.7 | 98.1 | 93.7 | 89.3 | 93.8 | 98.1 | 99.1 | 94.5 | 72.4 | 91.9 | 97.3 | 94.8 | 99.6 | changed 3% | 2 |
| 17 | deepseek-v4.1-flash-1017@cohere/gate-rules-first | **93.6** | 95.7 | 88.7 | 97.9 | 93.1 | 90.0 | 92.9 | 98.5 | 99.4 | 94.1 | 71.9 | 91.5 | 96.7 | 94.8 | 99.5 | changed 0% | 1 |
| 18 | deepseek-v4.1-flash-1017/gate-rules-first | **93.6** | 95.7 | 88.8 | 98.2 | 93.2 | 89.7 | 93.0 | 98.3 | 99.4 | 94.0 | 72.1 | 91.7 | 96.6 | 94.8 | 99.5 | changed 0% | 1 |
| 19 | deepseek-v4.1-flash-1017@v1/gate-rules-first | **93.5** | 95.6 | 88.8 | 98.2 | 93.2 | 89.4 | 92.8 | 98.4 | 99.5 | 94.1 | 72.6 | 91.5 | 96.8 | 94.8 | 99.6 | changed 0% | 2 |
| 20 | deepseek-v4.1-flash-1017@cohere/rules-first | **93.5** | 95.7 | 88.5 | 97.9 | 93.0 | 89.8 | 92.8 | 98.4 | 99.4 | 94.1 | 71.9 | 91.5 | 96.7 | 94.8 | 99.5 | changed 3% | 1 |
| 21 | deepseek-v4.1-flash-1017/rules-first | **93.5** | 95.6 | 88.4 | 98.2 | 93.1 | 89.3 | 92.9 | 98.2 | 99.4 | 94.0 | 72.1 | 91.7 | 96.6 | 94.8 | 99.5 | changed 4% | 1 |
| 22 | deepseek-v4.1-flash-1017@v1/rules-first | **93.4** | 95.5 | 88.3 | 98.2 | 93.1 | 88.9 | 92.8 | 98.3 | 99.5 | 94.0 | 72.6 | 91.5 | 96.8 | 94.8 | 99.6 | changed 6% | 2 |
| 23 | deepseek-v4.1-flash/gate-rules-first | **92.9** | 95.2 | 87.4 | 98.1 | 92.2 | 88.5 | 91.2 | 99.0 | 99.7 | 93.0 | 68.7 | 89.6 | 96.3 | 94.8 | 99.5 | changed 0% | 0 |
| 24 | deepseek-v4.1-flash/rules-first | **92.9** | 95.2 | 87.4 | 98.1 | 92.2 | 88.5 | 91.2 | 99.0 | 99.7 | 93.0 | 68.7 | 89.6 | 96.3 | 94.8 | 99.5 | changed 0% | 0 |
| 25 | deepseek-v4.1-flash-1017@v3/gate-rules-first | **92.6** | 94.8 | 87.5 | 97.6 | 92.1 | 88.4 | 91.5 | 98.4 | 99.3 | 93.0 | 69.9 | 90.0 | 96.2 | 94.8 | 99.5 | changed 1% | 2 |
| 26 | deepseek-v4.1-flash-1017@v3/rules-first | **92.4** | 94.7 | 87.2 | 97.6 | 92.0 | 87.9 | 91.5 | 98.4 | 99.3 | 93.0 | 69.9 | 90.0 | 96.2 | 94.8 | 99.5 | changed 3% | 3 |
| 27 | deepseek-v4.1-flash-1017@v2/gate-rules-first | **92.4** | 94.5 | 87.4 | 97.3 | 92.8 | 87.0 | 92.5 | 97.6 | 99.3 | 93.3 | 69.9 | 91.1 | 96.5 | 94.8 | 99.4 | changed 0% | 6 |
| 28 | deepseek-v4-flash/gate-app | **92.2** | 94.8 | 86.2 | 97.6 | 90.7 | 88.9 | 92.3 | 96.5 | 99.1 | 92.7 | 64.8 | 89.6 | 95.6 | 94.8 | 99.4 | changed 0% | 0 |
| 29 | deepseek-v4.1-flash-1017@v2/rules-first | **92.2** | 94.3 | 87.1 | 97.3 | 92.7 | 86.5 | 92.4 | 97.6 | 99.3 | 93.3 | 69.9 | 91.1 | 96.5 | 94.8 | 99.4 | changed 2% | 7 |
| 30 | hy4-flash/gate-app | **92.1** | 94.5 | 86.4 | 96.1 | 91.9 | 88.4 | 93.8 | 94.8 | 98.3 | 93.1 | 65.9 | 90.7 | 96.0 | 94.8 | 99.3 | changed 1% | 2 |
| 31 | deepseek-v4-flash/app | **91.9** | 94.7 | 85.6 | 97.4 | 90.4 | 88.5 | 92.3 | 96.3 | 99.0 | 92.6 | 64.8 | 89.6 | 95.6 | 94.8 | 99.4 | changed 7% | 0 |
| 32 | hy4-flash/app | **91.7** | 94.3 | 85.7 | 95.9 | 91.5 | 87.9 | 93.6 | 94.5 | 98.2 | 92.9 | 65.9 | 90.7 | 96.0 | 94.8 | 99.3 | changed 10% | 2 |
| 33 | hy4-flash/gate-rules-first | **91.2** | 93.7 | 85.5 | 95.9 | 91.4 | 86.3 | 92.9 | 95.0 | 98.5 | 92.4 | 64.3 | 90.3 | 95.6 | 94.8 | 99.2 | changed 0% | 6 |
| 34 | hy4-flash/rules-first | **91.0** | 93.6 | 85.1 | 95.9 | 91.2 | 86.0 | 92.8 | 94.8 | 98.4 | 92.4 | 64.3 | 90.3 | 95.6 | 94.8 | 99.2 | changed 4% | 6 |
| 35 | deepseek-v4-flash/gate-rules-first | **90.7** | 93.3 | 84.6 | 96.2 | 89.0 | 87.5 | 88.6 | 97.9 | 99.6 | 90.8 | 62.9 | 86.7 | 94.9 | 94.8 | 99.4 | changed 0% | 2 |
| 36 | ling-3.0-flash@ant/gate-app | **90.6** | 92.6 | 85.8 | 94.4 | 90.8 | 86.4 | 92.0 | 92.8 | 96.1 | 90.2 | 63.7 | 89.7 | 95.7 | 94.8 | 99.2 | changed 1% | 0 |
| 37 | hy3/gate-app | **90.5** | 93.0 | 84.8 | 96.0 | 91.2 | 84.2 | 93.1 | 91.9 | 96.3 | 90.9 | 60.1 | 90.0 | 95.7 | 94.8 | 99.3 | changed 1% | 0 |
| 38 | hy3/gate-rules-first | **90.5** | 92.8 | 85.2 | 96.1 | 91.4 | 83.8 | 92.1 | 92.5 | 96.7 | 90.5 | 61.5 | 90.0 | 95.1 | 94.8 | 99.2 | changed 0% | 0 |
| 39 | deepseek-v4-flash/rules-first | **90.4** | 93.2 | 84.0 | 96.0 | 88.7 | 87.1 | 88.5 | 97.7 | 99.5 | 90.7 | 62.9 | 86.7 | 94.9 | 94.8 | 99.4 | changed 7% | 2 |
| 40 | ling-3.0-flash@ant/app | **90.2** | 92.4 | 85.0 | 94.4 | 90.2 | 86.0 | 91.7 | 92.4 | 96.0 | 89.9 | 63.7 | 89.7 | 95.7 | 94.8 | 99.2 | changed 10% | 0 |
| 41 | hy3/app | **89.8** | 92.6 | 83.1 | 96.0 | 90.5 | 82.6 | 92.8 | 91.2 | 96.0 | 90.6 | 60.1 | 90.0 | 95.7 | 94.8 | 99.3 | changed 22% | 0 |
| 42 | hy3/rules-first | **89.7** | 92.3 | 83.5 | 96.1 | 90.6 | 82.2 | 91.7 | 91.7 | 96.5 | 90.1 | 61.5 | 90.0 | 95.1 | 94.8 | 99.2 | changed 21% | 0 |
| 43 | rules-only | **89.5** | 92.4 | 82.8 | 94.7 | 88.3 | 86.0 | 84.6 | 99.9 | 100.0 | 88.9 | 59.1 | 82.6 | 94.6 | 94.7 | 99.3 | changed 0% | 0 |
| 44 | qwen3.7-flash/gate-rules-first | **89.0** | 91.8 | 82.5 | 94.5 | 87.5 | 85.6 | 89.8 | 92.6 | 97.1 | 88.9 | 55.9 | 86.8 | 93.7 | 94.8 | 99.0 | changed 1% | 0 |
| 45 | qwen3.7-flash/gate-app | **89.0** | 91.8 | 82.3 | 93.0 | 87.6 | 86.8 | 91.1 | 91.2 | 96.2 | 89.5 | 55.3 | 86.8 | 93.4 | 94.8 | 98.9 | changed 1% | 0 |
| 46 | qwen3.7-flash/app | **88.2** | 91.5 | 80.7 | 92.6 | 86.7 | 85.9 | 90.8 | 90.6 | 95.9 | 89.2 | 55.3 | 86.8 | 93.4 | 94.8 | 98.9 | changed 21% | 0 |
| 47 | qwen3.7-flash/rules-first | **88.1** | 91.3 | 80.7 | 94.5 | 86.3 | 84.2 | 89.4 | 91.8 | 96.8 | 88.5 | 55.9 | 86.8 | 93.7 | 94.8 | 99.0 | changed 24% | 0 |
| 48 | ling-3.0-flash@ant/gate-rules-first | **86.8** | 89.5 | 80.5 | 91.2 | 86.1 | 83.5 | 84.4 | 93.8 | 96.9 | 85.8 | 53.2 | 81.6 | 92.6 | 94.7 | 98.9 | changed 0% | 0 |
| 49 | ling-3.0-flash@ant/rules-first | **86.4** | 89.3 | 79.8 | 91.2 | 85.4 | 83.0 | 84.2 | 93.4 | 96.8 | 85.6 | 53.2 | 81.6 | 92.6 | 94.7 | 98.9 | changed 9% | 0 |

Flags: deepseek-v4.1-flash-1017@cohere/gate-app: bo_missing_tsheg×147, bo_shad_after_ga×5; deepseek-v4.1-flash-1017@sail/gate-app: bo_missing_tsheg×147, bo_shad_after_ga×5; deepseek-v4.1-flash-1017@sail/app: bo_missing_tsheg×147, bo_shad_after_ga×5; deepseek-v4.1-flash-1017@cohere/app: bo_missing_tsheg×147, bo_shad_after_ga×5; deepseek-v4.1-flash-1017@v1/gate-app: bo_missing_tsheg×147, bo_shad_after_ga×5; deepseek-v4.1-flash-1017/gate-app: bo_missing_tsheg×147, bo_shad_after_ga×5, format_failure×2; deepseek-v4.1-flash-1017@v1/app: bo_missing_tsheg×147, bo_shad_after_ga×5; deepseek-v4.1-flash-1017/app: bo_missing_tsheg×147, bo_shad_after_ga×5, format_failure×2; deepseek-v4.1-flash/app: bo_missing_tsheg×147, bo_shad_after_ga×5; deepseek-v4.1-flash/gate-app: bo_missing_tsheg×147, bo_shad_after_ga×5; deepseek-v4.1-flash-1017@v2/gate-app: bo_missing_tsheg×145, bo_shad_after_ga×5, format_failure×3; deepseek-v4.1-flash-1017@v3/gate-app: bo_missing_tsheg×146, bo_shad_after_ga×5, format_failure×1; deepseek-v4.1-flash-1017@sail/gate-rules-first: bo_missing_tsheg×147, bo_shad_after_ga×5, format_failure×1; deepseek-v4.1-flash-1017@sail/rules-first: bo_missing_tsheg×147, bo_shad_after_ga×5, format_failure×1; deepseek-v4.1-flash-1017@v2/app: bo_missing_tsheg×145, bo_shad_after_ga×5, format_failure×4; deepseek-v4.1-flash-1017@v3/app: bo_missing_tsheg×146, bo_shad_after_ga×5, format_failure×2; deepseek-v4.1-flash-1017@cohere/gate-rules-first: bo_missing_tsheg×147, bo_shad_after_ga×5, format_failure×1; deepseek-v4.1-flash-1017/gate-rules-first: bo_missing_tsheg×147, bo_shad_after_ga×5, format_failure×1; deepseek-v4.1-flash-1017@v1/gate-rules-first: bo_missing_tsheg×148, bo_shad_after_ga×5, format_failure×2; deepseek-v4.1-flash-1017@cohere/rules-first: bo_missing_tsheg×147, bo_shad_after_ga×5, format_failure×1; deepseek-v4.1-flash-1017/rules-first: bo_missing_tsheg×147, bo_shad_after_ga×5, format_failure×1; deepseek-v4.1-flash-1017@v1/rules-first: bo_missing_tsheg×148, bo_shad_after_ga×5, format_failure×2; deepseek-v4.1-flash/gate-rules-first: bo_missing_tsheg×147, bo_shad_after_ga×5; deepseek-v4.1-flash/rules-first: bo_missing_tsheg×147, bo_shad_after_ga×5; deepseek-v4.1-flash-1017@v3/gate-rules-first: bo_missing_tsheg×147, bo_shad_after_ga×5, format_failure×2; deepseek-v4.1-flash-1017@v3/rules-first: bo_missing_tsheg×147, bo_shad_after_ga×5, format_failure×3; deepseek-v4.1-flash-1017@v2/gate-rules-first: bo_missing_tsheg×146, bo_shad_after_ga×5, format_failure×6; deepseek-v4-flash/gate-app: bo_missing_tsheg×147, bo_shad_after_ga×5; deepseek-v4.1-flash-1017@v2/rules-first: bo_missing_tsheg×146, bo_shad_after_ga×5, format_failure×7; hy4-flash/gate-app: bo_missing_tsheg×146, bo_shad_after_ga×5, format_failure×2; deepseek-v4-flash/app: bo_missing_tsheg×147, bo_shad_after_ga×5; hy4-flash/app: bo_missing_tsheg×146, bo_shad_after_ga×5, format_failure×2; hy4-flash/gate-rules-first: bo_missing_tsheg×144, bo_shad_after_ga×6, format_failure×6; hy4-flash/rules-first: bo_missing_tsheg×144, bo_shad_after_ga×6, format_failure×6; deepseek-v4-flash/gate-rules-first: bo_missing_tsheg×147, bo_shad_after_ga×5, format_failure×2; ling-3.0-flash@ant/gate-app: bo_missing_tsheg×148, bo_shad_after_ga×5; hy3/gate-app: bo_missing_tsheg×148, bo_shad_after_ga×6; hy3/gate-rules-first: bo_missing_tsheg×148, bo_shad_after_ga×5; deepseek-v4-flash/rules-first: bo_missing_tsheg×147, bo_shad_after_ga×5, format_failure×2; ling-3.0-flash@ant/app: bo_missing_tsheg×148, bo_shad_after_ga×5; hy3/app: bo_missing_tsheg×148, bo_shad_after_ga×6; hy3/rules-first: bo_missing_tsheg×148, bo_shad_after_ga×5; rules-only: bo_missing_tsheg×150, bo_shad_after_ga×5; qwen3.7-flash/gate-rules-first: bo_missing_tsheg×148, bo_shad_after_ga×5; qwen3.7-flash/gate-app: bo_missing_tsheg×147, bo_shad_after_ga×5; qwen3.7-flash/app: bo_missing_tsheg×147, bo_shad_after_ga×5; qwen3.7-flash/rules-first: bo_missing_tsheg×148, bo_shad_after_ga×5; ling-3.0-flash@ant/gate-rules-first: bo_missing_tsheg×150, bo_shad_after_ga×5; ling-3.0-flash@ant/rules-first: bo_missing_tsheg×150, bo_shad_after_ga×5

## Speed and cost: listed vs measured

Listed = the price the host publishes (OpenRouter: cheapest / median across its hosts; vendors: models.json). Measured = what this run saw. Latency is the full response time (the app does not stream). "Billed ÷ list" > 1 means a request cost more than the list price predicts, e.g. hidden reasoning tokens or a pricier host.

Tokens are averages per request. Output total = answer + reasoning; both are billed at the output rate.

| Model | Listed $/1M in · out | Hosts (quant.) | Avg in | Output total | Answer | Reasoning | Median out tok/s | Median s | p90 s | Retried | $ / 1k req | Billed ÷ list | Served by |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| deepseek-v4.1-flash-1017@cohere/gate-app | – | 1 (vendor) | 1731.6 | 352.2 | 352.2 | 0.0 | – | 2.6 | 3.6 | 0% | 0.12 (provider) | 85330985000.00 | null 734 |
| deepseek-v4.1-flash-1017@sail/gate-app | – | 1 (vendor) | 1734.0 | 352.3 | 352.3 | 0.0 | – | 2.2 | 3.2 | 0% | 0.08 (provider) | 60436374000.00 | null 734 |
| deepseek-v4.1-flash-1017@sail/app | – | 1 (vendor) | 1894.5 | 385.5 | 385.5 | 0.0 | – | 2.3 | 3.2 | 0% | 0.09 (provider) | 65872771000.00 | null 734 |
| deepseek-v4.1-flash-1017@cohere/app | – | 1 (vendor) | 1892.2 | 385.5 | 385.5 | 0.0 | – | 2.8 | 3.6 | 0% | 0.13 (provider) | 92395605000.00 | null 734 |
| deepseek-v4.1-flash-1017@v1/gate-app | – | 1 (vendor) | 1544.0 | 348.6 | 348.6 | 0.0 | – | 2.4 | 3.2 | 0% | 0.14 (provider) | 105441904400.00 | null 734 |
| deepseek-v4.1-flash-1017/gate-app | – | 1 (vendor) | 1729.4 | 350.3 | 350.3 | 0.0 | – | 2.4 | 3.3 | 0% | 0.15 (provider) | 108307894800.00 | null 732 |
| deepseek-v4.1-flash-1017@v1/app | – | 1 (vendor) | 1686.8 | 381.5 | 381.5 | 0.0 | – | 2.6 | 3.2 | 0% | 0.16 (provider) | 113997418080.00 | null 734 |
| deepseek-v4.1-flash-1017/app | – | 1 (vendor) | 1890.5 | 383.6 | 383.6 | 0.0 | – | 2.7 | 3.3 | 0% | 0.16 (provider) | 118024947600.00 | null 732 |
| deepseek-v4.1-flash/app | – | 1 (vendor) | 1910.0 | 385.6 | 385.6 | 0.0 | – | 2.0 | 3.1 | 0% | 0.23 (provider) | 166713506400.00 | null 734 |
| deepseek-v4.1-flash/gate-app | – | 1 (vendor) | 1749.5 | 352.4 | 352.4 | 0.0 | – | 1.9 | 3.1 | 0% | 0.21 (provider) | 155389735200.00 | null 734 |
| deepseek-v4.1-flash-1017@v2/gate-app | – | 1 (vendor) | 1260.6 | 345.6 | 345.6 | 0.0 | – | 2.5 | 3.1 | 0% | 0.14 (provider) | 100935887920.00 | null 731 |
| deepseek-v4.1-flash-1017@v3/gate-app | – | 1 (vendor) | 757.2 | 347.3 | 347.3 | 0.0 | – | 2.4 | 3.3 | 0% | 0.15 (provider) | 106620542560.00 | null 733 |
| deepseek-v4.1-flash-1017@sail/gate-rules-first | – | 1 (vendor) | 1638.8 | 350.3 | 350.3 | 0.0 | – | 2.1 | 3.1 | 0% | 0.08 (provider) | 59033246000.00 | null 733 |
| deepseek-v4.1-flash-1017@sail/rules-first | – | 1 (vendor) | 1799.6 | 383.6 | 383.6 | 0.0 | – | 2.1 | 3.1 | 0% | 0.09 (provider) | 64562326000.00 | null 733 |
| deepseek-v4.1-flash-1017@v2/app | – | 1 (vendor) | 1375.9 | 377.7 | 377.7 | 0.0 | – | 2.6 | 3.2 | 0% | 0.15 (provider) | 108867647280.00 | null 730 |
| deepseek-v4.1-flash-1017@v3/app | – | 1 (vendor) | 819.5 | 379.2 | 379.2 | 0.0 | – | 2.6 | 3.3 | 0% | 0.16 (provider) | 116039122640.00 | null 732 |
| deepseek-v4.1-flash-1017@cohere/gate-rules-first | – | 1 (vendor) | 1638.8 | 350.4 | 350.4 | 0.0 | – | 2.4 | 3.1 | 0% | 0.11 (provider) | 83187150000.00 | null 733 |
| deepseek-v4.1-flash-1017/gate-rules-first | – | 1 (vendor) | 1638.8 | 350.4 | 350.4 | 0.0 | – | 2.3 | 3.1 | 0% | 0.14 (provider) | 100798731040.00 | null 733 |
| deepseek-v4.1-flash-1017@v1/gate-rules-first | – | 1 (vendor) | 1457.3 | 345.6 | 345.6 | 0.0 | – | 2.3 | 3.1 | 0% | 0.14 (provider) | 104501559120.00 | null 732 |
| deepseek-v4.1-flash-1017@cohere/rules-first | – | 1 (vendor) | 1799.6 | 383.6 | 383.6 | 0.0 | – | 2.6 | 3.1 | 0% | 0.12 (provider) | 91100140000.00 | null 733 |
| deepseek-v4.1-flash-1017/rules-first | – | 1 (vendor) | 1799.6 | 383.7 | 383.7 | 0.0 | – | 2.4 | 3.1 | 0% | 0.15 (provider) | 108862155360.00 | null 733 |
| deepseek-v4.1-flash-1017@v1/rules-first | – | 1 (vendor) | 1600.5 | 378.6 | 378.6 | 0.0 | – | 2.5 | 3.1 | 0% | 0.16 (provider) | 113823342640.00 | null 732 |
| deepseek-v4.1-flash/gate-rules-first | – | 1 (vendor) | 1640.0 | 351.2 | 351.2 | 0.0 | – | 1.7 | 3.1 | 0% | 0.20 (provider) | 149008277600.00 | null 734 |
| deepseek-v4.1-flash/rules-first | – | 1 (vendor) | 1800.6 | 384.4 | 384.4 | 0.0 | – | 1.8 | 3.1 | 0% | 0.22 (provider) | 163130615200.00 | null 734 |
| deepseek-v4.1-flash-1017@v3/gate-rules-first | – | 1 (vendor) | 651.6 | 346.7 | 346.7 | 0.0 | – | 2.3 | 3.1 | 0% | 0.13 (provider) | 98689618160.00 | null 732 |
| deepseek-v4.1-flash-1017@v3/rules-first | – | 1 (vendor) | 713.9 | 378.7 | 378.7 | 0.0 | – | 2.4 | 3.1 | 0% | 0.14 (provider) | 106222795840.00 | null 731 |
| deepseek-v4.1-flash-1017@v2/gate-rules-first | – | 1 (vendor) | 1180.0 | 342.5 | 342.5 | 0.0 | – | 2.3 | 3.1 | 0% | 0.13 (provider) | 98646529520.00 | null 728 |
| deepseek-v4-flash/gate-app | – | 1 (vendor) | 1768.6 | 352.7 | 352.7 | 0.0 | – | 1.8 | 3.1 | 0% | 0.14 (provider) | 101979612000.00 | null 734 |
| deepseek-v4.1-flash-1017@v2/rules-first | – | 1 (vendor) | 1295.7 | 374.7 | 374.7 | 0.0 | – | 2.5 | 3.1 | 0% | 0.15 (provider) | 107466529520.00 | null 727 |
| hy4-flash/gate-app | – | 1 (vendor) | 2174.2 | 491.2 | 491.2 | 0.0 | – | 3.0 | 4.4 | 0% | 0.28 (provider) | 203071018000.00 | null 732 |
| deepseek-v4-flash/app | – | 1 (vendor) | 1929.1 | 385.9 | 385.9 | 0.0 | – | 1.9 | 3.2 | 0% | 0.15 (provider) | 110872260000.00 | null 734 |
| hy4-flash/app | – | 1 (vendor) | 2380.1 | 537.8 | 537.8 | 0.0 | – | 3.1 | 4.5 | 0% | 0.30 (provider) | 218910804000.00 | null 732 |
| hy4-flash/gate-rules-first | – | 1 (vendor) | 2075.6 | 486.4 | 486.4 | 0.0 | – | 3.0 | 3.1 | 0% | 0.27 (provider) | 197381957000.00 | null 728 |
| hy4-flash/rules-first | – | 1 (vendor) | 2280.9 | 533.2 | 533.2 | 0.0 | – | 3.1 | 3.2 | 0% | 0.29 (provider) | 211748732000.00 | null 728 |
| deepseek-v4-flash/gate-rules-first | – | 1 (vendor) | 1636.5 | 349.1 | 349.1 | 0.0 | – | 1.7 | 3.1 | 0% | 0.12 (provider) | 91251972000.00 | null 732 |
| ling-3.0-flash@ant/gate-app | – | 1 (vendor) | 2828.6 | 695.3 | 695.3 | 0.0 | – | 2.7 | 3.7 | 0% | 0.07 (provider) | 53232085200.00 | null 734 |
| hy3/gate-app | – | 1 (vendor) | 1731.8 | 335.2 | 335.2 | 0.0 | – | 3.1 | 4.5 | 0% | 0.29 (provider) | 211997016000.00 | null 734 |
| hy3/gate-rules-first | – | 1 (vendor) | 1598.9 | 333.8 | 333.8 | 0.0 | – | 3.1 | 3.2 | 0% | 0.27 (provider) | 200712996000.00 | null 734 |
| deepseek-v4-flash/rules-first | – | 1 (vendor) | 1797.4 | 382.4 | 382.4 | 0.0 | – | 1.8 | 3.1 | 0% | 0.13 (provider) | 98504172000.00 | null 732 |
| ling-3.0-flash@ant/app | – | 1 (vendor) | 3074.2 | 757.4 | 757.4 | 0.0 | – | 2.9 | 3.7 | 0% | 0.08 (provider) | 57495845400.00 | null 734 |
| hy3/app | – | 1 (vendor) | 1894.1 | 366.7 | 366.7 | 0.0 | – | 3.1 | 4.5 | 0% | 0.31 (provider) | 229670364000.00 | null 734 |
| hy3/rules-first | – | 1 (vendor) | 1755.4 | 365.3 | 365.3 | 0.0 | – | 3.1 | 3.2 | 0% | 0.30 (provider) | 219688260000.00 | null 734 |
| rules-only | – | 1 (vendor) | 0.0 | 0.0 | 0.0 | 0.0 | – | 0.0 | 0.0 | 0% | 0.00 (provider) | 0.00 | null 734 |
| qwen3.7-flash/gate-rules-first | – | 1 (vendor) | 1954.2 | 430.4 | 430.4 | 0.0 | – | 3.0 | 3.1 | 0% | 0.09 (provider) | 62671432000.00 | null 734 |
| qwen3.7-flash/gate-app | – | 1 (vendor) | 2105.1 | 433.7 | 433.7 | 0.0 | – | 3.1 | 3.9 | 0% | 0.09 (provider) | 66313450000.00 | null 734 |
| qwen3.7-flash/app | – | 1 (vendor) | 2298.7 | 474.3 | 474.3 | 0.0 | – | 3.1 | 3.9 | 0% | 0.10 (provider) | 71748372000.00 | null 734 |
| qwen3.7-flash/rules-first | – | 1 (vendor) | 2145.3 | 470.9 | 470.9 | 0.0 | – | 3.1 | 3.1 | 0% | 0.09 (provider) | 68759136000.00 | null 734 |
| ling-3.0-flash@ant/gate-rules-first | – | 1 (vendor) | 2520.2 | 691.8 | 691.8 | 0.0 | – | 2.4 | 3.1 | 0% | 0.07 (provider) | 48873245400.00 | null 734 |
| ling-3.0-flash@ant/rules-first | – | 1 (vendor) | 2765.8 | 754.0 | 754.0 | 0.0 | – | 2.5 | 3.1 | 0% | 0.07 (provider) | 53174511600.00 | null 734 |

## Weakest criterion per model

- **deepseek-v4.1-flash-1017@cohere/gate-app**: Grammar: Exact fix (73.6)
- **deepseek-v4.1-flash-1017@sail/gate-app**: Grammar: Exact fix (73.5)
- **deepseek-v4.1-flash-1017@sail/app**: Grammar: Exact fix (73.5)
- **deepseek-v4.1-flash-1017@cohere/app**: Grammar: Exact fix (73.6)
- **deepseek-v4.1-flash-1017@v1/gate-app**: Grammar: Exact fix (72.7)
- **deepseek-v4.1-flash-1017/gate-app**: Grammar: Exact fix (73.5)
- **deepseek-v4.1-flash-1017@v1/app**: Grammar: Exact fix (72.7)
- **deepseek-v4.1-flash-1017/app**: Grammar: Exact fix (73.5)
- **deepseek-v4.1-flash/app**: Grammar: Exact fix (72.0)
- **deepseek-v4.1-flash/gate-app**: Grammar: Exact fix (72.0)
- **deepseek-v4.1-flash-1017@v2/gate-app**: Grammar: Exact fix (73.5)
- **deepseek-v4.1-flash-1017@v3/gate-app**: Grammar: Exact fix (72.4)
- **deepseek-v4.1-flash-1017@sail/gate-rules-first**: Grammar: Exact fix (72.7)
- **deepseek-v4.1-flash-1017@sail/rules-first**: Grammar: Exact fix (72.7)
- **deepseek-v4.1-flash-1017@v2/app**: Grammar: Exact fix (73.5)
- **deepseek-v4.1-flash-1017@v3/app**: Grammar: Exact fix (72.4)
- **deepseek-v4.1-flash-1017@cohere/gate-rules-first**: Grammar: Exact fix (71.9)
- **deepseek-v4.1-flash-1017/gate-rules-first**: Grammar: Exact fix (72.1)
- **deepseek-v4.1-flash-1017@v1/gate-rules-first**: Grammar: Exact fix (72.6)
- **deepseek-v4.1-flash-1017@cohere/rules-first**: Grammar: Exact fix (71.9)
- **deepseek-v4.1-flash-1017/rules-first**: Grammar: Exact fix (72.1)
- **deepseek-v4.1-flash-1017@v1/rules-first**: Grammar: Exact fix (72.6)
- **deepseek-v4.1-flash/gate-rules-first**: Grammar: Exact fix (68.7)
- **deepseek-v4.1-flash/rules-first**: Grammar: Exact fix (68.7)
- **deepseek-v4.1-flash-1017@v3/gate-rules-first**: Grammar: Exact fix (69.9)
- **deepseek-v4.1-flash-1017@v3/rules-first**: Grammar: Exact fix (69.9)
- **deepseek-v4.1-flash-1017@v2/gate-rules-first**: Grammar: Exact fix (69.9)
- **deepseek-v4-flash/gate-app**: Grammar: Exact fix (64.8)
- **deepseek-v4.1-flash-1017@v2/rules-first**: Grammar: Exact fix (69.9)
- **hy4-flash/gate-app**: Grammar: Exact fix (65.9)
- **deepseek-v4-flash/app**: Grammar: Exact fix (64.8)
- **hy4-flash/app**: Grammar: Exact fix (65.9)
- **hy4-flash/gate-rules-first**: Grammar: Exact fix (64.3)
- **hy4-flash/rules-first**: Grammar: Exact fix (64.3)
- **deepseek-v4-flash/gate-rules-first**: Grammar: Exact fix (62.9)
- **ling-3.0-flash@ant/gate-app**: Grammar: Exact fix (63.7)
- **hy3/gate-app**: Grammar: Exact fix (60.1)
- **hy3/gate-rules-first**: Grammar: Exact fix (61.5)
- **deepseek-v4-flash/rules-first**: Grammar: Exact fix (62.9)
- **ling-3.0-flash@ant/app**: Grammar: Exact fix (63.7)
- **hy3/app**: Grammar: Exact fix (60.1)
- **hy3/rules-first**: Grammar: Exact fix (61.5)
- **rules-only**: Grammar: Exact fix (59.1)
- **qwen3.7-flash/gate-rules-first**: Grammar: Exact fix (55.9)
- **qwen3.7-flash/gate-app**: Grammar: Exact fix (55.3)
- **qwen3.7-flash/app**: Grammar: Exact fix (55.3)
- **qwen3.7-flash/rules-first**: Grammar: Exact fix (55.9)
- **ling-3.0-flash@ant/gate-rules-first**: Grammar: Exact fix (53.2)
- **ling-3.0-flash@ant/rules-first**: Grammar: Exact fix (53.2)
