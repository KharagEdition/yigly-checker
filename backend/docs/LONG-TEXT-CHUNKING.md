# Long texts: measure, then split and stream (timeout plan, Step 3)

Status: **measured 2026-12-10; code behind flags, default off** (PR 2 of this step). Written by an AI agent
overnight; decisions below are proposals for the owner to confirm before any flag is turned on.

Raw data: `benchmark/results/long-text-2026-12-10/` (`runs.jsonl` one line per run, `calls.jsonl` one line per
model call, `outputs/*.jsonl` the raw model answers to the benchmark texts, `summary.csv` / `summary.md` medians).
Script: `backend/scripts/long-text-bench.ts`, summary: `backend/scripts/long-text-bench-summary.ts`.

## 1. Short answer

- **Time is the output.** Every task answers at a steady 150–200 output tokens per second (Ling 3.0 flash for
  English, DeepSeek v4.1 flash for Tibetan) after a first token at 0.6–1.5 s. A grammar check or a rewrite writes
  the whole text back, so its time grows in a straight line with length: English grammar 250 words 3.0 s,
  500 words 4.5 s, 1,000 words 7.7 s, 2,000 words 15.1 s. There is no knee: the only "knee" is the 4,096-token
  output cap, where the answer is cut off and fails.
- **Tibetan costs about 4.4 output tokens per syllable** (English: 1.2 per word). One call can return at most about
  **900 Tibetan syllables (≈ 3,300 characters)** before the 4,096-token cap. Today's grammar limit is 5,000
  characters, so **a long Tibetan check today is cut off and fails** (measured: 1,437 syllables → truncated after
  21.8 s). Splitting fixes this, not only the speed.
- **Splitting works.** Pieces at paragraph and sentence ends, asked in parallel, bring a 2,000-word English check
  from 15.1 s to 3.6 s (300-word pieces, 8 at a time) and a 5,000-word one from "cut off at 24 s" to 8.1 s.
  Quality: English grammar and English→Tibetan as good or better in pieces; Tibetan→English 1.4 chrF lower;
  **Tibetan grammar lower (0.71 vs 0.78)**, so Tibetan checks are split only above 600 syllables until a native
  review (§4.3). Cost: the same output tokens plus the system prompt once per piece (+0–30 %, fractions of a cent).
- **1–3 s for the first visible result** is reachable only by **streaming** (first token 0.6–1.0 s for every
  English task at every length) or by showing **pieces as they finish** (first piece 1.3–2.3 s). A whole long
  check cannot finish in 3 s on these models: 5,000 English words is ≈ 6,000 output tokens ≈ 35 s of decoding,
  so even 8 pieces in parallel need ≈ 8 s.
- **Reply does not need any of this**: it writes three short replies whatever the length, 1.3–2.3 s at every
  length up to 5,000 words.
- **No new chunk cache** (§5). Re-checks would save a few seconds and a fraction of a cent, the existing response
  cache already works per piece if it is ever turned on, and a per-user cache means storing user text in a new
  place. Not worth it now.

## 2. What was measured

Tasks, through the backend's own prompts, model routing (`getModelChain`) and providers (OpenRouter with the
pinned hosts, Gemini direct), called from this PC with the local keys; no Yigly service (API, Firestore, Redis)
involved:

| Task id | What | Model (host) |
|---|---|---|
| grammar-en | `grammar` check, English | Ling 3.0 flash (antdigital/fp8) |
| grammar-bo | `grammar` check, Tibetan | DeepSeek v4.1 flash (deepinfra/fp8) |
| translate-en-bo | English → Tibetan, today's model | Gemini 2.5 flash-lite (direct) |
| translate-en-bo-g31 | English → Tibetan, the candidate behind `AI_TIBETAN_TRANSLATION_MODEL` | Gemini 3.1 flash-lite (OpenRouter) |
| translate-bo-en | Tibetan → English | DeepSeek v4.1 flash |
| tone-en | Rewrite, `standard`, 3 versions | Ling 3.0 flash |
| humanize-en | Humanize, `natural` | Ling 3.0 flash |
| reply-en | Reply, `neutral`, 3 replies | Ling 3.0 flash |

Texts: built from the repo's benchmark sets (`benchmark/data/grammar/{en,bo}`, `translation/{en-bo,bo-en}`), with
their expected corrections and reference translations, in paragraphs of 4–5 items; no user text. Lengths 50, 100,
250, 500, 1,000, 2,000, 5,000 English words; Tibetan texts have the same number of words × 1.43 syllables (the
measured ratio of Tibetan syllables to English words on the translation set, 1.38–1.49).

Each call is streamed so the time to the first token is known; "total" is the last byte. "OK" means the answer
passed the app's own checks (JSON parse as in `ai-executor.ts`, the zod output schema). Quality: grammar = share of
the expected token edits the answer made minus the edits it should not have made (1.00 = perfect); translation =
chrF against the reference (0–100). 3 runs per cell (1 when the first run already hit the output cap).

Spend: see §8.

## 3. Results: one call with the whole text

Medians. "Units" = words, or Tibetan syllables. Cost per call in USD.

| Task | Words | Units | First token s | Total s | Out tokens | OK runs | Truncated | Quality | Cost $ |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| grammar-en | 50 | 55 | 0.7 | 1.1 | 68 | 3/3 | 0 | 1.00 | 0.00001 |
| grammar-en | 100 | 104 | 0.7 | 1.5 | 128 | 3/3 | 0 | 1.00 | 0.00002 |
| grammar-en | 250 | 254 | 0.9 | 3.0 | 316 | 3/3 | 0 | 0.88 | 0.00002 |
| grammar-en | 500 | 507 | 0.7 | 4.5 | 622 | 3/3 | 0 | 0.85 | 0.00005 |
| grammar-en | 1000 | 1004 | 0.6 | 7.7 | 1223 | 3/3 | 0 | 0.84 | 0.00009 |
| grammar-en | 2000 | 2016 | 0.8 | 15.1 | 2400 | 3/3 | 0 | 0.76 | 0.00018 |
| grammar-en | 5000 | 5027 | 0.8 | 24.4 | 4096 | 0/1 | 1 | - | 0.00034 |
| grammar-bo | 50 | 77 | 1.6 | 3.0 | 348 | 3/3 | 0 | 0.89 | 0.00012 |
| grammar-bo | 100 | 150 | 1.3 | 5.2 | 674 | 3/3 | 0 | 0.84 | 0.00021 |
| grammar-bo | 250 | 366 | 0.7 | 9.6 | 1616 | 3/3 | 0 | 0.85 | 0.00049 |
| grammar-bo | 500 | 717 | 1.2 | 16.3 | 3115 | 3/3 | 0 | 0.77 | 0.00093 |
| grammar-bo | 1000 | 1437 | 2.1 | 21.8 | 4096 | 0/1 | 1 | - | 0.00123 |
| grammar-bo | 2000 | 2870 | 1.3 | 21.7 | 4096 | 0/1 | 1 | - | 0.00125 |
| grammar-bo | 5000 | 7168 | 2.0 | 22.3 | 4096 | 0/1 | 1 | - | 0.00131 |
| translate-en-bo | 50 | 50 | 1.9 | 3.9 | 238 | 0/3 | 0 | - | 0.00017 |
| translate-en-bo | 100 | 109 | 0.9 | 3.9 | 136 | 0/2 | 1 | - | 0.00014 |
| translate-en-bo | 250 | 261 | 0.9 | 8.6 | 1104 | 0/2 | 1 | - | 0.00054 |
| translate-en-bo | 500 | 509 | 1.0 | 23.2 | 4093 | 0/1 | 1 | - | 0.00177 |
| translate-en-bo | 1000 | 1007 | 1.0 | 26.8 | 4092 | 0/1 | 1 | - | 0.00183 |
| translate-en-bo | 2000 | 2051 | 0.9 | 20.9 | 122 | 0/1 | 1 | - | 0.00037 |
| translate-en-bo | 5000 | 5006 | 1.3 | 25.5 | 4093 | 0/1 | 1 | - | 0.00232 |
| translate-en-bo-g31 | 50 | 50 | 1.0 | 2.0 | 272 | 3/3 | 0 | 62.0 | 0.00060 |
| translate-en-bo-g31 | 100 | 109 | 1.0 | 2.8 | 523 | 3/3 | 0 | 67.6 | 0.00099 |
| translate-en-bo-g31 | 250 | 261 | 1.2 | 4.9 | 1200 | 3/3 | 0 | 69.1 | 0.00206 |
| translate-en-bo-g31 | 500 | 509 | 0.8 | 8.7 | 2179 | 3/3 | 0 | 71.0 | 0.00360 |
| translate-en-bo-g31 | 1000 | 1007 | 0.6 | 14.4 | 4092 | 0/1 | 1 | - | 0.00662 |
| translate-en-bo-g31 | 2000 | 2051 | 0.9 | 14.9 | 4092 | 0/1 | 1 | - | 0.00695 |
| translate-en-bo-g31 | 5000 | 5006 | 0.9 | 15.2 | 4092 | 0/1 | 1 | - | 0.00784 |
| translate-bo-en | 50 | 81 | 1.2 | 1.7 | 84 | 3/3 | 0 | 60.5 | 0.00003 |
| translate-bo-en | 100 | 144 | 1.2 | 2.5 | 201 | 3/3 | 0 | 67.8 | 0.00007 |
| translate-bo-en | 250 | 360 | 0.9 | 4.1 | 397 | 3/3 | 0 | 69.8 | 0.00013 |
| translate-bo-en | 500 | 735 | 1.4 | 7.2 | 794 | 3/3 | 0 | 69.5 | 0.00025 |
| translate-bo-en | 1000 | 1441 | 1.5 | 13.1 | 1535 | 3/3 | 0 | 74.3 | 0.00048 |
| translate-bo-en | 2000 | 2877 | 1.3 | 20.9 | 2759 | 3/3 | 0 | 77.7 | 0.00085 |
| translate-bo-en | 5000 | 7183 | 3.8 | 31.4 | 4096 | 0/1 | 1 | - | 0.00131 |
| tone-en | 50 | 55 | 1.2 | 2.3 | 192 | 3/3 | 0 | - | 0.00002 |
| tone-en | 100 | 104 | 0.6 | 2.6 | 366 | 3/3 | 0 | - | 0.00003 |
| tone-en | 250 | 254 | 0.7 | 5.6 | 912 | 3/3 | 0 | - | 0.00007 |
| tone-en | 500 | 507 | 0.7 | 11.9 | 1805 | 0/3 | 0 | - | 0.00012 |
| tone-en | 1000 | 1004 | 0.7 | 22.0 | 3549 | 0/3 | 0 | - | 0.00024 |
| tone-en | 2000 | 2016 | 0.7 | 19.5 | 2389 | 0/2 | 1 | - | 0.00021 |
| tone-en | 5000 | 5027 | 1.0 | 30.0 | 4096 | 0/1 | 1 | - | 0.00035 |
| humanize-en | 50 | 55 | 1.0 | 1.4 | 62 | 3/3 | 0 | - | 0.00003 |
| humanize-en | 100 | 104 | 0.6 | 1.5 | 122 | 3/3 | 0 | - | 0.00003 |
| humanize-en | 250 | 254 | 0.7 | 2.9 | 310 | 3/3 | 0 | - | 0.00003 |
| humanize-en | 500 | 507 | 0.7 | 4.5 | 617 | 3/3 | 0 | - | 0.00006 |
| humanize-en | 1000 | 1004 | 0.7 | 7.6 | 1214 | 3/3 | 0 | - | 0.00011 |
| humanize-en | 2000 | 2016 | 0.8 | 17.1 | 2387 | 3/3 | 0 | - | 0.00020 |
| humanize-en | 5000 | 5027 | 0.9 | 31.1 | 4096 | 1/1 | 1 | - | 0.00040 |
| reply-en | 50 | 55 | 0.8 | 1.3 | 72 | 3/3 | 0 | - | 0.00002 |
| reply-en | 100 | 104 | 0.8 | 2.3 | 203 | 1/3 | 0 | - | 0.00002 |
| reply-en | 250 | 254 | 0.6 | 2.1 | 180 | 3/3 | 0 | - | 0.00002 |
| reply-en | 500 | 507 | 0.6 | 1.7 | 85 | 3/3 | 0 | - | 0.00002 |
| reply-en | 1000 | 1004 | 1.1 | 1.7 | 72 | 3/3 | 0 | - | 0.00002 |
| reply-en | 2000 | 2016 | 0.8 | 1.5 | 72 | 3/3 | 0 | - | 0.00005 |
| reply-en | 5000 | 5027 | 0.8 | 1.5 | 73 | 3/3 | 0 | - | 0.00009 |

Reading it:

- **Total ≈ first token + output tokens ÷ ~165 tok/s.** English grammar and humanize write ≈ 1.2 tokens per word;
  Tibetan grammar ≈ 4.4 per syllable; English→Tibetan ≈ 4.3 per English word; Tibetan→English ≈ 1.0 per syllable.
- **Output cap (4,096 tokens) reached at:** English grammar/humanize ≈ 3,300 words; Tibetan grammar ≈ 900
  syllables; English→Tibetan ≈ 900 words; Tibetan→English ≈ 4,000 syllables; Rewrite (3 versions) ≈ 1,100 words.
- **Rewrite (3 versions) fails above 250 words** (0/3 OK at 500 and 1,000 words): the model writes three long
  versions and the JSON breaks (unescaped quotes, a stray `</answer>`). Today's 3,000-character limit is ≈ 550 words,
  so long rewrites already fail in production sometimes. Follow-up (prompt or 1 version for long texts), not part of
  this step.
- **Gemini 2.5 flash-lite English→Tibetan failed every length in this run** (plain Tibetan instead of JSON, or
  runaway output). This is the known problem from `docs/ai-models/LATENCY-AND-TRANSLATION-2026-12.md`; Gemini 3.1
  flash-lite (the flagged candidate) answers correctly up to 500 words. Calls to Gemini direct from this PC also had
  a slow first byte (1–2 s); Heroku's location may differ.
- **Reply** is flat: 1.3–2.3 s at all lengths.
- **Tibetan→English gets better with longer context** (chrF 60 at 50 words → 78 at 2,000), so translation pieces
  should be as large as the time target allows.

## 4. Results: pieces in parallel

The text split by `splitIntoChunks` (§6.1) into pieces of at most N words (Tibetan: N × 1.43 syllables), asked 4 or
8 at a time. "First piece" = when the first piece's answer was complete; "total" = when the last one was.

One run per cell (the 2,000- and 5,000-word cells repeat the same pattern; the quality runs below are 2 runs each). `translate-en-bo` (Gemini 2.5 flash-lite) was stopped after two cells: it truncated or broke JSON in pieces too.

| Task | Words | Mode | Chunk words | Conc. | Pieces | First piece s | Total s | Slowest piece s | OK runs | Truncated | Quality | Cost $ |
|---|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| grammar-bo | 2000 | chunked | 35 | 4 | 67 | 1.5 | 32.7 | 4.0 | 1/1 | 0 | 0.72 | 0.00487 |
| grammar-bo | 2000 | chunked | 35 | 8 | 67 | 1.4 | 17.1 | 4.5 | 1/1 | 0 | 0.72 | 0.00487 |
| grammar-bo | 2000 | chunked | 70 | 4 | 34 | 1.9 | 25.5 | 5.1 | 1/1 | 0 | 0.71 | 0.00414 |
| grammar-bo | 2000 | chunked | 70 | 8 | 34 | 2.0 | 12.8 | 3.7 | 1/1 | 0 | 0.72 | 0.00414 |
| grammar-bo | 2000 | chunked | 140 | 4 | 16 | 4.0 | 20.8 | 6.1 | 1/1 | 0 | 0.68 | 0.00393 |
| grammar-bo | 2000 | chunked | 140 | 8 | 16 | 4.0 | 11.4 | 7.2 | 1/1 | 0 | 0.70 | 0.00393 |
| grammar-bo | 5000 | chunked | 35 | 4 | 181 | 1.6 | 85.3 | 2.9 | 1/1 | 0 | 0.70 | 0.01444 |
| grammar-bo | 5000 | chunked | 35 | 8 | 181 | 1.5 | 43.2 | 4.5 | 1/1 | 0 | 0.71 | 0.01231 |
| grammar-bo | 5000 | chunked | 70 | 4 | 83 | 2.4 | 60.7 | 4.1 | 1/1 | 0 | 0.69 | 0.01256 |
| grammar-bo | 5000 | chunked | 70 | 8 | 83 | 2.0 | 32.8 | 4.2 | 1/1 | 0 | 0.69 | 0.01040 |
| grammar-bo | 5000 | chunked | 140 | 4 | 40 | 4.2 | 53.0 | 7.4 | 1/1 | 0 | 0.67 | 0.01174 |
| grammar-bo | 5000 | chunked | 140 | 8 | 40 | 4.3 | 26.2 | 6.3 | 1/1 | 0 | 0.69 | 0.00987 |
| grammar-en | 2000 | chunked | 150 | 4 | 17 | 1.6 | 8.4 | 5.7 | 1/1 | 0 | 0.81 | 0.00022 |
| grammar-en | 2000 | chunked | 150 | 8 | 17 | 1.2 | 4.7 | 2.1 | 1/1 | 0 | 0.81 | 0.00022 |
| grammar-en | 2000 | chunked | 300 | 4 | 8 | 2.3 | 5.3 | 3.2 | 1/1 | 0 | 0.80 | 0.00019 |
| grammar-en | 2000 | chunked | 300 | 8 | 8 | 2.3 | 3.6 | 3.6 | 1/1 | 0 | 0.80 | 0.00021 |
| grammar-en | 2000 | chunked | 600 | 4 | 4 | 2.5 | 4.7 | 4.7 | 1/1 | 0 | 0.79 | 0.00019 |
| grammar-en | 2000 | chunked | 600 | 8 | 4 | 2.6 | 6.1 | 6.1 | 1/1 | 0 | 0.79 | 0.00019 |
| grammar-en | 5000 | chunked | 150 | 4 | 39 | 1.5 | 18.4 | 3.5 | 1/1 | 0 | 0.80 | 0.00065 |
| grammar-en | 5000 | chunked | 150 | 8 | 39 | 1.3 | 10.2 | 3.7 | 1/1 | 0 | 0.80 | 0.00057 |
| grammar-en | 5000 | chunked | 300 | 4 | 21 | 2.3 | 14.3 | 3.7 | 1/1 | 0 | 0.77 | 0.00053 |
| grammar-en | 5000 | chunked | 300 | 8 | 21 | 1.7 | 8.1 | 5.1 | 1/1 | 0 | 0.79 | 0.00053 |
| grammar-en | 5000 | chunked | 600 | 4 | 9 | 3.5 | 12.2 | 6.8 | 1/1 | 0 | 0.78 | 0.00051 |
| grammar-en | 5000 | chunked | 600 | 8 | 9 | 3.9 | 7.4 | 6.3 | 1/1 | 0 | 0.79 | 0.00050 |
| humanize-en | 2000 | chunked | 150 | 4 | 17 | 1.3 | 9.4 | 4.9 | 1/1 | 0 | - | 0.00026 |
| humanize-en | 2000 | chunked | 150 | 8 | 17 | 1.5 | 4.5 | 2.7 | 1/1 | 0 | - | 0.00026 |
| humanize-en | 2000 | chunked | 300 | 4 | 8 | 2.3 | 7.4 | 3.8 | 1/1 | 0 | - | 0.00023 |
| humanize-en | 2000 | chunked | 300 | 8 | 8 | 1.8 | 4.5 | 4.5 | 1/1 | 0 | - | 0.00020 |
| humanize-en | 2000 | chunked | 600 | 4 | 4 | 2.8 | 6.2 | 6.2 | 1/1 | 0 | - | 0.00021 |
| humanize-en | 2000 | chunked | 600 | 8 | 4 | 2.1 | 4.9 | 4.8 | 1/1 | 0 | - | 0.00019 |
| humanize-en | 5000 | chunked | 150 | 4 | 39 | 1.5 | 18.4 | 3.0 | 1/1 | 0 | - | 0.00086 |
| humanize-en | 5000 | chunked | 150 | 8 | 39 | 1.4 | 14.4 | 6.2 | 1/1 | 0 | - | 0.00069 |
| humanize-en | 5000 | chunked | 300 | 4 | 21 | 2.8 | 17.3 | 7.0 | 1/1 | 0 | - | 0.00063 |
| humanize-en | 5000 | chunked | 300 | 8 | 21 | 1.9 | 9.3 | 5.2 | 1/1 | 0 | - | 0.00055 |
| humanize-en | 5000 | chunked | 600 | 4 | 9 | 6.4 | 14.9 | 8.1 | 1/1 | 0 | - | 0.00054 |
| humanize-en | 5000 | chunked | 600 | 8 | 9 | 4.3 | 8.4 | 7.0 | 1/1 | 0 | - | 0.00051 |
| translate-bo-en | 2000 | chunked | 75 | 4 | 34 | 1.3 | 14.5 | 2.9 | 1/1 | 0 | 76.4 | 0.00142 |
| translate-bo-en | 2000 | chunked | 75 | 8 | 34 | 1.1 | 8.3 | 3.5 | 1/1 | 0 | 76.3 | 0.00145 |
| translate-bo-en | 2000 | chunked | 150 | 4 | 15 | 1.9 | 10.3 | 3.9 | 1/1 | 0 | 76.4 | 0.00120 |
| translate-bo-en | 2000 | chunked | 150 | 8 | 15 | 1.9 | 5.5 | 3.6 | 1/1 | 0 | 76.1 | 0.00115 |
| translate-bo-en | 2000 | chunked | 300 | 4 | 9 | 3.2 | 9.2 | 4.4 | 1/1 | 0 | 76.5 | 0.00106 |
| translate-bo-en | 2000 | chunked | 300 | 8 | 9 | 2.9 | 5.5 | 5.3 | 1/1 | 0 | 76.7 | 0.00104 |
| translate-bo-en | 5000 | chunked | 75 | 4 | 79 | 1.2 | 35.3 | 2.8 | 1/1 | 0 | 80.4 | 0.00637 |
| translate-bo-en | 5000 | chunked | 75 | 8 | 79 | 1.4 | 17.9 | 3.3 | 1/1 | 0 | 80.2 | 0.00361 |
| translate-bo-en | 5000 | chunked | 150 | 4 | 37 | 2.2 | 24.1 | 3.8 | 1/1 | 0 | 80.8 | 0.00523 |
| translate-bo-en | 5000 | chunked | 150 | 8 | 37 | 2.1 | 12.7 | 4.1 | 1/1 | 0 | 81.0 | 0.00283 |
| translate-bo-en | 5000 | chunked | 300 | 4 | 24 | 3.3 | 20.5 | 4.9 | 1/1 | 0 | 81.3 | 0.00461 |
| translate-bo-en | 5000 | chunked | 300 | 8 | 24 | 2.5 | 13.5 | 6.7 | 1/1 | 0 | 81.5 | 0.00266 |
| translate-en-bo-g31 | 2000 | chunked | 75 | 4 | 33 | 1.3 | 19.4 | 6.5 | 1/1 | 0 | 77.3 | 0.02143 |
| translate-en-bo-g31 | 2000 | chunked | 75 | 8 | 33 | 1.6 | 11.8 | 4.7 | 1/1 | 0 | 77.0 | 0.02137 |
| translate-en-bo-g31 | 2000 | chunked | 150 | 4 | 16 | 2.2 | 13.0 | 4.6 | 1/1 | 0 | 77.1 | 0.01784 |
| translate-en-bo-g31 | 2000 | chunked | 150 | 8 | 16 | 2.3 | 6.1 | 3.4 | 1/1 | 0 | 76.9 | 0.01777 |
| translate-en-bo-g31 | 2000 | chunked | 300 | 4 | 9 | 4.7 | 11.2 | 6.1 | 1/1 | 0 | 76.2 | 0.01620 |
| translate-en-bo-g31 | 2000 | chunked | 300 | 8 | 9 | 3.3 | 5.3 | 4.6 | 1/1 | 0 | 76.8 | 0.01613 |
| translate-en-bo-g31 | 5000 | chunked | 75 | 4 | 77 | 1.4 | 41.7 | 4.5 | 1/1 | 0 | 78.5 | 0.05135 |
| translate-en-bo-g31 | 5000 | chunked | 75 | 8 | 77 | 1.2 | 24.1 | 6.3 | 1/1 | 0 | 78.7 | 0.05119 |
| translate-en-bo-g31 | 5000 | chunked | 150 | 4 | 39 | 2.6 | 30.0 | 3.8 | 1/1 | 0 | 78.9 | 0.04305 |
| translate-en-bo-g31 | 5000 | chunked | 150 | 8 | 39 | 2.2 | 15.3 | 3.8 | 1/1 | 0 | 79.0 | 0.04327 |
| translate-en-bo-g31 | 5000 | chunked | 300 | 4 | 23 | 4.8 | 25.7 | 6.3 | 1/1 | 0 | 78.6 | 0.03899 |
| translate-en-bo-g31 | 5000 | chunked | 300 | 8 | 23 | 3.9 | 14.4 | 5.2 | 1/1 | 0 | 78.5 | 0.03836 |
| translate-en-bo | 5000 | chunked | 75 | 4 | 77 | 2.6 | 102.1 | 21.5 | 0/1 | 1 | 45.0 | 0.02556 |
| translate-en-bo | 5000 | chunked | 75 | 8 | 77 | 2.5 | 97.5 | 92.6 | 0/1 | 1 | 47.2 | 0.02406 |

### 4.1 What the piece size does

- Smaller pieces give an earlier first piece (150 words: 1.3–1.6 s; 300: 1.7–2.3 s; 600: 2.5–3.9 s) but more pieces
  for the same text, so more rounds when the concurrency limit is reached.
- With enough parallel slots, total time ≈ (pieces ÷ concurrency) rounds × time of one piece. One piece of 300
  English words takes ≈ 2.3–3.5 s.

### 4.2 Concurrency

8 at a time is about twice as fast as 4 for long texts. But every piece takes a slot of the server-wide AI limiter
(`aiRequestLimiter`, 10 slots per dyno, 3 s maximum wait, then 503). One long check at concurrency 8 would hold 8 of
the 10 slots for several seconds; two at once would make other users' requests wait and fail. **Default 4**,
documented as the ceiling until the limiter is sized for it (follow-up F2).

### 4.3 Quality, whole text vs pieces

Same text, sent whole and in pieces (8 at a time), 2 runs each. Lengths are the longest the whole call still
answers.

| Task | Words | Mode | Chunk words | Conc. | Pieces | First piece s | Total s | Slowest piece s | OK runs | Truncated | Quality | Cost $ |
|---|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| grammar-bo | 500 | chunked | 35 | 8 | 16 | 1.7 | 5.0 | 2.5 | 2/2 | 0 | 0.70 | 0.00120 |
| grammar-bo | 500 | chunked | 70 | 8 | 9 | 1.9 | 4.8 | 3.0 | 2/2 | 0 | 0.71 | 0.00104 |
| grammar-bo | 500 | whole | - | - | 1 | 15.0 | 15.0 | 15.0 | 2/2 | 0 | 0.78 | 0.00093 |
| grammar-en | 1000 | chunked | 150 | 8 | 9 | 1.4 | 3.2 | 1.9 | 2/2 | 0 | 0.85 | 0.00015 |
| grammar-en | 1000 | chunked | 300 | 8 | 4 | 2.1 | 3.6 | 3.6 | 2/2 | 0 | 0.86 | 0.00010 |
| grammar-en | 1000 | whole | - | - | 1 | 9.6 | 9.6 | 9.6 | 2/2 | 0 | 0.82 | 0.00011 |
| translate-bo-en | 1000 | chunked | 75 | 8 | 18 | 1.2 | 5.0 | 2.8 | 2/2 | 0 | 73.1 | 0.00074 |
| translate-bo-en | 1000 | chunked | 150 | 8 | 8 | 1.4 | 3.5 | 3.5 | 2/2 | 0 | 73.3 | 0.00063 |
| translate-bo-en | 1000 | whole | - | - | 1 | 12.5 | 12.5 | 12.5 | 2/2 | 0 | 74.6 | 0.00049 |
| translate-en-bo-g31 | 500 | chunked | 75 | 8 | 9 | 1.2 | 2.7 | 2.0 | 2/2 | 0 | 72.6 | 0.00545 |
| translate-en-bo-g31 | 500 | chunked | 150 | 8 | 4 | 2.2 | 2.7 | 2.7 | 2/2 | 0 | 72.6 | 0.00439 |
| translate-en-bo-g31 | 500 | whole | - | - | 1 | 7.3 | 7.3 | 7.3 | 2/2 | 0 | 69.1 | 0.00338 |

- **English grammar: pieces are as good or better** (0.85–0.86 vs 0.82) and 3× faster (3.2–3.6 s vs 9.6 s).
- **Tibetan grammar: pieces score lower** (0.70–0.71 vs 0.78 on the same 717 syllables), at every piece size tried
  (35/70/140 words, i.e. 50/100/200 syllables, all ≈ 0.68–0.72 in §4). The piece answers look sane (no cut
  sentences, no lost text); DeepSeek simply edits short Tibetan texts differently from a long one. The metric is
  automatic and the set small, so this needs a native look before trusting either way. **Decision: Tibetan checks
  are split only above 600 syllables** (where the whole call takes ≥ 14 s and nears the output cap); below that,
  as today. Turning the threshold down to 125 makes Tibetan 3× faster at the measured quality cost (F7, F8).
- **English→Tibetan (Gemini 3.1 flash-lite): pieces score higher** (72.6 vs 69.1 chrF) and are 2.7× faster.
- **Tibetan→English: pieces lose ≈ 1.4 chrF** (73.1–73.3 vs 74.6), 3.6× faster. Larger pieces (400 syllables)
  are chosen to keep context.
- **Cost of pieces:** the system prompt is sent once per piece: +0–30 % tokens on translation, ≈ +10 % on Tibetan
  grammar, ≈ 0 on English. In dollars: Tibetan→English 1,000 words $0.0005 → $0.0006.

## 5. Caching: what happens today, and a chunk cache

### 5.1 Today (`backend/src/utils/cache.ts`)

- **What is cached:** only `grammar` and `translation` answers. Rewrite, Humanize, Reply, Assist: never stored,
  only de-duplicated while in flight.
- **Key:** `<service>:v3:<HMAC-SHA256>` of the sorted request parameters (text, language, mode, the prompt version,
  …) under a key derived from `CACHE_KEY_SECRET`. No uid in the key: the cache is shared across users.
- **Value:** the parsed model answer, AES-256-GCM encrypted. Storage: Redis (`REDIS_URL`).
- **When something is stored:** only a **confirmed** answer: the model gave the same answer to the same request for
  3 different signed-in users (`CONFIRMATIONS_NEEDED = 3`, audit API-7). Votes and answers live 24 h
  (`CONFIRMED_TTL_SECONDS`).
- **Same request again:** in flight → the second caller waits for the first call (memory, per dyno, all services).
  After it finished → a model call again, unless 3 different users already got the same answer in the last 24 h.
  **Same user re-checking the same text never hits the cache** (one voter). **A similar text** (one character
  changed) is a different key: always a miss.
- **In production the cache is off**: it needs both `REDIS_URL` and `CACHE_KEY_SECRET`, and production storage was
  decided off (2026-12-02). Not checked against Heroku from here (no production calls).

### 5.2 Pieces and the existing cache (built)

Each piece goes through the same `withCache('grammar' | 'translation', …)` call as a check of that piece alone,
with the same parameters and the same voter. So if the cache is ever turned on, a piece that 3 users checked is
reused inside a longer text too, with no new storage and no new rules. Counted in analytics as `chunk_cache_hits`.

### 5.3 A per-user chunk cache for re-checks (not built)

The case: a user checks a 2,000-word text, edits one sentence, checks again. With pieces, the second check sends
all pieces again; a per-user piece cache (key: uid + piece text + settings, 24 h) would send only the changed piece.

| | Without | With a per-user piece cache |
|---|---|---|
| Time, 2,000 English words, 300-word pieces, 4 at a time | 5.3 s (all 8 pieces) | ≈ 2.3 s (1 piece) |
| Time, 2,000 Tibetan words (≈ 2,900 syllables), 100-syllable pieces, 4 at a time | 25.5 s (34 pieces) | ≈ 2 s (1 piece) |
| Model cost per re-check, English 2,000 words | ≈ $0.0002 | ≈ $0.00003 |
| Model cost per re-check, Tibetan 2,000 words | ≈ $0.004 | ≈ $0.0001 |

Saving: 3 s per long English re-check, ≈ 20 s per long Tibetan one, and well under a cent either way. Price: stored answers to user text keyed by user
for 24 h in Redis, which is off in production by decision; a new privacy statement; per-user keys that must never
be shared (a new class of bug). The owner's draft `sentence-cache-design.md` (in this folder, from 2026-11-02) goes
further (sentence windows, 30 days) and predates the confirmation rule; its numbers are for short editor checks.

**Decision: do not build it now.** The dollar saving is tiny; the time saving matters for long Tibetan texts (≈ 20 s)
but only above the 600-syllable split and only if production storage is turned on, which was decided off; the
existing cache already works per piece if it is. Revisit if analytics show many repeated long checks
(`chunk_count` > 1 with the same user within minutes) and production storage is turned on.

A cheaper "better way" for the editor, for later: the clients already know which paragraph changed; checking only
the changed paragraphs (the v2 `selection` path, with the model seeing only that paragraph) would give the same win
without storing anything. Follow-up F4.

## 6. Design (built, flags off)

### 6.1 Where to cut (`backend/src/utils/text-chunks.ts`)

1. Between paragraphs (blank line); 2. between lines; 3. between sentences: English `.` `!` `?` `…` (with closing
quotes/brackets) followed by a space, skipping common abbreviations and initials (`Dr.`, `e.g.`, `J. R.`) and
decimals; Tibetan shad `།`, double shad `༎` and the other shad marks, with any spaces and repeated shads after;
4. never inside a sentence, except a sentence longer than 2 × the piece size (no punctuation at all), which is cut at
a space or a tsheg, never inside a word or a syllable. A piece is only cut where it is at least half full, a tiny
last piece is joined to the one before, and the pieces cover the text exactly: `pieces.join('') === text`.

### 6.2 Grammar check (`grammar.service.ts`)

Above the size in §7, the text is split; each piece is asked with the normal prompt, through the normal cache, AI
limiter, model chain (and Step 2's hedging, inside the executor) and validation. The pieces' corrected texts are
joined with the original separators, and **the existing whole-text pipeline runs once on the join**: the veto
rules, the Tibetan rules, the diff (`computeCorrections`) against the whole original. So every offset is an offset
in the whole text, and nothing downstream knows there were pieces. Honorific register: all pieces agree → that,
different → `mixed`. Any piece failing fails the check (an unchecked piece would look correct), and the normal
failure path (rules fallback, refund) applies. The whole request keeps one time budget (`calcAiTimeout` of the
whole length); each piece gets that budget.

Words are charged once, by the word-quota middleware, before the service runs; pieces never charge. The
Idempotency-Key replay (Step 1) works on the whole request as before. Token usage: each piece records its real
tokens; the estimate correction happens once (first piece).

### 6.3 Translation (`translation.service.ts`)

Same pattern: pieces translated in parallel, joined in order with the original separators between them (paragraph
breaks stay paragraph breaks); notes de-duplicated; the Tibetan-script retry runs per piece.

### 6.4 Streaming Rewrite, Humanize, Reply (`utils/ai-stream.ts`, `utils/sse-answer.ts`)

Opt-in per request: `AI_STREAMING_ENABLED=true` **and** `Accept: text/event-stream`. Same route, same body, same
validation, same charging. Events: `start`, `delta {index, text}` (version `index`), `reset` (another model starts
over: clear what was shown), `done {data}` (exactly the JSON response's `data`, cleaned and checked: show this),
`error {code, message}` (words refunded unless a model's whole answer was shown, i.e. streamed with visible text: that stays charged even if
the final check then refused it, so a stream whose every shown answer failed its check is charged where the same failure over JSON
is refunded (otherwise a reply made to fail the check would be read for free); an answer that showed no text, a half answer cut off by a failing model
or a time limit is refunded; a client that hangs up is charged as for JSON). Streams walk the same model chain with the same per-request call cap; a
model that fails before its first text is replaced silently, one that fails mid-answer sends `reset`. No hedging for
streams (a second parallel stream would double the output tokens for little gain once text is flowing). A client
that goes away stops the model call. Everyone who does not opt in gets the JSON answer exactly as before.

Not streamed: grammar and translation (their answer is JSON that is diffed or post-processed whole; pieces give the
early result instead).

### 6.5 Analytics (numbers only, on the existing `api_request` event)

| Field | Meaning |
|---|---|
| `chunk_count` | Pieces the text was split into; null when sent whole |
| `chunk_cache_hits` | Pieces answered from the response cache; null when sent whole |
| `time_to_first_chunk_ms` | Request start → first piece answered (pieces) or first streamed text (streams); null otherwise |
| `streamed` | true when the answer was sent as server-sent events |

## 7. Chosen sizes and flags

Sizes are in units: English words, or Tibetan syllables (the text sent). "Split above": shorter texts are sent whole.

| Task | Piece | Split above | Why | Expected (from §3–4) |
|---|---:|---:|---|---|
| Grammar, English (and other non-Tibetan) | 300 words | 375 words | first piece ≈ 2.3 s; 2 rounds at concurrency 4 cover ≈ 2,400 words | 1,000 words: 9.6 s → 3.6 s; 2,000: 15.1 → 5.3 s |
| Grammar, Tibetan | 100 syllables | 600 syllables | quality (§4.3); above 600 whole is ≥ 14 s and near the cap | today's 5,000-char max (≈ 1,280 syllables): fails today → ≈ 10 s |
| Translation English→Tibetan | 150 words | 200 words | ≈ 4.3 output tokens per word; first piece ≈ 2.2 s | 500 words: 7.3 s → 2.7 s |
| Translation Tibetan→English | 400 syllables | 500 syllables | short English output; keep context | 1,000 words (1,440 syllables): 12.5 s → ≈ 4 s |
| Translation, other pairs | 300 units | 375 units | not measured; English-like output | — |

Concurrency: 4 (§4.2). 8 roughly halves long-text time again (2,000 English words 5.3 → 3.6 s) once the AI limiter
allows it.

What the owner's 1–3 s target means in practice: **first visible text in 1–3 s** for Rewrite/Humanize/Reply with
streaming (first token 0.6–1.0 s at every length); a **whole** English check up to ≈ 250 words in ≤ 3 s, and up to
≈ 1,000 words in ≈ 3.5 s with pieces; longer texts in 5–8 s (English) and 10–30 s (Tibetan, which writes 4× the
tokens). Reaching 1–3 s for whole long grammar checks needs the client to show pieces as they finish (a streamed
grammar answer, F3) or a faster model.

| Flag | Meaning | Default | Recommended |
|---|---|---|---|
| `AI_LONG_TEXT_CHUNKING_ENABLED` | Split long grammar checks and translations into pieces asked in parallel | `false` | `true` after a staging check; Tibetan first (it fixes truncation) |
| `AI_LONG_TEXT_CONCURRENCY` | Pieces of one request asked at the same time (1–8) | `4` | `4` until the AI limiter is resized (F2) |
| `AI_STREAMING_ENABLED` | Let clients ask for a streamed Rewrite/Humanize/Reply | `false` | `true` once a client uses it (harmless for others) |

## 8. Spend

About **$0.78** of the $8 cap, 2,733 model calls (`spend.json`; includes a conservative $0.10 for a first run that
was stopped and thrown away because two processes shared the spend file, and for calls in flight when a run was
stopped). Production-scale cost of pieces is in §4.3: unchanged for English, +10–30 % for Tibetan and translation,
fractions of a cent per long text.

## 9. Follow-ups

- **F1 Limits.** The owner's 5,000 words: today's per-request limits are 5,000 characters for grammar (≈ 940 English
  words, ≈ 1,280 Tibetan syllables) and 3,000 for the other tools; plans cap free at 500 and Starter at 2,000
  characters. With pieces, grammar could go to ≈ 30,000 characters (5,000 English words in ≈ 8 s at concurrency 8);
  raising it is a product decision (fair use, router 30 s cut-off for Tibetan).
- **F2 AI limiter.** Size `aiRequestLimiter` (10 per dyno) for pieces, or give long texts their own small pool, before
  concurrency 8.
- **F3 Clients.** Web, Android, iOS, Desktop, extension: send `Accept: text/event-stream` for Rewrite/Humanize/Reply
  and render `delta`/`reset`/`done`; show grammar pieces as they arrive (needs a streamed grammar answer, later).
- **F4 Changed-paragraph re-checks** in the editors instead of a cache (§5.3).
- **F5 Rewrite above 250 words** breaks its JSON (§3).
- **F6 English→Tibetan** on Gemini 2.5 flash-lite fails at every length here; the 3.1 candidate works up to 500 words
  per call, so translation pieces of ≤ 150 words keep it well inside.
- **F8 Native review of Tibetan pieces.** Compare whole vs piece answers on real Tibetan texts (the raw answers are
  in `outputs/quality.jsonl`); if pieces are fine, set the Tibetan split to 125 syllables (3× faster).
- **F7 Neighbour context.** Pieces are checked without the sentences around them. If native review finds
  cross-piece errors (agreement, honorific register across a paragraph break), add the previous sentence as
  read-only context.

## 10. Not verified

- Timings are from one PC in one evening; host speed varies by hour and Heroku's region differs.
- Quality numbers are automatic (token edits, chrF), on benchmark texts; no native Tibetan review of piece answers.
- The flags were never turned on against a real deployment; no client sends the streaming header yet.
- Production cache state was not read (no production calls); it is "off" by the 2026-12-02 decision.
