# English without a hosted AI: rule engines and small local models (2026-11-18)

Scripts behind [`docs/ai-models/ENGLISH-OPEN-SOURCE-ENGINES.md`](../../../docs/ai-models/ENGLISH-OPEN-SOURCE-ENGINES.md).
They run the open-source engines over the benchmark's 354 English grammar cases
(`benchmark/data/grammar/en.jsonl`) and score them with the same method as the 16 hosted models of
`benchmark/results/en-fast-2026-10-23`, whose answers are read from that run's judge queue.

Nothing here runs in the app. No user text is used; the cases are the benchmark's own.

## What each file does

| File | Does |
|---|---|
| `run.mjs` | Harper (`harper.js`, in-process WASM) and a local LanguageTool server over every case. The first suggestion of each non-overlapping match is applied. Env: `DIALECT` (Harper: American, British, Indian…), `LT_LANG` (`en-US`, `en-GB`), `PROPER=1` (don't flag a capitalised word in mid-sentence as misspelt). Writes `rule-results.json`. |
| `perrule.mjs` | How often each LanguageTool rule category and each Harper lint kind is right, and the "safe rules" output (only the high-precision categories). Writes `perrule.json`, `safe-results.json`. |
| `llm-run.mjs` | A small model served by `llama-server` (llama.cpp) on port 8090, with the production grammar prompt. Writes `llm-<name>.json`. |
| `score.py` | Edit-level precision, recall and F0.5, exact match and false alarms for every engine, every local model and the 16 hosted models. |
| `detail.py` | The share of errors each system fixes per error type and subtype; which rules fire on texts that need no change. |
| `results/` | The outputs and scores of the 2026-11-18 run. |

## Run it again

From a scratch folder (not the repo):

```bash
REPO=/path/to/yigly-checker
cp $REPO/benchmark/research/english-oss/* .
cp $REPO/benchmark/data/grammar/en.jsonl .
git -C $REPO show origin/main:benchmark/results/en-fast-2026-10-23/judge-queue/grammar-en.jsonl > judge-grammar.jsonl
git -C $REPO show origin/main:benchmark/results/en-fast-2026-10-23/judge-queue/mapping.FROZEN.json > mapping.json
npm i harper.js@3.2.0                       # Apache-2.0
# LanguageTool 6.6 (LGPL-2.1), Java 17+: https://languagetool.org/download/LanguageTool-stable.zip
java -cp LanguageTool-6.6/languagetool-server.jar org.languagetool.server.HTTPServer --port 8081 &
DIALECT=British LT_LANG=en-GB PROPER=1 node run.mjs en.jsonl rule-results.json
node perrule.mjs
python score.py . safe-results.json
# Small models: llama.cpp (MIT) Windows/Linux CPU build, and GGUF files from the makers' own repos:
#   Qwen/Qwen3-1.7B-GGUF (Qwen3-1.7B-Q8_0.gguf), google/gemma-4-E2B-it-qat-q4_0-gguf
llama-server -m qwen3-1.7b-q8.gguf --port 8090 -t 8 -c 4096 --jinja &
REPO=$REPO node llm-run.mjs qwen3-1.7b llm-qwen3-1.7b.json
python score.py . safe-results.json
```

## Scoring method, and its limits

- Text is split into word and punctuation tokens. An **edit** is a changed span, found by a diff
  between the input and a correction. A system's edit counts as right only when it is exactly one
  of the edits between the input and the expected text. This is close to how ERRANT/M² score
  grammar correction, but simpler. A different correction that is also good counts as wrong, for
  every system alike.
- **F0.5** weighs precision twice as much as recall, as grammar-correction research does: a wrong
  underline costs the user more than a missed one.
- **False alarms:** of the 32 cases that need no change, how many the system changed.
- The cases were written by AI (`review_status: unreviewed`) and lean towards learner errors and
  Tibetan/Himalayan names. That is our users' writing, but not a published test set. Numbers on
  BEA-2019 or CoNLL-2014 would differ.
- The "safe rules" categories were picked on this same data, so their scores are optimistic.
  Check them on fresh cases before relying on them.
