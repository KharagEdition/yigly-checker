# Injected spelling and tsheg mistakes in published text (tibetan-spelling-injection-2026-12-04-compound/heldout)

Source: Esukhia Nanhai corpus (CC-BY-4.0 © Esukhia), word split undone, after the first 4000 pieces. 3000 clean pieces used; 533 left out because the rules already change the published text. 5996 mistakes injected (4 dropped: word not found back in the text). 5580 of the original words are in the segmenter dictionary.

## Summary

| Mistake | Count | Restored | Card, right form | Card, wrong form | Other change | Missed |
|---|---|---|---|---|---|---|
| letter typo, non-word | 2250 | 15 (0.7%) | 840 (37.3%) | 146 (6.5%) | 63 (2.8%) | 1186 (52.7%) |
| letter typo, real word | 746 | 25 (3.4%) | 1 (0.1%) | 5 (0.7%) | 18 (2.4%) | 697 (93.4%) |
| letter typo, all | 2996 | 40 (1.3%) | 841 (28.1%) | 151 (5.0%) | 81 (2.7%) | 1883 (62.9%) |
| tsheg deleted, non-word | 2922 | 2559 (87.6%) | 300 (10.3%) | 6 (0.2%) | 7 (0.2%) | 50 (1.7%) |
| tsheg deleted, real word | 78 | 25 (32.1%) | 15 (19.2%) | 0 (0.0%) | 0 (0.0%) | 38 (48.7%) |
| tsheg deleted, all | 3000 | 2584 (86.1%) | 315 (10.5%) | 6 (0.2%) | 7 (0.2%) | 88 (2.9%) |

"Other change": 50 of 81 letter and 7 of 7 tsheg changes touched the misspelled word.

## By kind

| Mistake | Count | Restored | Card, right form | Card, wrong form | Other change | Missed |
|---|---|---|---|---|---|---|
| consonant, non-word | 231 | 1 (0.4%) | 70 (30.3%) | 33 (14.3%) | 0 (0.0%) | 127 (55.0%) |
| consonant, real word | 85 | 0 (0.0%) | 0 (0.0%) | 0 (0.0%) | 0 (0.0%) | 85 (100.0%) |
| prefix_drop, non-word | 203 | 1 (0.5%) | 33 (16.3%) | 18 (8.9%) | 0 (0.0%) | 151 (74.4%) |
| prefix_drop, real word | 88 | 0 (0.0%) | 0 (0.0%) | 2 (2.3%) | 0 (0.0%) | 86 (97.7%) |
| prefix_add, non-word | 271 | 0 (0.0%) | 212 (78.2%) | 10 (3.7%) | 15 (5.5%) | 34 (12.5%) |
| prefix_add, real word | 34 | 0 (0.0%) | 0 (0.0%) | 0 (0.0%) | 1 (2.9%) | 33 (97.1%) |
| suffix_drop, non-word | 190 | 9 (4.7%) | 17 (8.9%) | 3 (1.6%) | 20 (10.5%) | 141 (74.2%) |
| suffix_drop, real word | 110 | 1 (0.9%) | 0 (0.0%) | 1 (0.9%) | 9 (8.2%) | 99 (90.0%) |
| suffix_add, non-word | 219 | 0 (0.0%) | 95 (43.4%) | 2 (0.9%) | 16 (7.3%) | 106 (48.4%) |
| suffix_add, real word | 68 | 0 (0.0%) | 1 (1.5%) | 0 (0.0%) | 7 (10.3%) | 60 (88.2%) |
| vowel, non-word | 190 | 0 (0.0%) | 73 (38.4%) | 6 (3.2%) | 0 (0.0%) | 111 (58.4%) |
| vowel, real word | 94 | 0 (0.0%) | 0 (0.0%) | 1 (1.1%) | 0 (0.0%) | 93 (98.9%) |
| subjoined_drop, non-word | 186 | 2 (1.1%) | 45 (24.2%) | 14 (7.5%) | 2 (1.1%) | 123 (66.1%) |
| subjoined_drop, real word | 89 | 18 (20.2%) | 0 (0.0%) | 0 (0.0%) | 1 (1.1%) | 70 (78.7%) |
| subjoined_add, non-word | 231 | 1 (0.4%) | 108 (46.8%) | 27 (11.7%) | 5 (2.2%) | 90 (39.0%) |
| subjoined_add, real word | 62 | 2 (3.2%) | 0 (0.0%) | 1 (1.6%) | 0 (0.0%) | 59 (95.2%) |
| superscript_drop, non-word | 270 | 0 (0.0%) | 104 (38.5%) | 15 (5.6%) | 1 (0.4%) | 150 (55.6%) |
| superscript_drop, real word | 40 | 3 (7.5%) | 0 (0.0%) | 0 (0.0%) | 0 (0.0%) | 37 (92.5%) |
| superscript_add, non-word | 259 | 1 (0.4%) | 83 (32.0%) | 18 (6.9%) | 4 (1.5%) | 153 (59.1%) |
| superscript_add, real word | 76 | 1 (1.3%) | 0 (0.0%) | 0 (0.0%) | 0 (0.0%) | 75 (98.7%) |
| tsheg, non-word | 2922 | 2559 (87.6%) | 300 (10.3%) | 6 (0.2%) | 7 (0.2%) | 50 (1.7%) |
| tsheg, real word | 78 | 25 (32.1%) | 15 (19.2%) | 0 (0.0%) | 0 (0.0%) | 38 (48.7%) |

## False alarms on the unchanged pieces

3533 pieces, 157349 corpus words. Spelling findings (type spelling, or a missing / extra tsheg; Unicode-form and invisible-character clean-ups left out: 7): **221 = 1.40 per 1,000 words** (56 automatic changes = 0.36, 165 cards = 1.05); 185 pieces have one.

| Rule | Count | Per 1,000 words |
|---|---|---|
| NEW-NUM-17 flag | 45 | 0.29 |
| ORTH-20 flag | 42 | 0.27 |
| ORTH-11 auto | 16 | 0.10 |
| PUNCT-NEW-02 flag | 14 | 0.09 |
| ORTH-04 auto | 13 | 0.08 |
| ORTH-03 auto | 13 | 0.08 |
| ORTH-22 flag | 12 | 0.08 |
| ORTH-NEW-01 flag | 11 | 0.07 |
| ORTH-08 flag | 9 | 0.06 |
| PUNCT-NEW-03 auto | 7 | 0.04 |
| ORTH-21 flag | 7 | 0.04 |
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
| letter · card · ORTH-20 | 517 |
| tsheg · card · ORTH-11 | 243 |
| letter · card · ORTH-11 | 114 |
| letter · card · ORTH-21 | 95 |
| letter · card · ORTH-08 | 68 |
| tsheg · card · ORTH-20 | 51 |
| letter · flag_wrong · ORTH-08 | 50 |
| letter · card · ORTH-22 | 45 |
| letter · other · CASE-01 | 38 |
| letter · flag_wrong · ORTH-21 | 33 |
| letter · other · ORTH-11 | 33 |
| letter · flag_wrong · ORTH-11 | 33 |
| letter · restored · CASE-01 | 30 |
| letter · flag_wrong · ORTH-20 | 22 |
| tsheg · card · ORTH-08 | 21 |
| tsheg · other · ORTH-11 | 6 |
| letter · restored · CASE-08 | 5 |
| tsheg · flag_wrong · ORTH-21 | 4 |
| letter · flag_wrong · ORTH-22 | 4 |
| letter · other · CASE-08 | 4 |
| letter · other · CASE-14 | 4 |
| letter · restored · ORTH-NEW-01 | 3 |
| letter · flag_wrong · CASE-10 | 3 |
| tsheg · flag_wrong · ORTH-20 | 2 |

## A few examples

- letter / card: prefix_drop, non-word: འབྲོང → བྲོང · ་ཐག་ཅུང་ཆེ། བྲོང་གི་སོག་མགོ་མཐོ་ (C-D-DL-K-GX-08.txt)
- letter / flag_wrong: subjoined_add, real word: དེས → དྲེས · ས་ཡོད་ཅིང་། དྲེས་སྲ་མཁྲེགས་ཀྱི་ར (C-D-DL-K-GX-08.txt)
- letter / other: suffix_drop, non-word: རིག་གནས → རིག་གན · མི་རིགས་ཀྱི་རིག་གན་ཀྱི་གྲུབ་ཆ་ཞི ⇒ མི་རིགས་ཀྱི་རིག་གན་གྱི་གྲུབ་ཆ་ཞི (C-D-DL-K-GX-08.txt)
- letter / missed: consonant, non-word: སྤྱི་རྒྱ → སྤྱི་རྐྱ · ་ལྗིད་ཚད་ནི་སྤྱི་རྐྱ 1000 ཡས་མས་ (C-D-DL-K-GX-08.txt)
- tsheg / card: tsheg, non-word: སྐེ་མཇིང → སྐེམཇིང ·  ལུས་སྨད་དང་སྐེམཇིང་། (C-D-DL-K-GX-08.txt)
- tsheg / flag_wrong: tsheg, non-word: ཀ་བ → ཀབ · ྱལ་སྲིད་ཀྱི་ཀབ་ལྟ་བུ་དེ་ཡིན་ཞེས་ (C-D-DL-K-LG-01.txt)
- tsheg / other: tsheg, non-word: དུལ་བ → དུལབ · ོད་པ་ཞི་ཞིང་དུལབ་དང་། ནང་དུ་རིམ་ ⇒ ོད་པ་ཞི་ཞིང་དུ་ལབ་དང་། ནང་དུ་རིམ (C-D-DL-K-MN-01.txt)
- tsheg / missed: tsheg, real word: བ་སོ → བསོ · ྱིས་ཆེ་བ། ། བསོ་དཀར་ལ་སྦོམ་པས། ། (C-D-DL-K-KY-11.txt)
- false alarm cards: PUNCT-NEW-02: ་དབྱངས། ཨེ་མ ་་་ དེ་ལས་ཀྱང་ཉམས་ད (C-D-DL-K-KY-13.txt) ¦ PUNCT-NEW-02: ང་། དབུས་སྐད ་ཁམས་སྐད ་་་ཨམ་སྐད་ (C-D-DL-K-KY-13.txt) ¦ PUNCT-NEW-02: ་སྐད ་ཁམས་སྐད ་་་ཨམ་སྐད་མདོར་ན།  (C-D-DL-K-KY-13.txt)
