# Injected spelling and tsheg mistakes in published text (tibetan-spelling-injection-2026-12-04-compound/dev)

Source: Esukhia Nanhai corpus (CC-BY-4.0 © Esukhia), word split undone. 3000 clean pieces used; 417 left out because the rules already change the published text. 5997 mistakes injected (3 dropped: word not found back in the text). 5608 of the original words are in the segmenter dictionary.

## Summary

| Mistake | Count | Restored | Card, right form | Card, wrong form | Other change | Missed |
|---|---|---|---|---|---|---|
| letter typo, non-word | 2226 | 9 (0.4%) | 890 (40.0%) | 129 (5.8%) | 63 (2.8%) | 1135 (51.0%) |
| letter typo, real word | 771 | 34 (4.4%) | 6 (0.8%) | 6 (0.8%) | 35 (4.5%) | 690 (89.5%) |
| letter typo, all | 2997 | 43 (1.4%) | 896 (29.9%) | 135 (4.5%) | 98 (3.3%) | 1825 (60.9%) |
| tsheg deleted, non-word | 2928 | 2601 (88.8%) | 240 (8.2%) | 5 (0.2%) | 11 (0.4%) | 71 (2.4%) |
| tsheg deleted, real word | 72 | 21 (29.2%) | 11 (15.3%) | 1 (1.4%) | 1 (1.4%) | 38 (52.8%) |
| tsheg deleted, all | 3000 | 2622 (87.4%) | 251 (8.4%) | 6 (0.2%) | 12 (0.4%) | 109 (3.6%) |

"Other change": 52 of 98 letter and 9 of 12 tsheg changes touched the misspelled word.

## By kind

| Mistake | Count | Restored | Card, right form | Card, wrong form | Other change | Missed |
|---|---|---|---|---|---|---|
| consonant, non-word | 206 | 1 (0.5%) | 74 (35.9%) | 29 (14.1%) | 1 (0.5%) | 101 (49.0%) |
| consonant, real word | 89 | 0 (0.0%) | 1 (1.1%) | 0 (0.0%) | 0 (0.0%) | 88 (98.9%) |
| prefix_drop, non-word | 237 | 6 (2.5%) | 39 (16.5%) | 15 (6.3%) | 0 (0.0%) | 177 (74.7%) |
| prefix_drop, real word | 83 | 0 (0.0%) | 0 (0.0%) | 3 (3.6%) | 1 (1.2%) | 79 (95.2%) |
| prefix_add, non-word | 262 | 0 (0.0%) | 198 (75.6%) | 17 (6.5%) | 14 (5.3%) | 33 (12.6%) |
| prefix_add, real word | 30 | 0 (0.0%) | 0 (0.0%) | 0 (0.0%) | 0 (0.0%) | 30 (100.0%) |
| suffix_drop, non-word | 165 | 1 (0.6%) | 21 (12.7%) | 4 (2.4%) | 16 (9.7%) | 123 (74.5%) |
| suffix_drop, real word | 117 | 1 (0.9%) | 0 (0.0%) | 2 (1.7%) | 19 (16.2%) | 95 (81.2%) |
| suffix_add, non-word | 207 | 0 (0.0%) | 81 (39.1%) | 1 (0.5%) | 22 (10.6%) | 103 (49.8%) |
| suffix_add, real word | 77 | 1 (1.3%) | 3 (3.9%) | 0 (0.0%) | 11 (14.3%) | 62 (80.5%) |
| vowel, non-word | 201 | 1 (0.5%) | 87 (43.3%) | 1 (0.5%) | 1 (0.5%) | 111 (55.2%) |
| vowel, real word | 88 | 0 (0.0%) | 0 (0.0%) | 0 (0.0%) | 0 (0.0%) | 88 (100.0%) |
| subjoined_drop, non-word | 200 | 0 (0.0%) | 63 (31.5%) | 12 (6.0%) | 1 (0.5%) | 124 (62.0%) |
| subjoined_drop, real word | 98 | 22 (22.4%) | 0 (0.0%) | 0 (0.0%) | 4 (4.1%) | 72 (73.5%) |
| subjoined_add, non-word | 230 | 0 (0.0%) | 122 (53.0%) | 27 (11.7%) | 7 (3.0%) | 74 (32.2%) |
| subjoined_add, real word | 70 | 6 (8.6%) | 1 (1.4%) | 0 (0.0%) | 0 (0.0%) | 63 (90.0%) |
| superscript_drop, non-word | 288 | 0 (0.0%) | 111 (38.5%) | 19 (6.6%) | 1 (0.3%) | 157 (54.5%) |
| superscript_drop, real word | 43 | 3 (7.0%) | 0 (0.0%) | 0 (0.0%) | 0 (0.0%) | 40 (93.0%) |
| superscript_add, non-word | 230 | 0 (0.0%) | 94 (40.9%) | 4 (1.7%) | 0 (0.0%) | 132 (57.4%) |
| superscript_add, real word | 76 | 1 (1.3%) | 1 (1.3%) | 1 (1.3%) | 0 (0.0%) | 73 (96.1%) |
| tsheg, non-word | 2928 | 2601 (88.8%) | 240 (8.2%) | 5 (0.2%) | 11 (0.4%) | 71 (2.4%) |
| tsheg, real word | 72 | 21 (29.2%) | 11 (15.3%) | 1 (1.4%) | 1 (1.4%) | 38 (52.8%) |

## False alarms on the unchanged pieces

3417 pieces, 147243 corpus words. Spelling findings (type spelling, or a missing / extra tsheg; Unicode-form and invisible-character clean-ups left out: 3): **597 = 4.05 per 1,000 words** (81 automatic changes = 0.55, 516 cards = 3.50); 406 pieces have one.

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
| ORTH-21 flag | 8 | 0.05 |
| ORTH-22 flag | 7 | 0.05 |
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
| letter · card · ORTH-20 | 550 |
| tsheg · card · ORTH-11 | 213 |
| letter · card · ORTH-21 | 123 |
| letter · card · ORTH-11 | 87 |
| letter · card · ORTH-08 | 74 |
| letter · card · ORTH-22 | 60 |
| letter · other · CASE-01 | 50 |
| letter · flag_wrong · ORTH-08 | 44 |
| letter · flag_wrong · ORTH-11 | 43 |
| letter · other · ORTH-11 | 33 |
| letter · restored · CASE-01 | 30 |
| tsheg · card · ORTH-20 | 30 |
| letter · flag_wrong · ORTH-20 | 21 |
| letter · flag_wrong · ORTH-21 | 20 |
| tsheg · other · ORTH-11 | 8 |
| tsheg · card · ORTH-08 | 8 |
| letter · other · CASE-14 | 8 |
| letter · restored · ORTH-NEW-01 | 6 |
| letter · restored · CASE-08 | 4 |
| letter · other · CASE-08 | 3 |
| tsheg · flag_wrong · ORTH-20 | 2 |
| tsheg · other · CASE-01 | 2 |
| letter · flag_wrong · ORTH-22 | 2 |
| letter · flag_wrong · CASE-10 | 2 |

## A few examples

- letter / card: vowel, non-word: བྱུང་བ → བྱོང་བ · ིང་ཚིག་རྣམས་བྱོང་བ་དང་། ཞིང་ལས་ལ (C-D-DL-A-KY-01.txt)
- letter / flag_wrong: consonant, non-word: བཏགས → བཐགས · རེད། མིང་གི་བཐགས་དོན་ཡོད་པའི་མིང (C-D-DL-A-KY-01.txt)
- letter / other: suffix_drop, real word: མོད → མོ · སྦྱིན་ན་ཆོག་མོ། ང་བུ་མོ་ཆུ་ལེན་ད ⇒ སྦྱིན་ན་ཆོག་གོ། ང་བུ་མོ་ཆུ་ལེན་ད (C-D-DL-A-KY-10.txt)
- letter / missed: superscript_drop, non-word: མིང་བརྡ → མིང་བད · བོད་ཀྱི་མིང་བད་རིག་པའི་སྐོར་ (C-D-DL-A-KY-01.txt)
- tsheg / card: tsheg, non-word: ཟིལ་བ → ཟིལབ · ་འི་སྟེང་གི་ཟིལབ་ཞིག་མཁའ་རླངས་མང (C-D-DL-A-KY-02.txt)
- tsheg / flag_wrong: tsheg, non-word: ཨ་མས → ཨམས · ་པས། སྔ་དྲོ་ཨམས་ཁོ་ལ་ལམ་རྒྱགས་བས (C-D-DL-A-KY-09.txt)
- tsheg / other: tsheg, non-word: མ་འོངས → མའོངས · ྱུན་འཛིན་དང་མའོངས་གསར་གཏོད་ཀྱིས་ ⇒ ྱུན་འཛིན་དང་མའོ་ངས་གསར་གཏོད་ཀྱིས (C-D-DL-A-KY-03.txt)
- tsheg / missed: tsheg, non-word: ཞིབ་འཇུག → ཞིབའཇུག · ས་ཀྱི་དོན་ལ་ཞིབའཇུག་གཙོར་བྱེད་པ༽ (C-D-DL-A-KY-03.txt)
- false alarm cards: NEW-NUM-17: ་པ་རེད། བཞི་བ། དོན་གཅིག་པའི་མིང་ (C-D-DL-A-KY-01.txt) ¦ NEW-NUM-17: ལྔ་བ། མིང་གཅིག་པའི་མིང་ (C-D-DL-A-KY-01.txt) ¦ PUNCT-NEW-02: ལེགས་པ་ར་ཤེས ་པ་དང་ཁོང་དུ་ཆུད་པ་ (C-D-DL-A-KY-03.txt)
