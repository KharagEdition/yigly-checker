# Spelling injection test: ORTH-22, a typo that breaks a compound

Run 2026-12-04 with `benchmark/scripts/tibetan-spelling-injection-test.mjs --server` on the Esukhia Nanhai corpus
(CC-BY-4.0 © Esukhia; not in this repository). Rules version 2026-12-04f, on top of the superscript change
(2026-12-04e).

## What ORTH-22 does

Some typos leave two short real syllables (ལོ་རྒུས for ལོ་རྒྱུས, སྡུག་སྔལ for སྡུག་བསྔལ). The segmenter reads them as
words, so ORTH-21 never looks there. ORTH-22 takes a syllable that makes no dictionary pair with either
neighbour, and tries the attested syllables one key press away that *do* make a pair. A candidate becomes a card
when it makes the stretch (two syllables each way) at least 14 cheaper in −ln probability. Server only, card only.

Guards: no joined particle (པའི, མཐའི), no candidate that only adds or drops a final ས ད ར (tense or a particle,
not a typo), only typed syllables of frequency class ≤ 8 (common words are left alone), plus the ORTH-21 window
guards (quotes, Sanskrit, foreign-looking syllables).

## Held-out pieces (3,000 clean pieces after the first 4,000)

| Letter typo that makes a non-word (2,250) | Right card | Missed | False alarms per 1,000 words |
|---|---|---|---|
| Before (superscript change only) | 795 (35.3%) | 54.9% | 1.33 |
| **ORTH-22** | **840 (37.3%)** | **52.7%** | **1.40** (12 ORTH-22 cards on correct text) |

Typos that make another real word (746) stay at 0.1%: ORTH-22 needs a syllable that makes no pair, and those
typos usually do make one.

## How the setting was chosen (dev pieces, first 3,000)

First version, without the particle and suffix guards:

| Setting | Right card | False alarms per 1,000 words |
|---|---|---|
| off | 37.4% | 4.01 |
| gain 12, any class | 44.5% | 4.73 |
| gain 12, class ≤ 5 | 42.5% | 4.18 |
| gain 14, class ≤ 8 | 41.1% | 4.07 |
| gain 16 | 39.1% | 4.07 |

Gain 14, class ≤ 8 was picked on dev. On held-out it gave 37.7% right but **1.53** false alarms (+0.20): 31 false
cards, most on a joined particle (ནང་བའི → པའི, མཐའི → མཐའ) or a final ས / ར (བཀྲམས → བཀྲམ, མོར → མོ). The two
guards were added for those kinds. **They were found by reading held-out false alarms**, so the held-out numbers
above are not fully blind. Dev with the guards:

| Setting | Right card | False alarms per 1,000 words |
|---|---|---|
| **gain 14, class ≤ 8 (shipped)** | **40.0%** | **4.05** |
| gain 12, class ≤ 8 | 41.9% | 4.15 |
| gain 12, any class | 42.7% | 4.34 |
| gain 10, class ≤ 8 | 44.3% | 4.31 |

Held-out with gain 12, class ≤ 8 gives 39.4% right and 1.51 false alarms; it was not taken (more than twice the
false cards for 46 more finds).
