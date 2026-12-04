# Injected spelling and tsheg mistakes in published text (tibetan-spelling-injection-2026-12-04-orth20/dev)

Source: Esukhia Nanhai corpus (CC-BY-4.0 © Esukhia), word split undone. 3000 clean pieces used; 417 left out because the rules already change the published text. 5997 mistakes injected (3 dropped: word not found back in the text). 5608 of the original words are in the segmenter dictionary.

## Summary

| Mistake | Count | Restored | Card, right form | Card, wrong form | Other change | Missed |
|---|---|---|---|---|---|---|
| letter typo, non-word | 2226 | 9 (0.4%) | 573 (25.7%) | 245 (11.0%) | 63 (2.8%) | 1336 (60.0%) |
| letter typo, real word | 771 | 34 (4.4%) | 3 (0.4%) | 4 (0.5%) | 35 (4.5%) | 695 (90.1%) |
| letter typo, all | 2997 | 43 (1.4%) | 576 (19.2%) | 249 (8.3%) | 98 (3.3%) | 2031 (67.8%) |
| tsheg deleted, non-word | 2928 | 2601 (88.8%) | 219 (7.5%) | 24 (0.8%) | 11 (0.4%) | 73 (2.5%) |
| tsheg deleted, real word | 72 | 21 (29.2%) | 8 (11.1%) | 3 (4.2%) | 1 (1.4%) | 39 (54.2%) |
| tsheg deleted, all | 3000 | 2622 (87.4%) | 227 (7.6%) | 27 (0.9%) | 12 (0.4%) | 112 (3.7%) |

"Other change": 52 of 98 letter and 9 of 12 tsheg changes touched the misspelled word.

## By kind

| Mistake | Count | Restored | Card, right form | Card, wrong form | Other change | Missed |
|---|---|---|---|---|---|---|
| consonant, non-word | 206 | 1 (0.5%) | 55 (26.7%) | 27 (13.1%) | 1 (0.5%) | 122 (59.2%) |
| consonant, real word | 89 | 0 (0.0%) | 0 (0.0%) | 0 (0.0%) | 0 (0.0%) | 89 (100.0%) |
| prefix_drop, non-word | 237 | 6 (2.5%) | 24 (10.1%) | 13 (5.5%) | 0 (0.0%) | 194 (81.9%) |
| prefix_drop, real word | 83 | 0 (0.0%) | 0 (0.0%) | 2 (2.4%) | 1 (1.2%) | 80 (96.4%) |
| prefix_add, non-word | 262 | 0 (0.0%) | 189 (72.1%) | 17 (6.5%) | 14 (5.3%) | 42 (16.0%) |
| prefix_add, real word | 30 | 0 (0.0%) | 0 (0.0%) | 0 (0.0%) | 0 (0.0%) | 30 (100.0%) |
| suffix_drop, non-word | 165 | 1 (0.6%) | 18 (10.9%) | 4 (2.4%) | 16 (9.7%) | 126 (76.4%) |
| suffix_drop, real word | 117 | 1 (0.9%) | 0 (0.0%) | 2 (1.7%) | 19 (16.2%) | 95 (81.2%) |
| suffix_add, non-word | 207 | 0 (0.0%) | 81 (39.1%) | 0 (0.0%) | 22 (10.6%) | 104 (50.2%) |
| suffix_add, real word | 77 | 1 (1.3%) | 3 (3.9%) | 0 (0.0%) | 11 (14.3%) | 62 (80.5%) |
| vowel, non-word | 201 | 1 (0.5%) | 67 (33.3%) | 0 (0.0%) | 1 (0.5%) | 132 (65.7%) |
| vowel, real word | 88 | 0 (0.0%) | 0 (0.0%) | 0 (0.0%) | 0 (0.0%) | 88 (100.0%) |
| subjoined_drop, non-word | 200 | 0 (0.0%) | 36 (18.0%) | 18 (9.0%) | 1 (0.5%) | 145 (72.5%) |
| subjoined_drop, real word | 98 | 22 (22.4%) | 0 (0.0%) | 0 (0.0%) | 4 (4.1%) | 72 (73.5%) |
| subjoined_add, non-word | 230 | 0 (0.0%) | 103 (44.8%) | 27 (11.7%) | 7 (3.0%) | 93 (40.4%) |
| subjoined_add, real word | 70 | 6 (8.6%) | 0 (0.0%) | 0 (0.0%) | 0 (0.0%) | 64 (91.4%) |
| superscript_drop, non-word | 288 | 0 (0.0%) | 0 (0.0%) | 91 (31.6%) | 1 (0.3%) | 196 (68.1%) |
| superscript_drop, real word | 43 | 3 (7.0%) | 0 (0.0%) | 0 (0.0%) | 0 (0.0%) | 40 (93.0%) |
| superscript_add, non-word | 230 | 0 (0.0%) | 0 (0.0%) | 48 (20.9%) | 0 (0.0%) | 182 (79.1%) |
| superscript_add, real word | 76 | 1 (1.3%) | 0 (0.0%) | 0 (0.0%) | 0 (0.0%) | 75 (98.7%) |
| tsheg, non-word | 2928 | 2601 (88.8%) | 219 (7.5%) | 24 (0.8%) | 11 (0.4%) | 73 (2.5%) |
| tsheg, real word | 72 | 21 (29.2%) | 8 (11.1%) | 3 (4.2%) | 1 (1.4%) | 39 (54.2%) |

## False alarms on the unchanged pieces

3417 pieces, 147243 corpus words. Spelling findings (type spelling, or a missing / extra tsheg; Unicode-form and invisible-character clean-ups left out: 3): **582 = 3.95 per 1,000 words** (81 automatic changes = 0.55, 501 cards = 3.40); 392 pieces have one.

| Rule | Count | Per 1,000 words |
|---|---|---|
| NEW-NUM-17 flag | 145 | 0.98 |
| ORTH-NEW-01 flag | 138 | 0.94 |
| ORTH-13 flag | 69 | 0.47 |
| ORTH-15 flag | 47 | 0.32 |
| PUNCT-NEW-03 auto | 42 | 0.29 |
| ORTH-20 flag | 39 | 0.26 |
| PUNCT-NEW-02 flag | 33 | 0.22 |
| ORTH-04 auto | 16 | 0.11 |
| NEW-NUM-25 flag | 13 | 0.09 |
| ORTH-03 auto | 12 | 0.08 |
| ORTH-11 auto | 10 | 0.07 |
| ORTH-08 flag | 5 | 0.03 |
| ORTH-11 flag | 4 | 0.03 |
| ORTH-07 flag | 2 | 0.01 |
| NEW-NUM-06 flag | 2 | 0.01 |
| NEW-NUM-10 flag | 2 | 0.01 |
| NEW-NUM-03 flag | 2 | 0.01 |
| NEW-NUM-16 auto | 1 | 0.01 |

## Which rule answered

| Mistake · outcome · rule | Count |
|---|---|
| tsheg · restored · ORTH-11 | 2622 |
| letter · card · ORTH-20 | 413 |
| tsheg · card · ORTH-11 | 213 |
| letter · flag_wrong · ORTH-20 | 157 |
| letter · card · ORTH-11 | 87 |
| letter · card · ORTH-08 | 74 |
| letter · other · CASE-01 | 50 |
| letter · flag_wrong · ORTH-08 | 44 |
| letter · flag_wrong · ORTH-11 | 43 |
| letter · other · ORTH-11 | 33 |
| letter · restored · CASE-01 | 30 |
| tsheg · flag_wrong · ORTH-20 | 26 |
| tsheg · other · ORTH-11 | 8 |
| tsheg · card · ORTH-08 | 8 |
| letter · other · CASE-14 | 8 |
| letter · restored · ORTH-NEW-01 | 6 |
| tsheg · card · ORTH-20 | 6 |
| letter · restored · CASE-08 | 4 |
| letter · other · CASE-08 | 3 |
| tsheg · other · CASE-01 | 2 |
| letter · flag_wrong · CASE-10 | 2 |
| letter · card · NEW-NUM-10 | 2 |
| letter · other · PUNCT-03 | 1 |
| letter · flag_wrong · PUNCT-03 | 1 |
| tsheg · other · CASE-09 | 1 |

## A few examples

- letter / card: vowel, non-word: བྱུང་བ → བྱོང་བ · ིང་ཚིག་རྣམས་བྱོང་བ་དང་། ཞིང་ལས་ལ (C-D-DL-A-KY-01.txt)
- letter / flag_wrong: consonant, non-word: བཏགས → བཐགས · རེད། མིང་གི་བཐགས་དོན་ཡོད་པའི་མིང (C-D-DL-A-KY-01.txt)
- letter / other: suffix_drop, real word: མོད → མོ · སྦྱིན་ན་ཆོག་མོ། ང་བུ་མོ་ཆུ་ལེན་ད ⇒ སྦྱིན་ན་ཆོག་གོ། ང་བུ་མོ་ཆུ་ལེན་ད (C-D-DL-A-KY-10.txt)
- letter / missed: superscript_drop, non-word: མིང་བརྡ → མིང་བད · བོད་ཀྱི་མིང་བད་རིག་པའི་སྐོར་ (C-D-DL-A-KY-01.txt)
- tsheg / card: tsheg, non-word: ཟིལ་བ → ཟིལབ · ་འི་སྟེང་གི་ཟིལབ་ཞིག་མཁའ་རླངས་མང (C-D-DL-A-KY-02.txt)
- tsheg / flag_wrong: tsheg, non-word: བགྱི་བ → བགྱིབ · པ་ར་ཉམས་ཞིབ་བགྱིབ་འི་རིག་པ་ཞིག་ཡ (C-D-DL-A-KY-03.txt)
- tsheg / other: tsheg, non-word: མ་འོངས → མའོངས · ྱུན་འཛིན་དང་མའོངས་གསར་གཏོད་ཀྱིས་ ⇒ ྱུན་འཛིན་དང་མའོ་ངས་གསར་གཏོད་ཀྱིས (C-D-DL-A-KY-03.txt)
- tsheg / missed: tsheg, non-word: ཞིབ་འཇུག → ཞིབའཇུག · ས་ཀྱི་དོན་ལ་ཞིབའཇུག་གཙོར་བྱེད་པ༽ (C-D-DL-A-KY-03.txt)
- false alarm cards: NEW-NUM-17: ་པ་རེད། བཞི་བ། དོན་གཅིག་པའི་མིང་ (C-D-DL-A-KY-01.txt) ¦ NEW-NUM-17: ལྔ་བ། མིང་གཅིག་པའི་མིང་ (C-D-DL-A-KY-01.txt) ¦ PUNCT-NEW-02: ལེགས་པ་ར་ཤེས ་པ་དང་ཁོང་དུ་ཆུད་པ་ (C-D-DL-A-KY-03.txt)
