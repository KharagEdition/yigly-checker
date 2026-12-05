# Injected spelling typos through the app's Tibetan grammar path (tibetan-spelling-ai-2026-12-04-veto)

Model deepseek/deepseek-v4.1-flash-1017 (first step of the app's Tibetan chain) with the app's grammar prompt and Tibetan checklist; rules with the server-only spelling help. 800 cases, 0 without an answer. Cost of these cases $0.0479; all calls in the work folder $0.0620.

## Letter typo that makes another real word

| Setup | Count | Restored | Card, right form | Card, wrong form | Changed to something else | Missed | Also changed elsewhere |
|---|---|---|---|---|---|---|---|
| Rules only | 300 | 16 (5.3%) | 4 (1.3%) | 3 (1.0%) | 5 (1.7%) | 272 (90.7%) | 7 (2.3%) |
| AI only | 300 | 120 (40.0%) | 0 (0.0%) | 0 (0.0%) | 19 (6.3%) | 161 (53.7%) | 52 (17.3%) |
| App (AI, rules, AI choice) | 300 | 120 (40.0%) | 1 (0.3%) | 0 (0.0%) | 20 (6.7%) | 159 (53.0%) | 49 (16.3%) |

## Letter typo that makes a non-word, missed by the rules

| Setup | Count | Restored | Card, right form | Card, wrong form | Changed to something else | Missed | Also changed elsewhere |
|---|---|---|---|---|---|---|---|
| Rules only | 200 | 0 (0.0%) | 0 (0.0%) | 0 (0.0%) | 0 (0.0%) | 200 (100.0%) | 1 (0.5%) |
| AI only | 200 | 57 (28.5%) | 0 (0.0%) | 0 (0.0%) | 14 (7.0%) | 129 (64.5%) | 37 (18.5%) |
| App (AI, rules, AI choice) | 200 | 57 (28.5%) | 0 (0.0%) | 0 (0.0%) | 14 (7.0%) | 129 (64.5%) | 26 (13.0%) |

## Clean sentences (no typo)

| Setup | Count | Changed | Spelling | Particle | Shad / tsheg / space | Only ༌ → ་ | Rewrite |
|---|---|---|---|---|---|---|---|
| Rules only | 300 | 0 (0.0%) | 0 | 0 | 0 | 0 | 0 |
| AI only | 300 | 59 (19.7%) | 17 | 13 | 25 | 9 | 0 |
| App (AI, rules, AI choice) | 300 | 50 (16.7%) | 20 | 16 | 20 | 0 | 0 |

## App path by typo kind

| Pool · kind | Count | Restored | Card, right | Card, wrong | Other | Missed |
|---|---|---|---|---|---|---|
| real · suffix_drop | 46 | 19 | 0 | 0 | 3 | 24 |
| real · subjoined_drop | 43 | 31 | 0 | 0 | 2 | 10 |
| real · consonant | 39 | 9 | 0 | 0 | 1 | 29 |
| real · vowel | 30 | 15 | 0 | 0 | 0 | 15 |
| real · prefix_drop | 30 | 4 | 0 | 0 | 4 | 22 |
| real · suffix_add | 29 | 18 | 0 | 0 | 1 | 10 |
| real · superscript_add | 28 | 8 | 0 | 0 | 5 | 15 |
| real · subjoined_add | 27 | 9 | 1 | 0 | 2 | 15 |
| real · superscript_drop | 18 | 5 | 0 | 0 | 2 | 11 |
| real · prefix_add | 10 | 2 | 0 | 0 | 0 | 8 |
| nonword · prefix_drop | 34 | 6 | 0 | 0 | 2 | 26 |
| nonword · superscript_drop | 32 | 5 | 0 | 0 | 4 | 23 |
| nonword · superscript_add | 24 | 7 | 0 | 0 | 3 | 14 |
| nonword · subjoined_drop | 22 | 7 | 0 | 0 | 2 | 13 |
| nonword · consonant | 20 | 6 | 0 | 0 | 1 | 13 |
| nonword · vowel | 17 | 4 | 0 | 0 | 0 | 13 |
| nonword · suffix_drop | 16 | 8 | 0 | 0 | 0 | 8 |
| nonword · suffix_add | 15 | 12 | 0 | 0 | 0 | 3 |
| nonword · subjoined_add | 14 | 1 | 0 | 0 | 1 | 12 |
| nonword · prefix_add | 6 | 1 | 0 | 0 | 1 | 4 |

Choice call: made on 35 cases (0 failed and kept the cards); it changed the text on 24.

## Examples (app path)

- restored: real word, subjoined_drop: བྱེད → བེད · ར་ལ་རེ་ལྟོས་བེད་དུ་བཅུག་བྱུང་།
- restored: real word, subjoined_drop: གྱི → གི · ཡབ་སྲས་གསུམ་གི་གསུང་འབུམ་ཚར་གཉིས་ར
- restored: real word, subjoined_add: རོགས → རློགས · མདོར་ཙམ་གནང་རློགས།
- restored: real word, consonant: སུ → ཤུ · དར་ཐང་སོགས་ཤུ་རྒན་གཞོན་ཚང་མས་བོད་
- card: real word, subjoined_add: དེའི → དྲེའི · ་དུ་བཟུང་ནས་དྲེའི་སྐོར་ལ་ཞིབ་འཇུག་
- other: real word, superscript_add: དེ → ལྡེ · ཞིག་བཞག་ཡོད་ལྡེ། ⇒ ཞིག་བཞག་ཡོད་ལ།
- other: real word, subjoined_drop: གྱི → གི · ནང་བསྟན་གི་སོག་པོའི་སྤྱི་ཚོགས་ ⇒ ནང་བསྟན་གྱིས་སོག་པོའི་སྤྱི་ཚོག
- other: real word, subjoined_add: དུས → དྲུས · དར་མ་བཀྲོངས་དྲུས་དགུང་ལོ་དྲུག་ཅུ་ར ⇒ དར་མ་བཀྲོངས་དྲུག་ཅུ་རེ་གཅིག་གི་དགུ
- other: real word, superscript_add: ངའི → རྔའི · ཀྱི་མི་འདུག་རྔའི་བསམ་པར་ད་ཆ་རྩོམ་འ ⇒ ཀྱི་མི་འདུག་པས་བསམ་པར་ད་ཆ་རྩོམ་འབྲ
- missed: real word, superscript_drop: སྣང་བས → ནང་བས · ལེགས་ཤོས་སུ་ནང་བས་ཞིབ་འཇུག་གི་རིན་
- missed: real word, vowel: ཇི་ལྕི → ཇེ་ལྕི · ན་འཁྲིད་ཀྱང་ཇེ་ལྕི་རུ་སོང་བ་ཚོར།
- missed: real word, suffix_drop: འཁྲུངས་བ → འཁྲུང་བ · ད་ཚོགས་ཀྱིས་འཁྲུང་བ་སྟེ།
- missed: real word, suffix_drop: ཤེས → ཤེ · གས་ཉེས་མགོན་ཤེ་གསལ་བ་དང༌།
- harm: punctuation: ་ཞིག་ཡིན་ཡང་དེ་ཉིད་བཅུད་དུ་གཏན་ལ་འ ⇒ ་ཞིག་ཡིན་ཡང་། དེ་ཉིད་བཅུད་དུ་གཏན་ལ
- harm: spelling: སེམས་བླ་མེད་དོད་ཡོད། ⇒ སེམས་བླ་མེད་བཏོན་ཡོད།
- harm: spelling+particle: ས་དྲུག་པ་ནས་ཕྱི་ལོ་དུས་རབས་ལྔ་བར་ག ⇒ ས་དྲུག་པ་ནས་སྔོན་གྱི་དུས་རབས་ལྔ་པའ
- harm: spelling: བའི་གོ་སྐབས་ཞིག་གཏོད་དགོས་སྙམ་པའི་ ⇒ བའི་གོ་སྐབས་ཤིག་གཏོད་དགོས་སྙམ་པའི་
- harm: spelling: བཀས་བཀོད་རྒྱུད་འཛིན་ལམ་ལ ⇒ བཀའ་བཀོད་རྒྱུད་འཛིན་ལམ་ལ
- harm: particle: ་ཀར། བློན་པོ་སུ་རུ་དང་གནང་གཉིས། ⇒ ་ཀར། བློན་པོར་དུ་དང་གནང་གཉིས།
