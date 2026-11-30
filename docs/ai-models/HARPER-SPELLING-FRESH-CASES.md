# Harper's spelling rules on fresh English cases (step 11)

Measured 2026-11-25 on branch `feat/english-fresh-cases` (on top of `feat/himalayan-words`, PR #266); re-measured
2026-11-26 after #266 dropped 35 list entries that were one edit from a common English word.
Harper is `harper.js` 3.2.0 (Apache-2.0), the same version and set-up as the extension's instant check.

> **Read this first: the test cases are not reviewed.** All 394 cases in
> `benchmark/data/grammar-fresh/en.jsonl` were written by an AI and no human has checked them yet
> (`benchmark/data/grammar-fresh/README.md`). The numbers below are a first look, good enough to
> choose a direction, but not a benchmark result. Re-run after review before turning anything on.

## 1. Short answer

- **Keep Spelling off for now.** Even with the names list, British English, Harper's spelling fixes are
  right only **26%** of the time (45 of 171), and they underline something in **53 of 125** correct
  texts. Without the list it is **14%** and 94 of 125.
- **The list works for the words it has.** With the list loaded, no listed word was flagged (without
  it, 255 Spelling flags fell on protected names, places and foods; with it, 116, none of them listed). Every remaining false alarm on a name is a word **not in
  the list**: Indian and Nepali names and places (Ananya, Kavya, Siliguri, Lalitpur, Shimla), foods and
  festivals (biryani, chai, dosa, paneer, puja, Holi, Dashain, Tihar), and lowercase uses of Tibetan
  terms the list has only with a capital (gompa, khata, thangka, kora, delek).
- **Harper's suggestions for real typos are mostly good.** Leaving out flags on names, places and
  foods, British spelling fixes are right **79%** of the time, and **86%** for lowercase words only.
  So the gap is almost all names, not bad suggestions.
- **American English adds false alarms on British spelling** (colour, organised, travelled, maths,
  metres, instalment), which is how most of our users write. Stay with British, as the extension does.
- **BASIC_KINDS (what the extension shows today) hold up:** 87–91% right (these move by a point or two
  between runs, §3 note), no names flagged, and no
  correct text changed except one valid alternative fix (§4.3). The list makes no real difference to them.

**Recommendation:** turn Spelling on only when all of these hold, and re-measure first:

1. British dialect, names list loaded.
2. Lowercase words only (a capitalised word that Harper does not know is nearly always a name).
3. The list gains lowercase forms of the Tibetan terms (gompa, khata, thangka, kora, chupa, mani, cham)
   and a short list of common South-Asian everyday words (foods, festivals, religious places, big
   cities) — written by hand, like the hand-written list, not taken from a third-party list.
4. On a **second, held-out** set of fresh cases (so the new words are not fitted to these sentences),
   reviewed by a human, the lowercase-only fixes are at least ~85% right and flag at most ~5% of
   clean texts.

If (3) and (4) are not done, show nothing for Spelling. A middle way worth trying is to show unknown
lowercase words as a "possible issue" with no one-click fix, but even that would underline puja or
biryani today.

## 2. How it was measured

Script: `Extension/tests/unit/bg/harper-fresh-cases.test.ts` (skipped in the normal test run; about
10 s):

```
cd Extension
HARPER_MEASURE=1 HARPER_MEASURE_OUT=/tmp/harper-fresh.json npx vitest run tests/unit/bg/harper-fresh-cases.test.ts
```

Scoring helpers with their own unit test: `Extension/tests/unit/helpers/fix-score.ts`.

- **Set-ups.** Four linters: British or American, with or without `himalayanWords()` imported
  (`harper.importWords`). Text linted as `plaintext`, like the extension.
- **Groups.** `Spelling` = every lint of kind Spelling. `Spelling, lowercase words only` = only those
  whose flagged word starts with a lowercase letter (the rule tried in the first rough run).
  `BASIC_KINDS` = Grammar, Miscellaneous, Redundancy, Usage, BoundaryError (what the extension shows).
- **The fix of a lint** is its first suggestion applied on its own to the input, exactly as the
  extension would apply it (replace, remove, or insert after).
- **A fix is right** when it moves the text toward the expected text: the word-level edit distance
  (words and punctuation marks as tokens, whitespace ignored) between the fixed text and `expected` is
  **smaller** than between the input and `expected`. Equal or larger counts as wrong. So july → jury
  (expected July) is wrong, homeworks → homework's is wrong, and a change to a correct word is wrong.
- **Precision** = right fixes ÷ all fixes.
- **Wrong on an error** = a wrong fix that touches an error spot (the words that differ between an
  error's `wrong` and `right`, so in "Dawa win → Dawa won" the spot is "win", not the name).
  **False alarm** = a wrong fix anywhere else, on text that was already correct.
- **Errors fixed** = error spots that got at least one right fix (out of 303 errors).
- **Clean texts flagged** = clean cases (no error) with at least one lint of the group.
- **Names flagged** = lints that touch a word in the case's `must_preserve` list (names, places, foods
  and terms that are correct).
- **Precision without name flags** = right ÷ (fixes − wrong fixes on a protected word): what precision
  would be if the list knew every name in these cases. It is an upper bound, not a promise.

Limits of the method: one expected text per case, so a valid alternative correction counts as wrong;
the case set is written to stress names (222 of 394 cases have at least one), so name false alarms are
more frequent here than in an average text; and the cases are unreviewed.

## 3. Results

394 cases (125 clean, 13 of them with British spelling), 303 errors (49 misspelt words, 25 homophones).

| Set-up | Group | Fixes | Right | Precision | Wrong on an error | False alarm | Errors fixed | Clean texts flagged | Names flagged | Precision without name flags |
|---|---|---|---|---|---|---|---|---|---|---|
| British, no list | Spelling | 308 | 44 | 14% | 15 | 249 | 44 | 94 / 125 | 255 | 75% |
| British, no list | Spelling, lowercase only | 112 | 43 | 38% | 8 | 61 | 43 | 31 / 125 | 60 | 83% |
| British, no list | BASIC_KINDS | 46 | 42 | 91% | 3 | 1 | 42 | 0 / 125 | 0 | 91% |
| **British, list** | **Spelling** | 171 | 45 | **26%** | 8 | 118 | 45 | **53 / 125** | 116 | 79% |
| **British, list** | **Spelling, lowercase only** | 96 | 44 | **46%** | 6 | 46 | 44 | **23 / 125** | 45 | **86%** |
| British, list | BASIC_KINDS | 46 | 41 | 89% | 4 | 1 | 41 | 0 / 125 | 0 | 89% |
| American, no list | Spelling | 321 | 44 | 14% | 15 | 262 | 44 | 96 / 125 | 255 | 61% |
| American, no list | Spelling, lowercase only | 126 | 43 | 34% | 8 | 75 | 43 | 38 / 125 | 60 | 65% |
| American, no list | BASIC_KINDS | 46 | 40 | 87% | 5 | 1 | 40 | 0 / 125 | 0 | 87% |
| American, list | Spelling | 183 | 45 | 25% | 8 | 130 | 45 | 56 / 125 | 116 | 65% |
| American, list | Spelling, lowercase only | 109 | 44 | 40% | 6 | 59 | 44 | 29 / 125 | 45 | 69% |
| American, list | BASIC_KINDS | 46 | 40 | 87% | 5 | 1 | 40 | 0 / 125 | 0 | 87% |

**Note: the BASIC_KINDS rows are not exactly repeatable.** They can move by ±1 or more between runs
of the same set-up. For regularised verbs Harper offers several suggestions and the first one varies
from run to run (runned → ran or run, goed → went or gone, growed → grown or grew, drived → drove or
driven), and the measurement, like the extension, applies only the first. So a difference of one or two
between rows (for example with and without the list) is this noise, not an effect of the list. The
Spelling rows were stable in our runs. (Separate issue: the extension also shows only the first
suggestion, so users get the same random pick.)

Compared with the first rough run on the old 354 cases (53% British / 31% American, lowercase words with
the list), British lowercase-with-list is a little lower here (46%), because this set has many more
South-Asian words that the list does not have. It is the same picture.

Recall is low by design: Spelling only catches words that are not in the dictionary. It gave a right
fix on 45 error spots (the set has 49 misspelt words); homophones (their/there, effect/affect, to/too) and
grammar are left to the other rules and the full AI check.

## 4. Examples

### 4.1 Wrong fixes on names, places and foods (the main problem)

Without the list (British): Tenzin → Tenpin, Dolma → Dogma, Losar → Lobar, Sonam → Sonar,
Bylakuppe → Breakup's, Kalimpong → Alimony, Pokhara → Bukhara, Potala → Portal, thukpa → thump,
momo → memo, tsampa → tramp, laphing → lapwing. **All of these are gone with the list.**

Still flagged with the list (not in it): Siliguri → Sigurd, Lalitpur → Lyallpur, Dolkar → Dollar,
Dashain → Disdain, Ananya → Ananda, Shimla → Shim's, Chitwan → Chilean, Holi → Hold; foods and terms
puja → puma, biryani → bani, chai → chad, dal → dab, paneer → pander, masala → mandala, idli → idle,
lassi → lass, sel (roti) → sell, mela → meal, panchayat → penchant. Dal (Dal Lake) → Dab is flagged
since #266 dropped `Dal` from the list (one edit from "day"), the only new flag from the trim.

Lowercase Tibetan terms the list has only with a capital: gompa → Gompa, khata → Khata,
thangka → Thangka, kora → Kora, delek → Delek. A word listed only with a capital is flagged when written
in lowercase, so the list should also hold these in lowercase.

### 4.2 Poor suggestions on real mistakes

asignment → alignment (should be assignment), wenesday → weekday (Wednesday), regulary → regular
(regularly), childrens → children's (children), Wich → Wish (Which), Pemas → Pem's (Pema's), and
lowercase names at the start of a fix: kham → khan (Kham), dashain → disdain (Dashain).

### 4.3 Other false alarms

- British: Mom → Mam, Ok → Okay, IST → Inst, wifi → wife, B.Com → "Be".
- American only (British spellings): maths → moths, colour → color, organised → organized,
  travelled → traveled, metres → methes, instalment → installment, practises → practices.
- BASIC_KINDS: "I have went" → "I have gone" counts as wrong only because the expected text is
  "I went"; it is a valid fix. The real BASIC_KINDS mistakes were layed → laid (lay),
  "Do you no where" → "nowhere" (know where), "near to" → "near at" (near). Regularised verbs
  (runned, goed, growed, drived) are fixed right in some runs and wrong in others (§3, note).

## 5. Next steps

1. A human reviews `benchmark/data/grammar-fresh/en.jsonl` (README there says what to check).
2. In the names list (PR #266): lowercase forms of Tibetan terms; a hand-written group of common
   South-Asian everyday words. Then write a second small fresh set the list was not built from.
3. Re-run this measurement on both sets. Turn on Spelling (lowercase only, British, with the list)
   only if it reaches the bar in §1.

## 6. Decision 2026-11-30: spelling and more rule groups on

The owner reported that the desktop app's instant check said "No suggestions" on an ordinary
paragraph full of typos and lowercase sentence starts. Harper did find them; the lints were dropped
because only `Grammar, Miscellaneous, Redundancy, Usage, BoundaryError` were shown. The owner chose
to turn spelling on (with the personal dictionary now available as the escape hatch), before the
human review of §5.

What is shown now (`backend/src/utils/basic-check/harper-lints.ts`, used by every client through
`shared/basic-check/basic.ts`):

- **Spelling is a possible issue, not a one-click fix:** the word is underlined with up to three of
  Harper's suggestions to pick from (none = advice only). "Accept all" does not change it.
- **Guards:** lowercase words only; three letters or more; not when Harper knows the word with a
  capital (gompa → Gompa); not inside a token with a digit, `@`, `/`, `\`, `_`, `#` or a dot (code,
  links, e-mail, files, tags); nothing at all when half or more of the words are unknown (Wylie,
  Nepali); the personal dictionary and the names list as before. The names list gained a hand-written
  `everyday` group (chai, roti, puja, kurta, masjid, …; words one edit from a common English word,
  such as dal, sel, mani and bhat, stay out, as the list's own test requires).
- **Fix groups added:** Agreement, Capitalization (not when it makes an acronym of a name: Ama → AMA;
  not on the first word of an English run that continues a sentence after Tibetan), Punctuation,
  Repetition, Eggcorn, Malapropism, Nonstandard, WordOrder.
- **Still off:** Typo (0 of 12 right: "roti" → "rot i"), WordChoice (7 of 12: joins correct compounds,
  "guest house" → "guesthouse"), Style (0 of 6: Oxford commas), Regionalism (flags British or
  American spelling), Enhancement, Readability, Formatting.

Measured on the 394 fresh cases (British, names list), with the scoring of §2. These words were seen
when the `everyday` group was written, so the spelling numbers are optimistic:

| | Before | After |
|---|---|---|
| Fixes | BASIC_KINDS only (87–91% right, §1) | 65 fixes, 58 right (89%) |
| Spelling possible issues | none | 51; first option right 35 (69%), a right option among the three 39 (76%) |
| Clean texts with any underline | 0 of 125 | 6 of 125 (spelling only; no fix) |

Remaining wrong spelling flags are words in no list (sel, dal, bhat, mani, cham, akka, makhani,
dashain, wifi): a user adds them to the personal dictionary once. Re-run on the reviewed set when §5
step 1 is done.
