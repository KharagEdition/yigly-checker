# Tibetan rule layer: how much it covers, and where it fails (2026-11-09)

The rule layer (`backend/src/utils/tibetan/rule-fixes.ts`) runs on every Tibetan grammar answer, after the
model. Today it does two things: particle agreement (genitive, ergative, la-don, concessive, connective,
sentence-final) and the shad / tsheg rule. Everything else is left to the model.

This page measures it on two sets of cases, with the app's own code and no model:

| Set | Cases | Gold errors | Status |
|---|---|---|---|
| `benchmark/data/grammar/bo.jsonl` | 734 (67 already correct) | 2,005 | reviewed by a native speaker |
| `cases/grammar-bo-draft-2026-11-09.jsonl` | 571 (107 already correct) | 476 | **draft, not reviewed yet** |

The draft set was written to cover what the first set does not: the error types from the reviewer's
"Yigly Errors" test (verb tense, verb + connective, case with the verb, word order), honorifics used for
oneself, spelling, punctuation, and 107 correct sentences that contain words that look like particles
(traps). Every draft case is marked `review_status: "draft"` and must be checked by the Tibetan reviewer
before it counts as ground truth. Writers' own doubts are listed in the PR.

Re-run: `node benchmark/scripts/tibetan-rules-coverage.mjs --out results/rules-coverage-2026-11-09.md <files>`.
Full lists (every miss, every false alarm): `results/rules-coverage-2026-11-09.md`.

## 1. Rules alone (the model missed everything)

| | Reviewed 734 | Draft 571 | Both |
|---|---|---|---|
| Gold errors fixed by the rules alone | 1,105 / 2,005 (55.1%) | 196 / 476 (41.2%) | 1,301 / 2,481 (52.4%) |
| Of those, in the kinds the rules handle (particles, shad) | 1,105 / 1,264 (87.4%) | 196 / 215 (91.2%) | 1,301 / 1,479 (88.0%) |
| Kinds the rules do not handle yet | 0 / 741 | 0 / 261 | 0 / 1,002 |
| Correct texts the rules changed (false alarms) | 0 / 734 | 5 / 571 | 5 / 1,305 |

### By kind of mistake (both sets)

| Kind | Errors | Fixed by rules alone | Rule today |
|---|---|---|---|
| genitive (གི ཀྱི གྱི འི ཡི) | 382 | 380 (99.5%) | yes |
| ergative (གིས ཀྱིས གྱིས ས) | 347 | 347 (100%) | yes |
| la-don (ཏུ དུ སུ ར རུ) | 284 | 237 (83.5%) | yes, except a wrong སུ (could be "who") |
| concessive (ཀྱང ཡང འང) | 118 | 118 (100%) | yes |
| connective (ཅིང ཞིང ཤིང, ཏེ སྟེ དེ) | 118 | 57 (48.3%) | ཅིང only; a wrong ཞིང / ཤིང (could be "field" / "wood") and ཏེ / སྟེ / དེ are not checked |
| sentence-final (གོ ངོ ... འོ, གམ ངམ ... འམ) | 90 | 86 (95.6%) | yes |
| shad / tsheg at the end | 140 | 76 (54.3%) | yes, but a missing final shad is not added |
| missing tsheg (merged syllables) | 252 | 0 | no |
| honorifics (plain word for a respected person, honorific for oneself, mixed) | 274 | 0 | no |
| missing ergative / ergative with an intransitive verb | 215 | 0 | no |
| verbs (tense, stem before ནས, negation, auxiliary, imperative) | 99 | 0 | no |
| spelling inside a syllable | 104 | 0 | no |
| word order | 17 | 0 | no |
| missing la-don / wrong case (ལ ལས ནས) | 19 | 0 | no |
| ཅིག / ཞིག / ཤིག, extra shad, extra tsheg | 22 | 0 | no |

## 2. With a real model (reviewed 734, real answers saved from the 2026-10-27 run)

From `results/tib-2026-10-27/tibetan-rules-view.md`, re-run today with the current rules (no change):

| Model (production chain) | Exact alone | Exact + rules | Errors found alone | Found + rules |
|---|---|---|---|---|
| deepseek-v4.1-flash-1017 (1st) | 45.0% | 61.7% | 71.9% | 86.4% |
| deepseek-v4.1-flash (2nd) | 39.6% | 58.0% | 65.7% | 82.9% |
| tencent/hy3 (3rd) | 31.3% | 44.6% | 65.4% | 80.5% |
| gemini-2.5-flash-lite (4th) | 29.3% | 39.5% | 58.5% | 72.1% |

Over all 41 models the rules add 1 to 54 points of errors found and 1 to 23 points of exactly-right
answers, and raise precision for every model. Cheap models gain the most (gpt-4o-mini: 4% → 58% found).
The draft set has no model answers yet.

## 3. Where the rules fail

1. **Whole kinds are not built yet** (0%): verbs, honorifics, the ergative with the verb, missing la-don,
   word order, merged syllables, spelling. These are 37% of the reviewed errors and 55% of the draft errors.
   `docs/ai-models/TIBETAN-GRAMMAR-RULES.md` (PR #174) has the rules and build order for them.
2. **Particles the rules skip on purpose**, because the wrong form is also a common word:
   - a wrong la-don སུ (ཁྱིམ་སུ → ཁྱིམ་དུ): སུ is also "who"; most of the 47 la-don misses
   - a wrong connective ཞིང / ཤིང (ཡག་ཞིང → ཡག་ཅིང): ཞིང "field", ཤིང "wood"; 61 misses together with ཏེ / སྟེ / དེ, which are not checked at all
   These need context (what follows) before they can be fixed, or a "possible issue" (FLAG) instead of a fix.
3. **A missing shad at the end of a text is not added** (བཟོས་པ་རེད → རེད།): 63 misses.
4. **False alarms on correct text** (draft set, 5):
   - ཡི་རང ("rejoice") and ཡི་མུག ("sad"): ཡི read as a genitive → ཁོང་གི་མུག
   - ལོ "year" and the hearsay ལོ at a sentence end: read as a sentence-final particle → རྟ་འོ, ཡིན་ནོ
   - the name ཡང་ཆེན: ཡང read as "also" → ཀྱང་ཆེན
5. **Wrong fixes when another error sits next to the particle** (13):
   - misspelled ཡི་གི ("letter") → ཡིའི, instead of ཡི་གེ
   - misspelled auxiliary ཡིནས after གི → the imperfective གི becomes a genitive འགྲོའི
   - སློབ་གྲ་ཏུ (missing wa-zur) → སློབ་གྲར; the particle is right but the word stays wrong
   - ཚོ་ཀྱང where the gold wants ཚོས་ཀྱང (missing ergative): the rules write ཚོ་ཡང

## 4. What to do next (in order)

1. Guards for the five false alarms and the ཡི་གི / ཡིནས cases above (small fix, with regression tests).
2. Add the missing final shad (AUTO) and the ཏེ / སྟེ / དེ connective (AUTO after a verb).
3. Build steps 2–4 of `TIBETAN-GRAMMAR-RULES.md`: letters-only AUTO rules, word-list rules, then the
   "possible issue" (FLAG) channel for verbs, case with the verb and word order.
4. After the reviewer checks the draft set, run the production model on it to measure model + rules on the
   new error kinds.
