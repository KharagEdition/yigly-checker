# Yigly Checker Benchmark

Test sets for measuring how well Yigly Checker's four AI features work, in **English and Tibetan**:

- **Grammar** — does it find and fix real mistakes, and leave correct text alone?
- **Translation** — English → Tibetan and Tibetan → English
- **Tone** — does the rewrite match the requested tone and keep the facts?
- **Humanize** — does AI-sounding text come out natural, in the chosen voice, with nothing lost or invented?

The goal is to compare models and prompt versions on the same fixed data, so a change can be shown to make things better or worse, not just feel better.

> **Status: pipeline and data ready (2,600 cases, 30/40/30 length mix overall).** A full run has not been done yet. See `FLOW.md` for how a run works, `RUBRICS.md` for how outputs are scored, and the checklist below for what must be true before a run counts.

## What's here

```
benchmark/
├── README.md            this file
├── FLOW.md              how a run works: workers, retries, resume, files, judging, report
├── RUBRICS.md           the three scores and every automatic criterion, weight and anchor
├── JUDGE_GUIDE.md       the brief every judge follows: judge criteria, anchors, output format
├── SCHEMA.md            the exact format of every test case (read before editing data)
├── manifest.json        list of datasets and their expected sizes
├── models.json          models under test, provider routing, prices, concurrency caps
├── data/                test cases (JSONL; one case per line)
│   ├── grammar/{en,bo}.jsonl
│   ├── translation/{en-bo,bo-en}.jsonl
│   ├── tone/{en,bo}.jsonl
│   └── humanize/{en,bo}.jsonl
├── scripts/
│   ├── validate.mjs     checks every data file against SCHEMA.md
│   ├── run.mjs          runs cases × models with a worker pool (resumable)
│   ├── score.mjs        automatic rubric criteria + the blind judge queue
│   ├── judge-prep.mjs   cuts the blind queue into chunks for the judges
│   ├── judge-ingest.mjs checks and ingests the judges' scores
│   ├── judge-agreement.mjs  how consistent the judge is with itself
│   ├── report.mjs       merges scores and judgments into report.md / summary.json
│   ├── charts.mjs       draws charts.html (tab per task)
│   ├── price-probe.mjs  measures a model's real $/1M input and output on its pinned host
│   ├── test-metrics.mjs unit checks for the metrics
│   ├── model-shootout.mjs  the earlier quick comparison (kept for reference)
│   └── lib/             shared code: providers, prompts, parsing, metrics, data loading
└── results/<run>/       one folder per run: manifest, outputs, scores, judge-queue, judgments, report
```

**2,600 test cases in total.** Each line of a `.jsonl` file is one case.

| Dataset | Cases | Short / medium / long |
|---|---|---|
| grammar/en | 354 | 106 / 142 / 106 |
| grammar/bo | 734 | 220 / 292 / 222 |
| translation/en-bo | 270 | 81 / 108 / 81 |
| translation/bo-en | 284 | 85 / 114 / 85 |
| tone/en | 174 | 52 / 70 / 52 |
| tone/bo | 194 | 44 / 62 / 88 |
| humanize/en | 230 | 69 / 92 / 69 |
| humanize/bo | 360 | 140 / 94 / 126 |

### Tibetan grammar set (667 error cases, 67 clean controls)

Built around the mistakes Tibetan writers actually make, with each correction following standard grammar rules:

| Category | What's wrong |
|---|---|
| Ergative / genitive / la-don / connective / concessive allomorphs | The particle doesn't match the final letter of the previous syllable (e.g. བཀྲ་ཤིས་**གྱིས** → བཀྲ་ཤིས་**ཀྱིས**) |
| Missing ergative | The agent of a transitive past verb has no ergative (ང་ → ངས་) |
| Final / question particles | Wrong ending letter (ཡིན་**དོ** → ཡིན་**ནོ**) |
| Missing tsheg, shad | Syllables run together; sentence not closed; tsheg dropped before shad after ང |
| Honorifics | Ordinary words used for an honorific subject (ཁྱེད་རང་ … འགྲོ → ཕེབས) |
| Spelling | Common misspellings of everyday words |

Every case lists each error with its type, the exact wrong and right text, and a one-line explanation, using the same issue types the app shows (`spelling`, `grammar`, `punctuation`, `honorific`, `word_choice`).

## Check the data

```bash
node benchmark/scripts/validate.mjs
```

This checks formats, counts, ids, duplicates, scripts (Tibetan vs. English), that "must keep" items really appear, and, for grammar, that applying the listed fixes to the input gives exactly the expected text. Run it after any edit. To check one file, pass its path, e.g. `node benchmark/scripts/validate.mjs benchmark/data/grammar/bo.jsonl`.

## Review by native speakers (needed before trusting Tibetan results)

All cases were written synthetically and start as `"review_status": "unreviewed"`. **The Tibetan data must be checked by native speakers** before its scores mean anything.

For each case a reviewer:
1. Checks the Tibetan is natural and the "correct" version really is correct.
2. Fixes the case if needed, keeping the format.
3. Sets `review_status` to `reviewed`, or `rejected` if it should not be used, and adds a `notes` line if something is worth recording.
4. Runs the validator.

Benchmark runs should report scores on **reviewed cases only**, with the unreviewed count shown, until review is complete.

### Where to start reviewing

The particle-agreement grammar cases were generated from the standard rules and checked by script, so they are lower risk. Review these first:

- **Honorifics everywhere:** grammar `honorific_mismatch` cases, `formal` / `academic` tone references, and translations addressed to lamas, teachers or elders. Is the honorific level right and natural?
- **Register:** many cases mix modern colloquial endings (སོང, བྱུང, པ་རེད, གི་ཡོད) with literary ones (བྲིས་སོ, ཡིན་ནོ, ཡིན་ནམ). Decide which register the app should treat as correct, and adjust.
- **New or uncommon terms:** laptop, cloud backup, server, projector, carbon emissions, company (ཀུང་སི), litre, ticket. These are marked in `notes` where the term isn't settled.
- **Tibetan humour** in `funny` tone cases, and informal "My voice" samples in humanize: do they read like real Tibetan, not translated English?
- **Orthography convention:** sentences ending in ག have no shad (standard practice), and a tsheg stays before the shad after ང. Confirm this is the house style.
- **Dates:** a month written without ཕྱི་ could be read as a Tibetan lunar month; affected cases have notes.
- **English grammar:** two minor judgement calls are worth a look: `grammar-en-048` ("many homeworks" → "a lot of homework") and `grammar-en-103` (comma before "but").

## Length mix

Real users paste anything from one sentence to several paragraphs, so the data targets roughly **30% short (< 100 characters), 40% medium (100–400), 30% long (> 400, up to ~1,500)**. Grammar and translation hit it exactly; Tibetan tone and humanize lean towards long texts. The original cases kept their ids and the new ones were appended. `manifest.json` records each file's mix. The report always breaks scores down by length bucket, because long texts are where checkers slip.

## Running a benchmark

The full flow is in `FLOW.md`; the short version:

```bash
node benchmark/scripts/validate.mjs                                  # data is well-formed
node benchmark/scripts/test-metrics.mjs                              # metrics behave
node benchmark/scripts/run.mjs --run <name> --dry-run                # plan + cost estimate, no calls
node benchmark/scripts/run.mjs --run <name> --workers 40             # run (resumable)
node benchmark/scripts/score.mjs --run <name>                        # automatic criteria + judge queue
# Claude (in the session) judges results/<name>/judge-queue/*.jsonl -> judgments/claude-session/
node benchmark/scripts/report.mjs --run <name>                       # report.md + summary.json
```

- **Models:** `models.json`, 45 models (4 Gemini, 6 OpenAI, 2 Claude, 33 Chinese and open-source models on OpenRouter). Every model answered a test on all 8 datasets (`results/new-models-smoke/`). A full run is about 110,000 calls, roughly $55. Google, OpenAI and Anthropic models are called on their own APIs with their own keys; **all Chinese and open-source models go through OpenRouter** (`OpenRouter_API_KEY`). OpenRouter is never used for Google/OpenAI/Anthropic models.
- **Prompts:** the app's real prompts from `backend/src/modules/*/*.prompt.ts`, recorded by hash in each run's manifest.
- **Parallelism:** a shared worker pool (`--workers`, 30–50 is fine) with a per-model concurrency cap, retries with backoff, and append-as-you-go output files; a stopped run continues with the same command.
- **Scoring:** three scores per answer. **Auto** (code), **Judge** (Claude reading every answer, no API key, blind shuffled labels, `JUDGE_GUIDE.md`) and **Combined = 70% Judge + 30% Auto**, which ranks the models: per task (grammar, tone, humanize) and overall. See `RUBRICS.md` §0. A native reviewer's judgments can sit beside Claude's in `judgments/<name>/`.
- **Charts:** every report also writes `charts.html`, a tab per task with ranking, score vs cost, score vs speed, judge vs automatic, criteria heatmap, length breakdown and a sortable table.

## Tone quality: comparing versions of the tone prompt

`data/tone/*` asks for one rewrite per case, so it cannot tell whether the app's three variations differ, and its cases do not name the kind of text. A second, smaller set does:

- `data/tone-quality/en.jsonl`: 84 cases (42 inputs, each in 2 tones): chat messages, emails, short essays, lists, and texts full of names, numbers and links.
- `data/tone-quality/bo.jsonl`: 15 Tibetan cases. Written by an AI and **not yet checked by a native speaker**: treat its scores as provisional.

The cases use the tone schema (`SCHEMA.md`) with ids `toneq-<lang>-NNN`. They are not in `manifest.json`, so the main runs and their counts are unchanged.

```bash
node benchmark/scripts/tone-quality.mjs validate
node benchmark/scripts/tone-quality.mjs run --run <name> --arm baseline --prompt-ref origin/main   # the prompt on main
node benchmark/scripts/tone-quality.mjs run --run <name> --arm new                                 # the prompt in the working tree
node benchmark/scripts/tone-quality.mjs queue --run <name>                                         # blind judge chunks
# judges score judge-work/<chunk>.txt into judge-work/raw/<chunk>.txt (RUBRICS.md §3b)
node benchmark/scripts/tone-quality.mjs report --run <name>                                        # report.md + summary.json
```

It uses the first model of the app's chain for each language unless `--models` is given, pinned to the hosts the app uses, and asks for 3 variations. Scores: meaning kept, tone fit, naturalness and variety from the judge, plus automatic checks (`RUBRICS.md` §3b). First results and the method are in `docs/engineering/TONE-QUALITY.md`.

## Grammar quality: comparing versions of the English grammar and grammar + clarity prompts

- **Grammar mode** uses `data/grammar/en.jsonl` (354 cases with a reference answer), scored by code: F0.5,
  precision, strict and lenient recall, exact match, error-free texts changed, minimal edit. Where prompts
  disagree, `gqueue` builds a blind judge queue (a single reference misses other valid fixes).
- **Clarity mode** uses `data/grammar-clarity/en.jsonl`: 62 English texts (wordy, tangled, passive, vague,
  errors, 10 clear texts that must stay, facts, casual, technical, lists, mixed script), ids `clarity-en-NNN`,
  judged blind (`RUBRICS.md` §1b). Not in `manifest.json`.
- Candidate prompts live in `research/grammar-prompts/` (one module per version).

```bash
node benchmark/scripts/grammar-quality.mjs validate
node benchmark/scripts/grammar-quality.mjs run --run <name> --arm main --prompt ref:origin/main --data grammar
node benchmark/scripts/grammar-quality.mjs run --run <name> --arm g4 --prompt file:benchmark/research/grammar-prompts/g4-kinds-runons.mjs --data grammar
node benchmark/scripts/grammar-quality.mjs run --run <name> --arm app --prompt tree:clarity --data clarity   # the working tree's prompt
node benchmark/scripts/grammar-quality.mjs auto --run <name>                                  # grammar data, code scores
node benchmark/scripts/grammar-quality.mjs gqueue --run <name> --arms main,g4 --model <id>    # judge where they differ
node benchmark/scripts/grammar-quality.mjs queue --run <name>                                 # clarity data, blind judge
node benchmark/scripts/grammar-quality.mjs report --run <name>   |   greport --run <name>
```

Default model: Ling 3.0 Flash; add `--models` for others. Results and method: `docs/engineering/GRAMMAR-QUALITY.md`.

## Before a run counts (checklist)

1. `validate.mjs` passes and `manifest.json` counts match the data files.
2. `test-metrics.mjs` passes.
3. Each model in `models.json` answers a 1-case smoke run (`--limit 1`) without format errors; fix prompt/parse issues before spending on a full run.
4. `--dry-run` cost estimate is acceptable and the OpenRouter key has credit (`/api/v1/key` shows `limit_remaining`).
5. Prompt hashes in the manifest are the ones you intend to measure (change prompts, then start a new run).
6. For Tibetan scores to be more than provisional: native-speaker review of the cases (`review_status: reviewed`) and `--reviewed-only` runs.
7. Keep benchmark sentences out of prompts, few-shot examples and fine-tuning data.

## Adding or changing cases

- Follow `SCHEMA.md`; keep ids sequential (`…-001`, `…-002` in line order) and update `count` in `manifest.json` if the size changes.
- New cases start as `unreviewed`.
- Run the validator before committing.
- Don't reuse benchmark sentences in prompts or examples given to the model, or the benchmark stops measuring anything.
