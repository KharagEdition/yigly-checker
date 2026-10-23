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
                         results/<run>/judge-queue/<dataset>.jsonl   ──► judged by Claude in the session (no API key)
                                          │                                          │
                                          ▼                                          ▼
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

Scoring is split in two so that the expensive part (judgment) is done once and the cheap part is reproducible by anyone:

- **Automatic criteria** are computed by code from the output and the test case: exact match, error detection (precision/recall), preservation of names and numbers, language lock, Tibetan orthography (tsheg/shad), chrF, length ratio, AI-pattern removal, format compliance. These are deterministic: same output, same score, every time.
- **Judged criteria** are the ones that need reading: fluency, meaning preserved, tone match, naturalness, voice match, explanation quality. `score.mjs` writes a **judge queue**: for every case, the input, the reference, every model's output (shuffled and labelled A, B, C… so the judge doesn't see model names), and the rubric for that task.

The judge is **Claude in this session**, not an API call. When asked, Claude reads `judge-queue/<dataset>.jsonl` in slices, scores each output on each judged criterion using `RUBRICS.md`, and writes `judgments/claude-session/<dataset>.jsonl` (one line per case per label, with a one-sentence reason per score). The run then maps labels back to models. Judgments are kept with the run, so re-scoring never needs re-judging.

Why blind, shuffled labels: it stops the judge favouring a known-good model name, and it lets the same judgment file be reused if model names are later renamed.

## 4. Report (`scripts/report.mjs`)

Combines automatic scores and judgments into:

- `summary.json`: per model × dataset, every criterion's mean, the rubric total, the length-bucket breakdown (short/medium/long), speed (median and p90 ms), cost, failure counts, number of judged vs unjudged cases.
- `report.md`: a ranking table per task, a per-length-bucket table, the biggest per-model weaknesses (lowest criterion), and a "not comparable" note when models have different numbers of judged cases.

It then runs `charts.mjs`, which draws `charts.html` from `summary.json`: a self-contained page (open it in any browser) with:
- headline tiles: best, cheapest, fastest, and the production model's rank
- quality vs cost and quality vs speed, with the best-value models highlighted
- the quality ranking
- a heatmap of every criterion, and quality by text length
- typical vs slow answer times, and cost per 1,000 requests
- a sortable table of every number

Unjudged criteria are reported as "pending", never silently treated as zero. Scores on `review_status: unreviewed` cases are reported with a flag; the README explains that Tibetan scores are provisional until native review.

## 5. Reproducing and comparing runs

- A run folder is self-contained: inputs chosen, manifest, every raw output, every score, every judgment. Delete nothing; make a new run folder for a new attempt.
- Two runs are comparable only if the manifest shows the same case ids and prompt hashes. `report.mjs --compare <runA> <runB>` prints the deltas per model and task.
- Random sampling (`--limit`) uses a fixed seed stored in the manifest, so the same slice can be rerun.

## 6. Commands

```bash
# Check data
node benchmark/scripts/validate.mjs

# Dry run: show the plan and the estimated cost, call nothing
node benchmark/scripts/run.mjs --run 2026-10-20-full --dry-run

# Run everything with 40 workers (resumable)
node benchmark/scripts/run.mjs --run 2026-10-20-full --workers 40

# A quick slice: 10 cases per dataset, only two models
node benchmark/scripts/run.mjs --run smoke --limit 10 --models z-ai/glm-5.2,gemini-2.5-flash-lite

# Automatic scores + judge queue
node benchmark/scripts/score.mjs --run 2026-10-20-full

# (Claude judges in the session, writing judgments/claude-session/*.jsonl)

# Re-run only the calls that failed (rate limits etc.)
node benchmark/scripts/run.mjs --run 2026-10-20-full --workers 20 --retry-failed

# Report (+ charts.html)
node benchmark/scripts/report.mjs --run 2026-10-20-full
```
