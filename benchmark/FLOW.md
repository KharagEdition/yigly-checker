# Benchmark flow

How a benchmark run works, end to end: the same test cases, the same prompts, every model, many requests in parallel, every result saved, then scored.

```
  data/*.jsonl ──► run.mjs ──► results/<run>/outputs/<model>/<dataset>.jsonl
  (test cases)     (workers)              │
                                          ▼
                                   score.mjs (automatic rubric parts)
                                          │
                                          ▼
                         results/<run>/scores/<model>/<dataset>.jsonl
                         results/<run>/judge-queue/<dataset>.jsonl (blind, shuffled)
                                          │
                              judge-prep.mjs ──► judge-work/<chunk>.txt (no model names, no auto scores)
                                          │
                              Claude judges, many in parallel (no API key) ──► judge-work/raw/<chunk>.txt
                                          │
                              judge-ingest.mjs (checks every answer has every score)
                                          │
                                          ▼
                              report.mjs ◄── results/<run>/judgments/<judge>/<dataset>.jsonl
                                          │
                                          ▼
                              results/<run>/report.md + summary.json
                                          │
                                          ▼
                              charts.mjs ──► results/<run>/charts.html
```

## 1. Inputs

- **Test cases:** the JSONL files in `data/` (see `SCHEMA.md`). A run can take all of them or a filtered slice (`--datasets`, `--limit`, `--ids`, `--length short|medium|long`).
- **Models:** `models.json`. Each entry says which provider to call and how. Three provider kinds:

  | kind | used for | key | notes |
  |---|---|---|---|
  | `gemini` | Google models only | `GEMINI_API_KEY` | Google's own API (`generateContent`) |
  | `openai` | OpenAI models only | `OPENAI_API_KEY` | OpenAI's own API (chat completions) |
  | `anthropic` | Anthropic models only | `ANTHROPIC_API_KEY` | Anthropic's own Messages API |
  | `openrouter` | **every Chinese and open-source model** | `OpenRouter_API_KEY` | Never Google, OpenAI or Anthropic models; OpenRouter refuses them on this key, and the direct keys exist for that |

- **Prompts:** the app's real prompts, read at run time from `backend/src/modules/*/*.prompt.ts`, so a run measures what users get. Generation settings copy the app's: temperature 0.1, max output 4096 tokens, no "thinking" mode (disabled where the provider allows it). The prompt files' git hash is recorded in the run manifest; change a prompt and the next run records a different hash.

## 2. Run (`scripts/run.mjs`)

1. **Plan.** Load the selected cases and models; build the job list = cases × models. Each job has a deterministic id `<model>/<case-id>`.
2. **Resume.** If `results/<run>/outputs/<model>/<dataset>.jsonl` already has a line for a job, skip it. A crashed or stopped run is continued by running the same command again. Add `--retry-failed` to re-run only the jobs whose API call failed (rate limit, quota, timeout); answers that came back in a broken format are kept, since that is the model's own result.
   Jobs are queued round-robin across models, so every model is in flight at once.
3. **Worker pool.** `--workers N` (default 32) workers pull jobs from one shared queue. Three rules keep providers happy:
   - **Per-model concurrency cap** (`maxConcurrent` in `models.json`, default 8): a slow or rate-limited model can't hog the pool, and a model's latency isn't distorted by hammering it.
   - **Retries with backoff** on HTTP 429/5xx/timeouts: up to 5 attempts, waits 2s · 2ⁿ (+ jitter). The final attempt's latency is what gets recorded; the attempt count is recorded too.
   - **Hard timeout** per request (90s). A job that still fails is written with `ok: false` and the error, never dropped.
4. **Write as you go.** Every finished job is appended immediately (one JSON line) so nothing is lost if the process dies. Writes to one file go through a per-file lock (jobs for the same model+dataset never interleave half-lines).
5. **Manifest.** `results/<run>/manifest.json` records: run id, date, models (with provider and settings), datasets and case ids, prompt hashes, git commit, worker count, and totals (jobs, ok, failed, cost, wall time).

**What one output line contains**

```json
{"model":"z-ai/glm-5.2","case":"grammar-bo-014","task":"grammar","ok":true,
 "output":"…raw model text…","parsed":{"fixed_text":"…","honorific_register":"standard"},
 "ms":912,"attempts":1,"in_tokens":610,"out_tokens":41,"reasoning_tokens":0,
 "cached_tokens":0,"out_tokens_per_s":44.9,"cost_usd":0.00031,"cost_source":"provider",
 "list_price_usd":0.00048,"provider_route":"CoreWeave","finished_at":"2026-10-18T09:12:44Z"}
```

**Speed and cost are measured, not taken from price lists.**
- `ms` is the full response time. The app does not stream, so this is what a user waits for.
- `out_tokens` includes any reasoning or "thinking" tokens. They are billed as output, and Gemini reports them separately.
- `reasoning_tokens` shows how many of those there were.
- `cost_usd` is what OpenRouter actually billed (`cost_source: "provider"`). For vendor APIs it is the reported tokens × the `models.json` list price (`"list_price"`); check those prices against the vendor's billing page.
- `provider_route` is the host that served the request. OpenRouter spreads one model over many hosts at different prices and quantizations (fp4, fp8, bf16), so a model can vary by host. Every OpenRouter model in `models.json` is pinned with `openrouterProvider` (the maker's own host where there is one, otherwise a reliable fp8 host, no fallbacks), and its `price` is that host's price.
- `out_tokens` is the total output; `answer_tokens` + `reasoning_tokens` split it, so the report can show which models spend on reasoning.

At the start of a run, `public-stats.json` snapshots what each model's hosts publicly list: prices across hosts, quantizations and uptime. The report puts it next to the measured numbers ("Speed and cost: listed vs measured").

`output` is always the raw text; `parsed` is the app's own parsing applied (grammar/translation JSON, tone variations, humanize plain text), so a model that breaks the output format is visible as a parse failure, which the rubric penalises.

## 3. Score (`scripts/score.mjs`)

Every answer gets two independent scores, which the report later combines (70% judge, 30% automatic):

- **Automatic score**, computed by code from the output and the test case: exact match, errors found, wrong edits, preservation of names and numbers, language lock, Tibetan orthography (tsheg/shad), chrF, length ratio, AI-pattern removal, format compliance. Deterministic: same output, same score, every time.
- **Judge score**, which needs reading: a valid alternative fix, tone, naturalness, voice, meaning. `score.mjs` writes the **judge queue** for this: for every case, the input, the answer key, and every model's output, shuffled and labelled A, B, C… so the judge never sees model names. Section 4 describes the judging.

Why blind, shuffled labels: it stops the judge favouring a known-good model name, and it lets the same judgment file be reused if model names are later renamed.

## 4. Judge (`scripts/judge-prep.mjs`, `scripts/judge-ingest.mjs`, `JUDGE_GUIDE.md`)

The judge is Claude, with no API key. It reads every answer, so it understands what the automatic checks cannot: a valid alternative fix, a tone that does not land, a sentence no person would write.

1. **Freeze the queue.** `score.mjs` writes the blind queue and `mapping.json` (label to model). Copy the mapping aside; it must not change once judging starts.
2. **Prepare.** `judge-prep.mjs --run <name>` cuts the queue into chunks of 20 cases (`judge-work/<dataset>-NN.txt`). Each case shows the input, the answer key, and every model's answer under a blind label. Model names and automatic scores are left out so the judge stays independent.
3. **Judge.** One judge (a Claude agent) per chunk, all following `JUDGE_GUIDE.md`. Each writes one line per answer to `judge-work/raw/<chunk>.txt`: `<case> <label> <scores…> | <reason>`. Grammar: 4 criteria, tone: 4, humanize: 5, each 0 to 100. Judges run in parallel (up to 20 at a time).
4. **Check and ingest.** `judge-ingest.mjs --run <name>` confirms every case and label has every score and writes `judgments/claude-session/<dataset>.jsonl`. `--only <chunk> --check` lets a judge validate its own file without writing.
5. **Repeat check.** A few chunks are judged a second time by fresh judges (`judge-work/raw-b/`); `judge-agreement.mjs` reports how well the two agree (`judge-agreement.md`).

Every answer is judged: there is no sampling. Answers that could not be parsed are not shown to the judge and score 0 everywhere.

## 5. Report (`scripts/report.mjs`)

Combines automatic scores and judgments. Per answer there are three scores (see `RUBRICS.md` §0):

- **Auto**, the computer's checks
- **Judge**, from `JUDGE_GUIDE.md`
- **Combined** = 70% Judge + 30% Auto

Failed answers score 0 on all three. Per model it reports each score overall and per task (grammar, tone, humanize), per length bucket, and per criterion. **Overall** is the average of the three task scores, so every task counts the same.

Outputs:

- `summary.json`: all of the above, plus speed (median and p90), cost, tokens, false-positive rate on clean text, flags.
- `report.md`: an overall ranking, one ranking per task, the speed and cost table (listed vs measured), and each model's weakest criterion.
- `charts.html` (from `charts.mjs`): a self-contained page with a tab per task (Overall, Grammar, Tone, Humanize). Each tab has:
  - headline tiles: best, cheapest, fastest, production rank
  - the ranking (combined bar, judge tick, automatic ring)
  - score vs cost and score vs speed, with the best-value models highlighted
  - judge vs automatic, to show where the two disagree
  - a criterion heatmap, scores by text length, answer times, and cost
  - a sortable table of every number

Unjudged answers are never treated as zero: until judging is complete the report says so and Judge and Combined average only the judged answers. Scores on `review_status: unreviewed` cases are provisional; the README explains that Tibetan scores wait for native review.

## 6. Reproducing and comparing runs

- A run folder is self-contained: inputs chosen, manifest, every raw output, every score, every judgment. Delete nothing; make a new run folder for a new attempt.
- Two runs are comparable only if the manifest shows the same case ids and prompt hashes. `report.mjs --compare <runA> <runB>` prints the deltas per model and task.
- Random sampling (`--limit`) uses a fixed seed stored in the manifest, so the same slice can be rerun.

## 7. Commands

```bash
# Check data
node benchmark/scripts/validate.mjs

# Dry run: show the plan and the estimated cost, call nothing
node benchmark/scripts/run.mjs --run 2026-10-20-full --dry-run

# Run everything with 40 workers (resumable)
node benchmark/scripts/run.mjs --run 2026-10-20-full --workers 40

# A quick slice: 10 cases per dataset, only two models
node benchmark/scripts/run.mjs --run smoke --limit 10 --models z-ai/glm-5.2,gemini-2.5-flash-lite

# Automatic scores + blind judge queue
node benchmark/scripts/score.mjs --run 2026-10-20-full
cp benchmark/results/2026-10-20-full/judge-queue/mapping.json benchmark/results/2026-10-20-full/judge-queue/mapping.FROZEN.json

# Cut the queue into chunks for the judges, then (Claude judges each chunk, writing judge-work/raw/<chunk>.txt)
node benchmark/scripts/judge-prep.mjs --run 2026-10-20-full --size 20
node benchmark/scripts/judge-ingest.mjs --run 2026-10-20-full          # check and ingest
node benchmark/scripts/judge-agreement.mjs --run 2026-10-20-full       # optional: judge self-agreement

# Re-run only the calls that failed (rate limits etc.)
node benchmark/scripts/run.mjs --run 2026-10-20-full --workers 20 --retry-failed

# Report (+ charts.html)
node benchmark/scripts/report.mjs --run 2026-10-20-full
```
