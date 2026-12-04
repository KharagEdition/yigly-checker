# Injected spelling and tsheg mistakes in published Tibetan (baseline, 2026-12-04)

A test of the Tibetan spelling rules that needs no judge. Script:
`benchmark/scripts/tibetan-spelling-injection-test.mjs`. Rules as on `main` at d548f73d
(`TIBETAN_RULES_VERSION` 2026-12-04b). This is the baseline for later spelling rules; nothing was changed in the rules.

**Text:** the Esukhia Nanhai corpus (published, edited Tibetan; CC-BY-4.0 © Esukhia). The corpus is not copied
here: only counts and one snippet of about 32 characters per outcome.

**Method:** the same pieces and "clean piece" filter as the particle injection test
(`../tibetan-injection-2026-12-04/`). Each clean piece gets two separate mistakes, each checked on its own copy:

- `letter`: a one-letter typo in one syllable of one random word. The kind is picked first, so all ten get a
  share: a close root letter (ག/ཀ/ཁ, ད/ཏ/ཐ, བ/པ/ཕ, ས/ཤ, ཙ/ཚ/ཛ, ཅ/ཆ/ཇ, ཟ/ཞ, ང/ཉ), a prefix ག ད བ མ འ dropped or
  added, a suffix ས / ད dropped or added, a wrong vowel (ི/ེ, ུ/ོ), a subjoined ྱ ྲ ླ dropped or added, a
  superscript ར ལ ས dropped or added. Added stacks are only ones that exist (no རྲ, no འསྡ).
- `tsheg`: one tsheg inside a multi-syllable word deleted (བཀྲ་ཤིས → བཀྲཤིས).
- A tsheg added inside a syllable is not a possible mistake, so there is no `extra_tsheg` kind.

Every choice is seeded from the file name and piece number: the same command gives the same mistakes (checked:
two runs give byte-identical `summary.json`). Each mistake is marked **non-word** or **real word**: is the
misspelled word itself in the segmenter dictionary (`isKnownWord`)?

Outcomes: **restored** (the output is the published text), **card, right form** (text unchanged, a new card on the
misspelled word offers the published spelling), **card, wrong form** (a new card on the word, without the published
spelling), **other change** (the rules changed the text into something else), **missed**. A card that the published
text also gets does not count.

**False alarms:** on the same pieces without a mistake (all pieces in the range, also the ones the clean filter
drops), spelling findings (type `spelling`, or a missing / extra tsheg) per 1,000 corpus words.

## Held-out (3,000 clean pieces after the first 4,000) — `heldout/`

| Mistake | Count | Restored | Card, right form | Card, wrong form | Other change | Missed |
|---|---|---|---|---|---|---|
| letter typo, non-word | 2,250 | 15 (0.7%) | 183 (8.1%) | 91 (4.0%) | 63 (2.8%) | 1,898 (84.4%) |
| letter typo, real word | 746 | 25 (3.4%) | 1 (0.1%) | 2 (0.3%) | 18 (2.4%) | 700 (93.8%) |
| letter typo, all | 2,996 | 40 (1.3%) | 184 (6.1%) | 93 (3.1%) | 81 (2.7%) | 2,598 (86.7%) |
| tsheg deleted, non-word | 2,922 | 2,559 (87.6%) | 251 (8.6%) | 0 | 7 (0.2%) | 105 (3.6%) |
| tsheg deleted, real word | 78 | 25 (32.1%) | 13 (16.7%) | 0 | 0 | 40 (51.3%) |
| tsheg deleted, all | 3,000 | 2,584 (86.1%) | 264 (8.8%) | 0 | 7 (0.2%) | 145 (4.8%) |

False alarms: 3,533 pieces, 157,349 words, **160 spelling findings = 1.02 per 1,000 words** (56 automatic
changes, 104 cards).

## Dev (first 3,000 clean pieces) — `dev/`

| Mistake | Count | Restored | Card, right form | Card, wrong form | Other change | Missed |
|---|---|---|---|---|---|---|
| letter typo, non-word | 2,226 | 9 (0.4%) | 160 (7.2%) | 88 (4.0%) | 63 (2.8%) | 1,906 (85.6%) |
| letter typo, real word | 771 | 34 (4.4%) | 3 (0.4%) | 4 (0.5%) | 35 (4.5%) | 695 (90.1%) |
| letter typo, all | 2,997 | 43 (1.4%) | 163 (5.4%) | 92 (3.1%) | 98 (3.3%) | 2,601 (86.8%) |
| tsheg deleted, non-word | 2,928 | 2,601 (88.8%) | 213 (7.3%) | 1 (0.0%) | 11 (0.4%) | 102 (3.5%) |
| tsheg deleted, real word | 72 | 21 (29.2%) | 8 (11.1%) | 0 | 1 (1.4%) | 42 (58.3%) |
| tsheg deleted, all | 3,000 | 2,622 (87.4%) | 221 (7.4%) | 1 (0.0%) | 12 (0.4%) | 144 (4.8%) |

False alarms: 3,417 pieces, 147,243 words, **543 spelling findings = 3.69 per 1,000 words** (81 automatic
changes, 462 cards). Most are cards from NEW-NUM-17 (ordinal བ / པ, 145), ORTH-NEW-01 (word misspelling list,
138), ORTH-13 (digits, 69) and ORTH-15 (Latin letters, 47); the dev files have more numbers and mixed scripts.

Per-kind tables, false alarms per rule and which rule answered are in `dev/report.md` and `heldout/report.md`.

## What it shows

- **A deleted tsheg is handled** (ORTH-11): about 87% restored and 8% a card. Misses seen in the examples are
  words whose two syllables also join into one possible syllable (མང་ཆེ་བ → མང་ཆེབ); half of the real-word
  merges are missed.
- **Letter typos are nearly all missed** (about 87%). The only real catch is an added prefix that makes an
  impossible syllable (52–60% cards via ORTH-11 / ORTH-08). A wrong root letter, vowel, dropped prefix,
  subjoined letter or superscript gives a possible syllable, so the syllable-shape rules cannot see it; this needs
  a dictionary check (non-word → card with the closest dictionary words).
- **Real-word typos** (about 25% of letter typos) are only found from context; expect them to stay low.
- "Other change" is mostly a particle rule agreeing with the misspelled word (a dropped or added suffix changes
  which genitive form is right), not a wrong spelling repair.

## Commands

```
node benchmark/scripts/tibetan-spelling-injection-test.mjs --dir <Nanhai/CORPUS_TEXT_UTF8SIG> --limit 3000 --out <name>/dev
node benchmark/scripts/tibetan-spelling-injection-test.mjs --dir <Nanhai/CORPUS_TEXT_UTF8SIG> --skip 4000 --limit 3000 --out <name>/heldout
```

Tune only on dev; use held-out to confirm. Compare `summary.json` fields `letter`, `tsheg` and
`falseAlarms.per1000Words` before and after a rule change.
