# Monlam Melong run monlam-grammar-2026-11-06

Monlam AI's Tibetan-specialist models **Melong 2.8** and **Melong 2.5** on the reviewed Tibetan grammar set (`grammar-bo`, 734 cases), with the same prompt, scoring and blind Claude judging as the 44-model run `tib-2026-10-27`, then ranked against those models **on the same cases**.

**Status: INCOMPLETE.** Melong 2.8 answered 413 of 734 cases, Melong 2.5 answered 555. The rest were blocked by Monlam limits, not by the models (see "Why incomplete").

## Result (grammar, judged)

Combined = 70% judge + 30% automatic, as in every run. Each table ranks all models on exactly the cases that Melong model answered. Rebuild with `node scripts/compare-runs.mjs` (commands below); full tables in `compare-melong-2.8.md` and `compare-melong-2.5.md`.

**On the 413 cases Melong 2.8 answered** (short 211 / medium 154 / long 48):

| # of 43 | Model | Combined | Judge | Auto | Short | Medium | Long | $ / 1k checks | Median s |
|---|---|---|---|---|---|---|---|---|---|
| 1 | **melong-2.8** | **87.9** | 91.3 | 80.1 | 92.3 | 83.1 | 84.0 | 1.34 | 1.4 |
| 2 | gemini-3.8-flash | 87.0 | 91.2 | 77.2 | 94.2 | 80.8 | 75.0 | 2.82 | 3.7 |
| 3 | **melong-2.5** | **86.1** | 90.0 | 77.1 | 91.7 | 80.6 | 79.6 | 0.47 | 3.3 |
| 4 | gemini-3.5-flash-lite | 85.5 | 88.8 | 77.7 | 90.9 | 79.9 | 79.9 | 0.76 | 1.0 |
| 5 | z-ai/glm-5.2 | 85.1 | 89.3 | 75.4 | 88.4 | 81.4 | 82.4 | 2.31 | 2.0 |
| 6 | deepseek-v4.1-flash-1017 (production) | 84.7 | 87.7 | 77.5 | 88.8 | 81.1 | 77.9 | 0.10 | 0.7 |
| 20 | gemini-2.5-flash-lite (old default) | 76.6 | 81.1 | 66.2 | 80.0 | 73.7 | 70.9 | 0.19 | 1.4 |

**On the 555 cases Melong 2.5 answered** (short 220 / medium 285 / long 50):

| # of 42 | Model | Combined | Judge | Auto | Short | Medium | Long | $ / 1k checks | Median s |
|---|---|---|---|---|---|---|---|---|---|
| 1 | gemini-3.8-flash | 85.5 | 90.2 | 74.5 | 94.3 | 80.5 | 75.2 | 2.86 | 3.6 |
| 2 | **melong-2.5** | **85.3** | 89.4 | 75.5 | 91.5 | 81.3 | 80.0 | 0.47 | 3.9 |
| 3 | z-ai/glm-5.2 | 84.9 | 89.2 | 74.7 | 88.5 | 82.4 | 82.7 | 2.41 | 2.1 |
| 4 | gemini-3.5-flash-lite | 84.6 | 88.3 | 75.8 | 90.8 | 80.6 | 80.2 | 0.78 | 1.0 |
| 5 | deepseek-v4.1-flash-1017 (production) | 84.3 | 87.6 | 76.6 | 88.5 | 82.2 | 77.4 | 0.11 | 0.7 |
| 20 | gemini-2.5-flash-lite (old default) | 75.9 | 80.7 | 64.6 | 79.9 | 73.8 | 70.8 | 0.19 | 1.6 |

For reference, on all 734 cases (`tib-2026-10-27`): glm-5.2 83.2, gemini-3.8-flash 83.1, gemini-3.5-flash-lite 82.6, deepseek-v4.1-flash-1017 82.6, gemini-2.5-flash-lite 74.5.

## What it means

1. **Melong is in the top group, not above it.** Melong 2.8 is first and Melong 2.5 is second or third, but the top five are within about 3 points. On 413 cases that gap is not decisive.
2. **Melong 2.8 is the most precise editor.** It has the best "no harm" (JG2 93.3) and "final text quality" (JG4 90.4) of the two, and it changed 21% of the clean control texts (Melong 2.5: 35%; the production DeepSeek model: 6%; glm-5.2: 42%). Its errors-found rate (G2) is 82.7%.
3. **The long-text result is thin.** Only 48–50 of the 222 long texts were answered, because the cases ran short-first. Melong scores well on those (84.0 and 80.0), but the full set's long texts are where most models drop, so the final rank can still move.
4. **Cost and speed.** Melong 2.8 costs about 13 times the production DeepSeek model per check ($1.34 vs $0.10 per 1,000) for about 3 points more on these cases. Melong 2.5 is cheaper ($0.47) but slow (median 3–4 s, often 7 s or more).
5. **No change to production yet.** DeepSeek stays the Tibetan model. Melong 2.8 is worth re-checking once the full 734 cases are in, and as a second opinion on long texts.

## Why incomplete

- **Melong 2.8:** the free monthly allowance (200k tokens per account, 3 accounts) ran out. Monlam returns `free_allowance_exhausted`, resetting 2026-12-01 00:00 UTC. 321 cases left.
- **Melong 2.5:** Monlam's daily cap, "Organization rate limit exceeded: 500000 usage units per day maximum", stopped it after 555 cases. It frees up within a day. 179 cases left.
- Also: a per-model limit of 10 requests per minute. The benchmark now waits as told instead of failing.
- Input tokens count against the allowance (the API spec says output only; the dashboard shows otherwise).

The standard `report.md` in this folder counts every blocked call as a failed answer scoring 0 (that is how `report.mjs` treats a failure), so its 49.5 / 69.5 "combined" are **not** the model's quality. Use the matched tables above.

## Files

- `outputs/`, `scores/`: every answer (blocked calls kept as failed rows, so `run.mjs --retry-failed` picks them up).
- `judgments/claude-session/grammar-bo.jsonl`: Claude's blind judge scores for all 965 answered calls (8 parallel judges, `JUDGE_GUIDE.md`, re-judged from scratch on 2026-11-08). `judge-work/raw/` holds the judges' lines; `judge-work/prefill/` the answers equal to the key (scored 100 by rule).
- `compare-melong-2.8.md/json`, `compare-melong-2.5.md/json`: the matched rankings.
- `report.md`, `summary.json`, `charts.html`: the standard report (see the note above about failures).

Not committed, rebuilt from what is here: `judge-queue/*.jsonl` (`node scripts/score.mjs --run monlam-grammar-2026-11-06`; `mapping.json` is kept) and `judge-work/<chunk>.txt` (`node scripts/judge-prep.mjs --run monlam-grammar-2026-11-06 --size 20`).

## Reproduce and finish

```bash
# models.json: melong-2.5, melong-2.8 (provider monlam); the three Monlam keys come from backend/.env (see env.mjs), used in turn
node scripts/run.mjs --run monlam-grammar-2026-11-06 --models melong-2.5 --datasets grammar-bo --limit 734 --retry-failed --workers 6
node scripts/run.mjs --run monlam-grammar-2026-11-06 --models melong-2.8 --datasets grammar-bo --limit 734 --retry-failed --workers 6   # after 2026-12-01 or a top-up
node scripts/score.mjs --run monlam-grammar-2026-11-06
node scripts/judge-prep.mjs --run monlam-grammar-2026-11-06 --size 20   # judge the new chunks, then:
node scripts/judge-ingest.mjs --run monlam-grammar-2026-11-06
node scripts/compare-runs.mjs --runs tib-2026-10-27,monlam-grammar-2026-11-06 --dataset grammar-bo --cases-of melong-2.8
```

Translation (Monlam's own `/ai/translate` and the two Melong models on bo-en and en-bo) has not been run; it waits until grammar is complete.
