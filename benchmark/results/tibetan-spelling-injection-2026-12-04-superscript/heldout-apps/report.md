# Injected spelling and tsheg mistakes in published text (tibetan-spelling-injection-2026-12-04-superscript/heldout-apps)

Source: Esukhia Nanhai corpus (CC-BY-4.0 © Esukhia), word split undone, after the first 4000 pieces. 3000 clean pieces used; 533 left out because the rules already change the published text. 5996 mistakes injected (4 dropped: word not found back in the text). 5580 of the original words are in the segmenter dictionary.

## Summary

| Mistake | Count | Restored | Card, right form | Card, wrong form | Other change | Missed |
|---|---|---|---|---|---|---|
| letter typo, non-word | 2250 | 15 (0.7%) | 685 (30.4%) | 127 (5.6%) | 63 (2.8%) | 1360 (60.4%) |
| letter typo, real word | 746 | 25 (3.4%) | 1 (0.1%) | 2 (0.3%) | 18 (2.4%) | 700 (93.8%) |
| letter typo, all | 2996 | 40 (1.3%) | 686 (22.9%) | 129 (4.3%) | 81 (2.7%) | 2060 (68.8%) |
| tsheg deleted, non-word | 2922 | 2559 (87.6%) | 266 (9.1%) | 36 (1.2%) | 7 (0.2%) | 54 (1.8%) |
| tsheg deleted, real word | 78 | 25 (32.1%) | 13 (16.7%) | 2 (2.6%) | 0 (0.0%) | 38 (48.7%) |
| tsheg deleted, all | 3000 | 2584 (86.1%) | 279 (9.3%) | 38 (1.3%) | 7 (0.2%) | 92 (3.1%) |

"Other change": 50 of 81 letter and 7 of 7 tsheg changes touched the misspelled word.

## By kind

| Mistake | Count | Restored | Card, right form | Card, wrong form | Other change | Missed |
|---|---|---|---|---|---|---|
| consonant, non-word | 231 | 1 (0.4%) | 52 (22.5%) | 38 (16.5%) | 0 (0.0%) | 140 (60.6%) |
| consonant, real word | 85 | 0 (0.0%) | 0 (0.0%) | 0 (0.0%) | 0 (0.0%) | 85 (100.0%) |
| prefix_drop, non-word | 203 | 1 (0.5%) | 20 (9.9%) | 17 (8.4%) | 0 (0.0%) | 165 (81.3%) |
| prefix_drop, real word | 88 | 0 (0.0%) | 0 (0.0%) | 1 (1.1%) | 0 (0.0%) | 87 (98.9%) |
| prefix_add, non-word | 271 | 0 (0.0%) | 203 (74.9%) | 10 (3.7%) | 15 (5.5%) | 43 (15.9%) |
| prefix_add, real word | 34 | 0 (0.0%) | 0 (0.0%) | 0 (0.0%) | 1 (2.9%) | 33 (97.1%) |
| suffix_drop, non-word | 190 | 9 (4.7%) | 15 (7.9%) | 3 (1.6%) | 20 (10.5%) | 143 (75.3%) |
| suffix_drop, real word | 110 | 1 (0.9%) | 0 (0.0%) | 1 (0.9%) | 9 (8.2%) | 99 (90.0%) |
| suffix_add, non-word | 219 | 0 (0.0%) | 90 (41.1%) | 2 (0.9%) | 16 (7.3%) | 111 (50.7%) |
| suffix_add, real word | 68 | 0 (0.0%) | 1 (1.5%) | 0 (0.0%) | 7 (10.3%) | 60 (88.2%) |
| vowel, non-word | 190 | 0 (0.0%) | 57 (30.0%) | 3 (1.6%) | 0 (0.0%) | 130 (68.4%) |
| vowel, real word | 94 | 0 (0.0%) | 0 (0.0%) | 0 (0.0%) | 0 (0.0%) | 94 (100.0%) |
| subjoined_drop, non-word | 186 | 2 (1.1%) | 30 (16.1%) | 14 (7.5%) | 2 (1.1%) | 138 (74.2%) |
| subjoined_drop, real word | 89 | 18 (20.2%) | 0 (0.0%) | 0 (0.0%) | 1 (1.1%) | 70 (78.7%) |
| subjoined_add, non-word | 231 | 1 (0.4%) | 93 (40.3%) | 25 (10.8%) | 5 (2.2%) | 107 (46.3%) |
| subjoined_add, real word | 62 | 2 (3.2%) | 0 (0.0%) | 0 (0.0%) | 0 (0.0%) | 60 (96.8%) |
| superscript_drop, non-word | 270 | 0 (0.0%) | 81 (30.0%) | 13 (4.8%) | 1 (0.4%) | 175 (64.8%) |
| superscript_drop, real word | 40 | 3 (7.5%) | 0 (0.0%) | 0 (0.0%) | 0 (0.0%) | 37 (92.5%) |
| superscript_add, non-word | 259 | 1 (0.4%) | 44 (17.0%) | 2 (0.8%) | 4 (1.5%) | 208 (80.3%) |
| superscript_add, real word | 76 | 1 (1.3%) | 0 (0.0%) | 0 (0.0%) | 0 (0.0%) | 75 (98.7%) |
| tsheg, non-word | 2922 | 2559 (87.6%) | 266 (9.1%) | 36 (1.2%) | 7 (0.2%) | 54 (1.8%) |
| tsheg, real word | 78 | 25 (32.1%) | 13 (16.7%) | 2 (2.6%) | 0 (0.0%) | 38 (48.7%) |

## False alarms on the unchanged pieces

3533 pieces, 157349 corpus words. Spelling findings (type spelling, or a missing / extra tsheg; Unicode-form and invisible-character clean-ups left out: 7): **202 = 1.28 per 1,000 words** (56 automatic changes = 0.36, 146 cards = 0.93); 169 pieces have one.

| Rule | Count | Per 1,000 words |
|---|---|---|
| NEW-NUM-17 flag | 45 | 0.29 |
| ORTH-20 flag | 42 | 0.27 |
| ORTH-11 auto | 16 | 0.10 |
| PUNCT-NEW-02 flag | 14 | 0.09 |
| ORTH-04 auto | 13 | 0.08 |
| ORTH-03 auto | 13 | 0.08 |
| ORTH-NEW-01 flag | 11 | 0.07 |
| ORTH-08 flag | 9 | 0.06 |
| PUNCT-NEW-03 auto | 7 | 0.04 |
| ORTH-11 flag | 5 | 0.03 |
| NEW-NUM-12 flag | 4 | 0.03 |
| ORTH-06 flag | 4 | 0.03 |
| NEW-NUM-25 flag | 3 | 0.02 |
| ORTH-13 flag | 3 | 0.02 |
| ORTH-07 flag | 3 | 0.02 |
| NEW-NUM-25 auto | 2 | 0.01 |
| NEW-NUM-22 auto | 2 | 0.01 |
| NEW-NUM-14 auto | 1 | 0.01 |
| NEW-NUM-03 flag | 1 | 0.01 |
| ORTH-15 flag | 1 | 0.01 |
| ORTH-NEW-01 auto | 1 | 0.01 |
| NEW-NUM-07 auto | 1 | 0.01 |
| NEW-NUM-10 flag | 1 | 0.01 |

## Which rule answered

| Mistake · outcome · rule | Count |
|---|---|
| tsheg · restored · ORTH-11 | 2582 |
| letter · card · ORTH-20 | 502 |
| tsheg · card · ORTH-11 | 243 |
| letter · card · ORTH-11 | 114 |
| letter · card · ORTH-08 | 68 |
| letter · flag_wrong · ORTH-08 | 50 |
| tsheg · flag_wrong · ORTH-20 | 38 |
| letter · other · CASE-01 | 38 |
| letter · flag_wrong · ORTH-20 | 37 |
| letter · other · ORTH-11 | 33 |
| letter · flag_wrong · ORTH-11 | 33 |
| letter · restored · CASE-01 | 30 |
| tsheg · card · ORTH-08 | 21 |
| tsheg · card · ORTH-20 | 15 |
| tsheg · other · ORTH-11 | 6 |
| letter · restored · CASE-08 | 5 |
| letter · other · CASE-08 | 4 |
| letter · other · CASE-14 | 4 |
| letter · restored · ORTH-NEW-01 | 3 |
| letter · flag_wrong · CASE-10 | 3 |
| letter · flag_wrong · PUNCT-03 | 2 |
| letter · flag_wrong · CASE-03 | 2 |
| letter · card · CASE-15 | 1 |
| letter · flag_wrong · CASE-15 | 1 |
| letter · card · NEW-NUM-07 | 1 |

## A few examples

- letter / card: prefix_drop, non-word: འབྲོང → བྲོང · ་ཐག་ཅུང་ཆེ། བྲོང་གི་སོག་མགོ་མཐོ་ (C-D-DL-K-GX-08.txt)
- letter / flag_wrong: prefix_drop, non-word: བཏགས་པ → ཏགས་པ · དམར་རྒྱན་དུ་ཏགས་པ། ། ཚེར་ཏོག་དེ་ (C-D-DL-K-KY-11.txt)
- letter / other: suffix_drop, non-word: རིག་གནས → རིག་གན · མི་རིགས་ཀྱི་རིག་གན་ཀྱི་གྲུབ་ཆ་ཞི ⇒ མི་རིགས་ཀྱི་རིག་གན་གྱི་གྲུབ་ཆ་ཞི (C-D-DL-K-GX-08.txt)
- letter / missed: consonant, non-word: སྤྱི་རྒྱ → སྤྱི་རྐྱ · ་ལྗིད་ཚད་ནི་སྤྱི་རྐྱ 1000 ཡས་མས་ (C-D-DL-K-GX-08.txt)
- tsheg / card: tsheg, non-word: སྐེ་མཇིང → སྐེམཇིང ·  ལུས་སྨད་དང་སྐེམཇིང་། (C-D-DL-K-GX-08.txt)
- tsheg / flag_wrong: tsheg, non-word: རྒྱུ་བ → རྒྱུབ · ེ་རྩྭ་ཐང་དུ་རྒྱུབ་དང་བཟའ་བཏུང་འཚ (C-D-DL-K-GX-08.txt)
- tsheg / other: tsheg, non-word: དུལ་བ → དུལབ · ོད་པ་ཞི་ཞིང་དུལབ་དང་། ནང་དུ་རིམ་ ⇒ ོད་པ་ཞི་ཞིང་དུ་ལབ་དང་། ནང་དུ་རིམ (C-D-DL-K-MN-01.txt)
- tsheg / missed: tsheg, real word: བ་སོ → བསོ · ྱིས་ཆེ་བ། ། བསོ་དཀར་ལ་སྦོམ་པས། ། (C-D-DL-K-KY-11.txt)
- false alarm cards: PUNCT-NEW-02: ་དབྱངས། ཨེ་མ ་་་ དེ་ལས་ཀྱང་ཉམས་ད (C-D-DL-K-KY-13.txt) ¦ PUNCT-NEW-02: ང་། དབུས་སྐད ་ཁམས་སྐད ་་་ཨམ་སྐད་ (C-D-DL-K-KY-13.txt) ¦ PUNCT-NEW-02: ་སྐད ་ཁམས་སྐད ་་་ཨམ་སྐད་མདོར་ན།  (C-D-DL-K-KY-13.txt)
