# Scoring rubrics

How every output is scored. One test case gets several scores, each on a named criterion, then a weighted total per task. Automatic criteria are computed by `scripts/score.mjs`; judged criteria are scored by Claude in the session (no API key), reading blind, shuffled outputs.

Conventions used throughout:

- Every criterion is on a **0–100** scale so totals are comparable across tasks.
- **Weights** sum to 100 per task. The task total = Σ weight × score / 100.
- A **format failure** (the model's output can't be parsed the way the app parses it, e.g. no JSON where JSON is required, or an empty reply) scores 0 on every criterion for that case. In the app the user would see an error, so that is the honest score.
- A **language-lock failure** (output in the wrong language/script) caps the case total at 20, whatever the other scores: the output is useless to the user even if it is otherwise good.
- Judged scores use a 5-point anchor scale mapped to 0/25/50/75/100. Anchors are written below so two judges, or the same judge on two days, land on the same number.
- Judges also write a one-sentence reason per score; it is kept with the judgment.

---

## 1. Grammar (`data/grammar/*`)

The app returns a corrected text and reconstructs per-error corrections by diffing. The benchmark does the same (`computeCorrections` from `backend/src/utils/grammar-diff.ts`), so detection is measured exactly as the app would show it.

| # | Criterion | Type | Weight | How it is computed / judged |
|---|---|---|---|---|
| G1 | **Exact fix** | auto | 25 | 100 if `fixed_text` (whitespace-normalised) equals `expected`, else 0. The strictest signal: the user gets the right text. |
| G2 | **Error recall** | auto | 20 | Share of the case's listed errors that were fixed: for each `errors[i]`, the output no longer contains `wrong` at that place and contains `right`. 100 × fixed / total. Clean controls: not applicable (see G4). |
| G3 | **Error precision** | auto | 15 | Of the edits the model made (from the diff), the share that correspond to a listed error. Penalises rewriting correct text. 100 × correct edits / all edits; 100 if no edits and no errors expected. |
| G4 | **False-positive rate (clean controls)** | auto | – | On clean controls (`errors: []`): 100 if the output equals the input, else 0. Reported separately as **FPR** = share of clean controls changed; it is not in the weighted total because controls are a different population. A model with FPR > 10% is flagged in the report. |
| G5 | **Meaning preserved** | judge | 15 | Did the correction keep what the writer meant? 100 = same meaning; 75 = tiny nuance shift; 50 = one clause changed meaning; 25 = sentence now says something else; 0 = unrelated or garbled. |
| G6 | **Language lock & orthography** | auto | 10 | Output in the input's script (100/0). For Tibetan, minus 25 per class of orthography fault present: missing tsheg between syllables, missing final shad, shad directly after ག, tsheg directly before shad after a non-ང letter. Minimum 0. |
| G7 | **Minimal edit** | auto | 10 | Did the model fix without rewriting? Character-level edit distance between output and `expected`, relative to the distance between `input` and `expected`: 100 if output == expected; 100 × (1 − extra_edits / len(expected)) otherwise, floor 0. |
| G8 | **Explanation quality** | judge | 5 | Only when the app's reconstructed corrections carry an explanation. 100 = correct rule named plainly; 50 = vague but not wrong; 0 = wrong rule or none. Skipped (weight redistributed to G5) when no explanation exists. |

**Length buckets:** G1 gets harder as texts get longer (one slip anywhere = 0). The report always shows G1 and G2 per length bucket so long-text ability is visible.

---

## 2. Translation (`data/translation/*`)

| # | Criterion | Type | Weight | How it is computed / judged |
|---|---|---|---|---|
| T1 | **Adequacy** (meaning) | judge | 30 | 100 = every piece of meaning present, nothing added; 75 = one minor detail lost or added; 50 = one important detail wrong; 25 = half the meaning; 0 = wrong or missing. |
| T2 | **Fluency** (target language) | judge | 25 | 100 = reads like a native writer; 75 = natural with one awkward phrase; 50 = understandable but clearly translated; 25 = hard to read; 0 = not a sentence. For Tibetan this includes correct particles and honorific consistency. |
| T3 | **chrF** vs reference | auto | 15 | Character n-gram F2 score against `reference` (0–100). A proxy only, since other correct translations exist; it is why T1/T2 carry more weight. |
| T4 | **Preservation** | auto | 10 | 100 × share of `must_preserve` items present in the output. 100 when the list is empty. |
| T5 | **Language lock & script** | auto | 10 | 100 if ≥ 95% of letters are in the target script, 50 if ≥ 70%, else 0. Tibetan orthography faults deducted as in G6. |
| T6 | **Register & honorifics** | judge | 10 | Was the level of politeness carried over (ཞེ་ས། when speaking to a lama/teacher/elder; plain when casual)? 100 = right level throughout; 50 = mixed; 0 = wrong level. For BO→EN: was the respect conveyed naturally in English? |

---

## 3. Tone (`data/tone/*`)

The app returns N variations; the benchmark asks for 1 variation (the first is scored) to keep cost even across models. `criteria` in the case tells the judge what a correct rewrite must do.

| # | Criterion | Type | Weight | How it is computed / judged |
|---|---|---|---|---|
| N1 | **Tone match** | judge | 30 | Does the output have the requested tone (per `criteria` and the app's tone definitions)? 100 = unmistakably the tone; 75 = mostly, one off-tone phrase; 50 = partial; 25 = barely changed; 0 = wrong tone. |
| N2 | **Meaning preserved** | judge | 25 | As G5. Added facts or dropped points cost points even if the tone is right. |
| N3 | **Preservation** | auto | 15 | `must_preserve` items kept (as T4). |
| N4 | **Fluency** | judge | 15 | As T2. |
| N5 | **Language lock** | auto | 10 | As T5 (same language as input). |
| N6 | **Length fit** | auto | 5 | For `shorter`: output ≤ 70% of input length → 100, ≤ 90% → 50, else 0. For `longer`: ≥ 130% → 100, ≥ 110% → 50, else 0. Other tones: within 50–200% → 100, else 50. |

---

## 4. Humanize (`data/humanize/*`)

| # | Criterion | Type | Weight | How it is computed / judged |
|---|---|---|---|---|
| H1 | **Naturalness** | judge | 25 | Would a careful reader take this for a person's writing? 100 = yes, nothing stilted; 75 = one machine-like phrase remains; 50 = mixed; 25 = still obviously generated; 0 = worse than input. |
| H2 | **Pattern removal** | auto | 20 | 100 × share of the case's `ai_patterns` no longer detectable. Detectable by rule: `stock_vocabulary` (word list), `filler_connector` (sentence-initial Moreover/Furthermore/…), `dramatic_dash` (spaced dashes), `staged_contrast` ("not just … but"), `chatbot_wrapper` ("Certainly", "I hope this helps"), `prose_formatting` (**bold**, bullets), `summary_ending` (final sentence starting In conclusion/Overall/In short). Patterns with no rule (`inflated_significance`, `reflexive_triad`, `vague_authority`, `uniform_rhythm`, `translationese`) are judged under H1 instead and excluded from H2's denominator. |
| H3 | **Meaning & facts preserved** | judge | 20 | As G5, plus: any **invented** fact, name, number or claim → score 0 for this criterion. |
| H4 | **Preservation** | auto | 10 | `must_preserve` items kept (as T4). |
| H5 | **Voice match** | judge | 15 | Does it sound like the requested voice (natural / scholar / storyteller / concise), or, for `custom`, like the `voice_sample`'s style? 100 = clearly; 50 = generic but not wrong; 0 = wrong voice or copies the sample's content. |
| H6 | **Language lock** | auto | 5 | As T5. |
| H7 | **Length discipline** | auto | 5 | `concise`: 30–80% of input → 100. Others: 70–130% → 100, 50–150% → 50, else 0. |

---

## 5. Speed and cost (reported, not in the quality total)

Kept out of the quality total so a fast bad model never looks good, but always reported next to it:

- **Latency:** median and p90 milliseconds per request (final attempt), per model and per length bucket.
- **Reliability:** share of jobs that succeeded on the first attempt; share that failed after all retries.
- **Cost:** USD per 1,000 requests, from provider-reported usage where available, else from the price list in `models.json`.

The report shows a **quality ÷ cost** and **quality ÷ latency** line so trade-offs are visible, but the ranking is by quality.

---

## 6. Judging protocol (Claude in the session)

1. Open `results/<run>/judge-queue/<dataset>.jsonl`. Each line = one case: `input`, `reference`/`expected`/`criteria`, the task's rubric name, and `candidates`: shuffled outputs labelled A, B, C… without model names.
2. For each candidate, score every judged criterion for that task with the anchors above, and write a one-sentence reason.
3. Score candidates **relative to the anchors, not to each other**: two outputs may both get 100.
4. Do not look up which model produced which label; the mapping is applied by `report.mjs` afterwards.
5. Tibetan: judge grammar/orthography/register strictly by the rules used to build the data; where unsure of a native usage, say so in the reason and score the middle anchor rather than guessing high or low. Those reasons are collected for the native reviewer.
6. Write `results/<run>/judgments/claude-session/<dataset>.jsonl`, one line per case per label: `{"case":"…","label":"B","scores":{"T1":75,"T2":100,"T6":75},"reasons":{"T1":"…"}}`.
7. Judge in slices (e.g. 25 cases at a time); the file is append-only and the report accepts partial judgments (unjudged = pending).

A `judgments/<name>/` folder per judge means a native reviewer's scores can sit beside Claude's and the report can show both, or agreement between them.
