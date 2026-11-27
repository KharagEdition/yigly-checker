# Fresh English grammar cases — DRAFT, NOT REVIEWED BY A HUMAN

> **Status: draft.** Every case in `en.jsonl` was written by an AI (Claude Opus 5.5, 2026-11-25) and
> has `"review_status": "unreviewed"`. No person has checked them yet. Until a human reviewer (ideally a
> South-Asian or Tibetan English teacher) has gone through them, numbers measured on this file are
> **indicative only** and must not be quoted as the result of a benchmark.

## What it is

394 new English cases for measuring English checkers, Harper's spelling rules first
(`docs/ai-models/HARPER-SPELLING-FRESH-CASES.md`). None of the sentences come from the older set
`benchmark/data/grammar/en.jsonl`: every input was compared with all 354 old inputs and none is closer than
a 0.7 character-similarity ratio (Python `difflib`, lower-cased; most are far below). A few share a
common error pattern with an old case ("more older", "married with") but not the sentence.

The file is kept out of `benchmark/manifest.json` on purpose, so no benchmark run picks it up before it
is reviewed. When it is reviewed, it can be added to the manifest (the ids would then need the
`grammar-en-NNN` form the validator expects, or a manifest entry of its own).

| | Count |
|---|---|
| Cases | 394 |
| Clean texts (no error, `errors: []`) | 125 (32%) |
| Errors | 303: 155 grammar, 74 spelling (49 misspelt words, 25 homophones), 71 punctuation, 3 word choice |
| Cases with protected words (`must_preserve`) | 222 |

Writers and topics: school work, work email, chat messages, family, food, travel, culture and community
notices, health, reviews, job letters and short essays, written the way South-Asian, Tibetan and Nepali
English writers often write (British spelling: colour, organise, travelled; Indian-English phrases such
as "do the needful" are left as correct). Cases that use British spelling are tagged `british_spelling`.

## Fields

The same shape as `benchmark/data/grammar/en.jsonl` (see `benchmark/SCHEMA.md`):

- `input`, `expected` (fully corrected text), `errors[]` with `type`, `subtype`, `wrong`, `right`,
  `explanation`. Applying each `wrong → right` to the first occurrence, in order, turns `input` into
  `expected` (checked when the file was written).
- `must_preserve`: names, places, foods and terms in the text that are **correct and must not be
  changed** (Tenzin, Bylakuppe, thukpa, puja, Siliguri…). Some of them are in Harper's names list
  (`shared/basic-check/himalayan-words*.json`) and some deliberately are not.
- `difficulty` (rough: by length and number of errors), `tags`, `review_status`.
- Ids are `grammar-en-fresh-NNN`.

## What a reviewer should check

1. Is the `expected` text what a careful teacher would write? Mark cases where another correction is
   equally good (the measurement counts only fixes that move the text toward `expected`, so a valid
   alternative is scored as wrong; for example "I have went" → "I have gone" instead of "I went").
2. Are the clean texts really free of errors? Indian-English usage ("do the needful", "the staff are",
   "two minutes' walk") is meant to be accepted; say so if you disagree.
3. Are the names, places and foods in `must_preserve` spelt the way people actually write them?
4. Set `review_status` to `reviewed` or `rejected` per case, and fix or drop wrong cases.
