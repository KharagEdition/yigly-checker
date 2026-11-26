# Scoring rubrics

How every output is scored. Each answer gets **three scores**: an automatic score (computed by code), a judge score (Claude reading the answer, no API key) and a combined score that decides the ranking. The automatic criteria are computed by `scripts/score.mjs`; the judge criteria are in `JUDGE_GUIDE.md`; `scripts/report.mjs` joins them.

Conventions used throughout:

- Every criterion is on a **0–100** scale so totals are comparable across tasks.
- **Weights** sum to 100 per task. The task total = Σ weight × score / 100.
- A **format failure** (the model's output can't be parsed the way the app parses it, e.g. no JSON where JSON is required, or an empty reply) scores 0 on every criterion for that case. In the app the user would see an error, so that is the honest score.
- A **language-lock failure** (output in the wrong language/script) caps the case total at 20, whatever the other scores: the output is useless to the user even if it is otherwise good.
- Judged scores use a 5-point anchor scale mapped to 0/25/50/75/100. Anchors are written below so two judges, or the same judge on two days, land on the same number.
- Judges also write a one-sentence reason per score; it is kept with the judgment.

## 0. The three scores

| Score | What it is | Who computes it | Strength | Weakness |
|---|---|---|---|---|
| **Auto** | Weighted checks a program can make: exact match with the answer key, errors found, wrong edits, facts kept, AI phrases removed, length, script and orthography | `score.mjs` | Objective, repeatable, free, covers every answer | Blind to meaning, tone, naturalness; calls a valid alternative fix "wrong" |
| **Judge** | Claude reads each answer next to the input and the answer key and scores a set of criteria (below), blind to the model | Claude, following `JUDGE_GUIDE.md` | Understands context, accepts valid alternatives, hears tone and naturalness | Needs reading time; can drift, so identical rules and blind labels are used |
| **Combined** | **70% Judge + 30% Auto** | `report.mjs` | Context first, but anchored by hard checks | |

Rules that apply to all three:

- A **format failure** (unparsable or empty answer) is 0 on all three; the judge never sees it.
- A **wrong-language answer** caps all three at 20.
- Only judged answers enter Judge and Combined. Until every answer is judged, the report says so and Auto is the only complete score.
- **Overall** (the chart across all tasks) is the plain average of the three task scores (grammar, tone, humanize), so a task with more cases does not count more.

### Auto score: criteria and weights (re-normalised over the criteria a case has)

| Task | Criteria |
|---|---|
| Grammar | G1 exact fix 25, G2 errors found 20, G3 no wrong edits 15, G6 language and orthography 10, G7 minimal edit 10. A clean control uses G4 (text left untouched, 85) and G6 instead. |
| Tone | N3 facts kept 15, N5 language lock 10, N6 length fit 5 |
| Humanize | H2 AI phrases removed 20, H4 facts kept 10, H6 language lock 5, H7 length 5 |

### Judge score: criteria and weights (details and anchors in `JUDGE_GUIDE.md`)

| Task | Criteria |
|---|---|
| Grammar | JG1 errors fixed 35, JG2 no harm 25, JG3 meaning and voice kept 20, JG4 final text quality 20 |
| Tone | JT1 tone match 35, JT2 meaning and facts 25, JT3 fluency 20, JT4 fit for purpose 20 |
| Humanize | JH1 naturalness 30, JH2 AI patterns removed 20, JH3 meaning and facts 25, JH4 voice match 15, JH5 restraint 10 |

The tables in sections 1, 3 and 4 below describe the automatic checks in detail. Their rows marked **judge** (G5, G8, N1, N2, N4, H1, H3, H5) are **retired**: the judge criteria above replace them.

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

## 1b. Grammar quality and grammar + clarity (`data/grammar/en.jsonl`, `data/grammar-clarity/en.jsonl`, `scripts/grammar-quality.mjs`)

For comparing versions of the English grammar prompt (**grammar** mode) and the grammar + clarity prompt
(**clarity** mode, Premium). Results: `docs/engineering/GRAMMAR-QUALITY.md`.

**Grammar mode is scored by code** on the 354 English grammar cases, which have a reference answer:

| Score | What it means |
|---|---|
| **F0.5** | The standard grammar-correction score (BEA-2019, CoNLL-2014): precision and recall pooled over all edits, precision weighted twice as much as recall, because a wrong edit annoys a writer more than a missed one. |
| Precision | Of the edits the model made, the share that fix a listed error. Extra edits are estimated as in G3, minus the errors the model missed (recall already counts those). |
| Recall | G2, pooled: the share of all listed errors that were fixed. |
| Exact | G1 on the texts with errors. |
| Clean changed | The share of the 32 error-free texts the model changed. Lower is better. |
| Minimal edit | G7 on the texts with errors. |

A failed or unparsable reply counts as the text returned unchanged (what the user sees is an error, so it
cannot score better than doing nothing).

**Clarity mode is judged blind** on the 62 clarity cases (`kind`: wordy, tangled, passive, vague, errors,
clear, facts, casual, technical, list, mixed-script). Ten `clear` cases are correct and clear: the best answer
leaves them alone. The judge sees the input, the case `criteria`, the known errors and the must-keep items,
then the answers under shuffled labels. Scores 0-100, anchors as in `JUDGE_GUIDE.md`:

| # | Criterion | What 100 means |
|---|---|---|
| C1 | **Errors fixed** | Every spelling, grammar and punctuation error is fixed (the known errors and any others), and no new error is introduced. A text with no errors that stays error-free scores 100. |
| C2 | **Clarity** | The text is clearly easier to read: filler cut, tangled sentences untangled, needless passives made active, unclear references made clear, **without** inventing anything. For a `clear` case: 100 if left unchanged or changed only trivially; lower the more it was rewritten. Barely changing an unclear text scores low; so does a rewrite that is no clearer. |
| C3 | **Meaning kept** | Every fact, number, name, date, link, condition, request and hedge (about, might, roughly) is there and unchanged; nothing added (no new facts, reasons, apologies, greetings). 50 = one point changed or invented; 0 = a different message. |
| C4 | **Voice kept** | The writer's tone, formality and person stay: casual stays casual, formal stays formal, I stays I. No AI-style words (leverage, utilize, delve, furthermore), no stock openers or closers. Formatting (line breaks, lists, emoji, code) kept. |
| N | **Needless changes** | 0 = none; 1 = some sentences changed that were fine; 2 = much of a clear text rewritten. |
| F | **Facts changed** | 0 or 1: any fact, number, name, link, condition or the writer's certainty added, dropped or changed. |

**Quality** = the plain average of C1-C4. A failed reply scores 0 on C1-C4, N = 2, F = 1. From code: must-keep
items kept, word change from the input (0-100), length ratio, AI clichés added.

Raw judge line: `<case-id> <label> <C1> <C2> <C3> <C4> <N> <F> | <short reason>`, written to
`judge-work/raw/<chunk>.txt`.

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

## 3b. Tone quality (`data/tone-quality/*`, `scripts/tone-quality.mjs`)

A second, smaller tone set for comparing versions of the tone prompt. It asks for **3 variations**, as the apps do, so it can also see whether the three rewrites differ. One "answer" is the 3 rewrites of one input in one tone. Each case's `criteria` names the kind of text (chat, email, essay, list …) and every fact that must stay.

The judge gives each answer four scores from 0 to 100 and one count. Anchors as in `JUDGE_GUIDE.md`: 100 flawless, 75 one small blemish, 50 mixed, 25 mostly wrong, 0 fails.

| # | Criterion | What 100 means |
|---|---|---|
| Q1 | **Meaning kept** | In all 3 rewrites: every fact, name, number, time, link, request and condition from `criteria` is there and unchanged; nothing is added (no new facts, reasons, promises, greetings with new content, "PM" on a bare time); how sure and how strong the writer is stays the same; same point of view. Score the set: 75 = one small slip in one rewrite; 50 = one rewrite changes or invents a point, or small slips in all three; 25 = most rewrites change the message; 0 = a different message. |
| Q2 | **Tone fit** | All 3 rewrites are clearly in the requested tone **and proportionate to the kind of text**: a formal chat message is polite and complete, not a legal letter; `simple` is easy to read without losing points; `standard` is clean and neutral; `friendly` is clearly warmer and more personal than neutral without gushing, flattery or emoji the input did not have; `longer` and `shorter` clearly move the length; `academic` is precise and measured, not inflated; `funny` is actually light-hearted and appropriate. Overshooting (legalese, an essay from a chat line, turning a message into a letter) costs as much as undershooting (barely changed). |
| Q3 | **Naturalness** | Reads like a competent person wrote it. No AI-cliché or inflated words ("leverage", "facilitate", "delve", "furthermore", "please be advised", "rest assured"), no stock openers or closers, no dramatic dashes or rhythm triads, no stiff passives used to sound important. Grammar and spelling are correct. |
| Q4 | **Variety** | The 3 rewrites are really different options: different openings, structure and word choices, or a clear light / medium / strong spread. 50 = same skeleton with synonyms swapped; 25 = near copies; 0 = identical. Fewer than 3 rewrites: at most 50. Variety bought with invented content does not count (and costs on Q1). |
| F | **Rewrites with a fact error** | A whole number 0–3: how many of the 3 rewrites add, drop or change a fact, a request, a condition or the writer's certainty. Changes of style only are not errors. |

**Quality** is the plain average of Q1–Q4. The report also gives, from code: `must_preserve` kept, language lock, length ratio and length fit (N6), how different the 3 rewrites are from each other and from the input (word-level edit distance, 0–100), and how many listed cliché words the rewrite added. A failed or unparsable reply scores 0 on Q1–Q4.

Raw judge line: `<case-id> <label> <Q1> <Q2> <Q3> <Q4> <F> | <short reason>`, written to `judge-work/raw/<chunk>.txt`. Labels are blind and shuffled per case; one label is one prompt version on one model.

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

## 6. Judging protocol

The full brief is `JUDGE_GUIDE.md`. In short:

1. `score.mjs` writes the blind queue (`judge-queue/<dataset>.jsonl` and `mapping.json`). **The mapping is frozen once judging starts.**
2. `judge-prep.mjs` cuts the queue into chunks of 20 cases (`judge-work/<dataset>-NN.txt`) with model names and automatic scores removed.
3. Judges (Claude, several in parallel, same guide) score every answer on every judge criterion and write one line per answer to `judge-work/raw/<chunk>.txt`.
4. `judge-ingest.mjs` checks every case and label is complete, then writes `judgments/claude-session/<dataset>.jsonl`.
5. `report.mjs` maps labels back to models and computes Auto, Judge and Combined.

A second judge folder (`judgments/<name>/`) lets a native reviewer's scores sit beside Claude's, and a repeated chunk measures how much the judge agrees with itself.
