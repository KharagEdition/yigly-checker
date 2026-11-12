# Monlam Melong run monlam-grammar-2026-11-06

Monlam AI's Tibetan-specialist models **Melong 2.8** and **Melong 2.5** on the reviewed Tibetan grammar set (`grammar-bo`, 734 cases), with the same prompt, scoring and blind Claude judging as the 44-model run `tib-2026-10-27`, then ranked against those models **on the same cases**.

**Status:** Melong 2.5 **complete** (734 of 734, finished 2026-11-10). Melong 2.8 **incomplete** (413 of 734): its free monthly allowance ran out (see "Why incomplete").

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

**Melong 2.5 on all 734 cases** (short 220 / medium 292 / long 222), the same cases as the 44-model run:

| # of 42 | Model | Combined | Judge | Auto | Short | Medium | Long | $ / 1k checks | Median s |
|---|---|---|---|---|---|---|---|---|---|
| 1 | **melong-2.5** | **83.3** | 88.0 | 72.5 | 91.5 | 81.2 | 78.1 | 0.55 | 4.9 |
| 2 | z-ai/glm-5.2 | 83.2 | 88.1 | 71.9 | 88.5 | 82.3 | 79.1 | 3.06 | 2.2 |
| 3 | gemini-3.8-flash | 83.1 | 88.2 | 71.3 | 94.3 | 80.6 | 75.3 | 3.09 | 4.2 |
| 4 | gemini-3.5-flash-lite | 82.6 | 86.7 | 73.0 | 90.8 | 80.6 | 77.2 | 1.00 | 1.2 |
| 5 | deepseek-v4.1-flash-1017 (production) | 82.6 | 86.3 | 74.0 | 88.5 | 82.2 | 77.3 | 0.16 | 0.7 |
| 19 | gemini-2.5-flash-lite (old default) | 74.5 | 79.5 | 62.9 | 79.9 | 73.9 | 70.0 | 0.23 | 1.8 |

Judge criteria on all 734, Melong 2.5 vs the production model: errors fixed (JG1) 84.5 vs 75.8, no harm (JG2) 87.9 vs 97.1, meaning kept (JG3) 96.6 vs 99.3, final text quality (JG4) 85.6 vs 80.6. Clean control texts changed: Melong 2.5 43%, DeepSeek 6%.

## What it means

1. **Melong is in the top group, not above it.** On the full set Melong 2.5 is first by 0.1 point (83.3 vs glm-5.2 83.2, gemini-3.8-flash 83.1, gemini-3.5-flash-lite and DeepSeek 82.6): a five-way tie. On its 413 cases Melong 2.8 is first by 0.9 point.
2. **Melong fixes more, but also changes more.** Melong 2.5 fixes clearly more planted errors than the production model (JG1 84.5 vs 75.8) but does more harm (JG2 87.9 vs 97.1) and changed 43% of the clean control texts against DeepSeek's 6%. For a checker that underlines suggestions this means more false alarms on correct writing. Melong 2.8 is more careful (21% of clean texts changed, JG2 93.3).
3. **Long texts hold up.** With all 222 long texts, Melong 2.5 scores 78.1 on long, in line with the best models (glm-5.2 79.1, DeepSeek 77.3). Melong 2.8's long-text result (84.0) is still on only 48 texts.
4. **Cost and speed.** Melong 2.5 costs $0.55 per 1,000 checks, about 3.5 times the production DeepSeek model ($0.16), and is slow (median 4.9 s vs 0.7 s). Melong 2.8 costs about $1.34 per 1,000 on its cases (DeepSeek $0.10 on the same cases).
5. **No change to production.** DeepSeek stays the Tibetan model: same quality band, far cheaper and faster, and much safer on correct text. Re-check Melong 2.8 when its 321 remaining cases can run (after 2026-12-01).

## Why incomplete

- **Melong 2.8:** the free monthly allowance (200k tokens per account, 3 accounts) ran out. Monlam returns `free_allowance_exhausted`, resetting 2026-12-01 00:00 UTC. 321 cases left.
- **Melong 2.5:** done. Monlam's daily cap ("Organization rate limit exceeded: 500000 usage units per day maximum") paused it twice; the last 179 cases ran on 2026-11-10.
- Also: a per-model limit of 10 requests per minute. The benchmark now waits as told instead of failing.
- Input tokens count against the allowance (the API spec says output only; the dashboard shows otherwise).

The standard `report.md` in this folder counts every blocked call as a failed answer scoring 0 (that is how `report.mjs` treats a failure), so Melong 2.8's low "combined" there is **not** the model's quality. Use the matched tables above.

## Files

- `outputs/`, `scores/`: every answer (blocked calls kept as failed rows, so `run.mjs --retry-failed` picks them up).
- `judgments/claude-session/grammar-bo.jsonl`: Claude's blind judge scores for all 1,144 answered calls (965 re-judged from scratch by 8 parallel judges on 2026-11-08, the 179 new Melong 2.5 answers judged on 2026-11-10 by 10 judges; `JUDGE_GUIDE.md`). `judge-work/raw/` holds the judges' lines; `judge-work/prefill/` the answers equal to the key (scored 100 by rule).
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
