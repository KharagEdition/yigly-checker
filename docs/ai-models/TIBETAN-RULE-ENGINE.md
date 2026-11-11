# Tibetan rule engine (2026-11-11)

The rule engine checks Tibetan by rule, with no model call. It runs on every Tibetan grammar check, after the AI.
On the 734 reviewed cases it fixes 80% of the errors on its own (was 55%), and 91% are fixed or shown as a
"possible issue". It has changed no correct text in either test set. With the AI first and the rules after
(what the app does), 86% of the reviewed errors are fixed.

Not yet checked by a native Tibetan speaker: the new word lists, the draft test cases, and the rules marked
"needs review" in the code.

## 1. How it works

```
user text ─► AI (DeepSeek chain) ─► corrected text ─► rule engine ─► safe fixes applied ─► corrections (as before)
                                                            └────────► possible issues ─► blue cards with options
```

- Code: `backend/src/utils/tibetan/engine.ts` and `rules/` (one file per area). Kill switch: `TIBETAN_RULES_ENABLED`.
- Every rule returns findings with an ID, a span, a reason in English and an action:
  - **auto**: safe; written into the text and shown as a normal correction (the user still clicks Accept);
  - **flag**: correct Tibetan can look the same, so the text is NOT changed; the user sees a "possible issue"
    with one button per option and "Keep as is". Flags are never part of "Accept all".
- Rules run in priority order (spelling, punctuation, particles, numbers, case, verbs, honorifics, order,
  sentence); when two findings overlap the earlier rule wins. Up to 4 passes, because one fix can make another
  rule apply (a tsheg added, then the particle agrees).
- Text inside quotation marks and Sanskrit / mantra syllables is never touched.
- The API returns `possibleIssues` next to `corrections` (offsets into the original text). The web editor
  shows them; Android, iOS and the desktop app do not yet.

The design follows the Sanskrit / Hindi research (`tibetan-rules/research/06-hindi-sanskrit-design.md`): a
general rule first, its exceptions as data next to it ("specific beats general"), and clause-level checks
built on a verb table (which verbs are transitive, which stems are past).

## 2. Rules by area

| Area (file) | Main rules | Action |
|---|---|---|
| Spelling (`orthography.ts`) | normalise characters, doubled vowel / tsheg, merged syllables (ཕྱིརྒྱལ → ཕྱི་རྒྱལ), impossible syllables with ranked options, common misspellings (སློབ་གྲ → སློབ་གྲྭ), Latin / mixed digits | auto when one answer; else flag |
| Punctuation (`punctuation.ts`, `legacy.ts`) | tsheg before shad, ང་།, missing final shad, space before shad, stray shad / tsheg, Western ? ! . in Tibetan, shad after ག (flag, style) | auto / flag |
| Particles (`legacy.ts`, `particles.ts`) | genitive, ergative, la-don, concessive, connective, sentence-final by final letter; suffix འ; lost ས (རྣམ་ཀྱི → རྣམས་ཀྱི); 450 checked look-alike words (ཀྲུང་གོ, ཡ་གི, ཡང་སྲིད, ཡི་རང …) | auto |
| Case (`case.ts`) | la-don སུ and connective ཞིང / ཤིང by context, ཏེ / སྟེ, ཅེས / ཞེས, ཅིག / ཞིག / ཤིག, པ / བ after a verb, missing ergative, ergative with an intransitive verb or copula, missing la-don on a destination, ལས "than" / ནས "from", owner with ལ | auto for the forms; flag for the clause-level checks |
| Verbs (`verbs.ts`) | verb + གི་ཡོད + ནས → past + ནས, present + ནས, negation (མི་ཡོད → མེད, ཡོད་མི་རེད → ཡོད་མ་རེད, མ + imperative), stems with སོང / བྱུང, time word vs tense, person / evidential, imperatives | auto where the verb table is certain; else flag |
| Honorifics (`honorifics.ts`) | respected doer + plain verb, respected owner's body / things, own body in honorific, own action in honorific, humble giving (ཕུལ), mixed register; guards for quotes, requests, courtesy formulas | auto only for verified pairs in strict patterns; else flag |
| Order (`order.ts`) | phrase after the final verb, negation placement | flag (auto for listed compounds) |
| Numbers (`numbers.ts`) | ཅུ / བཅུ / ཤུ, decade connectors, བཅོ་ལྔ, བརྒྱ / བརྒྱད, ordinals, plural markers, dates and weekdays, pronoun spellings | auto when the form is certain |
| Sentence (`sentence.ts`) | doubled particles (ངའི་གི), ག་རེ་རེད, པས / བས after ཡིན, question word + yes/no ending, text ending in a genitive | auto / flag |

Data: `data/verbs.ts` (201 verbs, stems from the CC0 Tibetan Verbs Database), `data/honorific-table.ts`
(273 pairs, VERIFIED / LIKELY / UNVERIFIED; only VERIFIED pairs drive auto fixes), `data/syllable-data.ts`
(from the CC0 eroux spell-checker lists the keyboards use), `data/common-words.ts` (about 450 everyday words,
hand-written), `data/number-words.ts`.

The AI prompt's honorific list was fixed (HON-15): removed ན→སྐུ་བསྙུང, ལྟད→གཟིགས, ལྟ→མཇལ, སྦྱོང→གནང; humble
words (ཕུལ, འབུལ, ཞུས) in their own list; "Casual: ཁྱེད" corrected (ཁྱོད is plain, ཁྱེད་རང polite).

## 3. Rules alone: before and after

Measured with `backend/tests/eval/tibetan-rules-safety.test.ts` (no model; as if the AI missed everything).

| | Reviewed 734 before | Reviewed 734 now | Draft 571 before | Draft 571 now |
|---|---|---|---|---|
| Errors fixed | 1,105 / 2,005 (55%) | 1,601 (80%) | 196 / 476 (41%) | 313 (66%) |
| Fixed or flagged | 55% | 1,826 (91%) | 41% | 452 (95%) |
| Cases fully fixed | 24% | 57% | 41% | 66% |
| Correct texts changed | 0 | 0 | 5 | 0 |
| Flags on correct texts | — | 14 | — | 5 |

## 4. Four ways, with a real model (1,305 cases)

Model: `deepseek/deepseek-v4.1-flash-1017` (first in the app's Tibetan chain), the app's own prompt.
Script: `benchmark/scripts/tibetan-four-way.mjs`; full tables with every kind in
`benchmark/results/tib-4way-2026-11-11/four-way.md`. Cost $0.25 for both model runs.

| Setup | Errors fixed | Fixed or flagged | Fully correct | Precision | Correct texts changed (of 174) |
|---|---|---|---|---|---|
| Rules only | 77.1% | 91.8% | 65.6% | 93.2% | 0 |
| AI only | 62.0% | 62.0% | 46.1% | 86.3% | 24 |
| AI, then rules (the app today) | 83.0% | 90.9% | 67.4% | 92.5% | 24 |
| Rules, then AI | 84.0% | 84.0% | 68.4% | 93.4% | 23 |
| **Rules, then AI, then rules** | **84.0%** | **92.2%** | **68.4%** | **93.4%** | 23 |

Reviewed set only: AI only 65.0% → AI then rules 86.0% → rules, AI, rules 86.8%.

What it shows:
- The rules beat the AI alone; together they are best. They catch different things: the rules are near-perfect
  on particle forms (genitive 99.5%, connective 99%, sentence-final 98% vs the AI's 87%, 24%, 10%); the AI is
  better at the missing ergative (64% vs 4.5% auto, 44% flagged) and at meaning (tense, word choice).
- All harm (correct texts changed) comes from the AI, never from the rules.
- Running the rules before the AI as well adds about 1 point and avoids one harmful AI change; it means sending
  the rule-fixed text to the AI. Not switched on in this PR (it changes what the cache keys on); a one-line
  change in `grammar.service.ts` when we decide.

## 5. Limits

- **In-sample tuning.** Several rules (honorifics especially) were tuned on the 734 reviewed cases, so the
  reviewed numbers are optimistic; the draft set is the fairer test, and it is not reviewed yet.
- Still weak: honorifics that depend on who is respected (45% fixed), tense (15% fixed, 52% flagged), word
  order, imperatives, extra shad.
- Reviewer decisions needed: shad after a final ག (now a flag), ཡི་གི as an error, past-looking stems before
  གི་ཡོད (གསུངས་ཀྱི་འདུག appears 18 times in reviewed correct text, so that rule only flags), the "needs review"
  word lists, and the 118 new rules in `tibetan-rules/research/05-new-rules.md` (most are built; see each
  rule's comment).
- Possible issues are shown only on the web for now.
