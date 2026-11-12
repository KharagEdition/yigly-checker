# Tibetan ground-truth check

File: C:\Users\tashi\AppData\Local\Temp/gt/bo-reviewed.jsonl  (734 cases; 7 with an expected the reviewer changed, listed at the end)
The model's answer is the ground-truth fix, so this measures only our code. Run 2026-10-26T22:54:00.035Z.

## Whole text
| Check | Result |
|---|---|
| Detected as Tibetan (language: auto, as Android sends) | 734 / 734 |
| Final corrected text equals the ground truth (rules did not change it) | 734 / 734 |
| Every offset points at the original text | 734 / 734 |
| Web: applying each suggestion in order gives the ground truth | 734 / 734 |
| Web: applying in reverse order gives the ground truth | 734 / 734 |
| Android: "Accept all" gives the ground truth | 734 / 734 |
| Android: accepting one by one gives the ground truth | 734 / 734 |
| Already-correct texts with any correction shown | 0 |
| Inputs not in Unicode NFC (offset risk) | 0 |

## Error by error (1975 gold errors in cases whose errors are current)
| Check | Result |
|---|---|
| One correction for exactly one gold error | 1963 (99.4%) |
| ...and the same change (wrong → right) | 1923 (97.4%) |
| ...same type (spelling / grammar / punctuation / honorific) | 1941 (98.3%) |
| ...same detailed kind (e.g. genitive_allomorph) | 1934 (97.9%) |
| ...word-for-word the same reason | 823 (41.7%) |
| Two gold errors shown as one correction | 6 |
| One gold error shown as two corrections | 6 |
| Gold error with no correction | 0 |
| Correction with no gold error | 0 |

## By kind of mistake
| Kind | Gold errors | One-to-one | Same kind named |
|---|---|---|---|
| genitive_allomorph | 313 | 99.4% | 98.7% |
| ergative_allomorph | 302 | 100.0% | 100.0% |
| ladon_allomorph | 248 | 98.8% | 98.4% |
| missing_tsheg | 231 | 99.1% | 96.1% |
| honorific_mismatch | 224 | 99.1% | 95.5% |
| missing_ergative | 184 | 99.5% | 96.2% |
| shad_tsheg | 123 | 99.2% | 99.2% |
| concessive_allomorph | 101 | 100.0% | 100.0% |
| connective_allomorph | 95 | 100.0% | 98.9% |
| spelling | 80 | 98.8% | 95.0% |
| final_particle | 74 | 100.0% | 98.6% |

## Every difference
```
grammar-bo-010 SPLIT gold ང་ཁོ→ངས་ཁོ into ང→ངས + ཁོ་ཀྱི→ཁོའི
grammar-bo-010 MERGED ང་ཁོ→ངས་ཁོ + ཁོ་ཀྱི→ཁོའི into ཁོ་ཀྱི→ཁོའི
grammar-bo-049 SPLIT gold ལངས་སོང→བཞེངས་སོང into ལངས→བཞེངས + སོང→སོང་།
grammar-bo-049 SPLIT gold བཞེངས་སོང→བཞེངས་སོང་། into ལངས→བཞེངས + སོང→སོང་།
grammar-bo-052 DIFFERENT FIX gold བསོད་ནམས་ན་ནིང→བསོད་ནམས་ཀྱིས་ན་ནིང  ours ནམས→ནམས་ཀྱིས
grammar-bo-065 DIFFERENT FIX gold བཀྲ་ཤིས་དཔེ→བཀྲ་ཤིས་ཀྱིས་དཔེ  ours ཤིས→ཤིས་ཀྱིས
grammar-bo-081 MERGED ཕྱིརྒྱལ→ཕྱི་རྒྱལ + རྒྱལ་ཏུ→རྒྱལ་དུ into ཕྱིརྒྱལ→ཕྱི་རྒྱལ
grammar-bo-081 SPLIT gold རྒྱལ་ཏུ→རྒྱལ་དུ into ཕྱིརྒྱལ→ཕྱི་རྒྱལ + ཏུ→དུ
grammar-bo-085 SPLIT gold དགོན་པ་དུ→དགོན་པར into པ→པར + དུ་ཡོང་གི→ཕེབས་ཀྱི
grammar-bo-085 MERGED དགོན་པ་དུ→དགོན་པར + ཡོང་གི→ཕེབས་ཀྱི into དུ་ཡོང་གི→ཕེབས་ཀྱི
grammar-bo-087 DIFFERENT FIX gold ཚེ་རིང་ཁ་སང→ཚེ་རིང་གིས་ཁ་སང  ours རིང→རིང་གིས
grammar-bo-123 DIFFERENT FIX gold ཚེ་རིང་ཞོགས→ཚེ་རིང་གིས་ཞོགས  ours རིང→རིང་གིས
grammar-bo-155 MERGED སློབ་གྲ་→སློབ་གྲྭ་ + གྲྭ་ཏུ→གྲྭར into གྲ་ཏུ→གྲྭར
grammar-bo-155 MERGED སློབ་གྲ་→སློབ་གྲྭ་ + གྲྭ་ཏུ→གྲྭར into གྲ་ཏུ→གྲྭར
grammar-bo-167 DIFFERENT FIX gold བཀྲ་ཤིས་ང་ལ→བཀྲ་ཤིས་ཀྱིས་ང་ལ  ours ཤིས→ཤིས་ཀྱིས
grammar-bo-212 DIFFERENT FIX gold དོན་གྲུབ་སློབ→དོན་གྲུབ་ཀྱིས་སློབ  ours གྲུབ→གྲུབ་ཀྱིས
grammar-bo-276 DIFFERENT FIX gold འགོ་ཁྲིད་ལས→འགོ་ཁྲིད་ཀྱིས་ལས  ours ཁྲིད→ཁྲིད་ཀྱིས
grammar-bo-278 TYPE gold honorific_mismatch ours word_choice (ཁང་པར→གཟིམ་ཤག་ཏུ)
grammar-bo-289 TYPE gold missing_tsheg ours shad_tsheg (བུལགས→བུ་ལགས)
grammar-bo-295 TYPE gold honorific_mismatch ours word_choice (ཁང་པར→གཟིམ་ཤག་ཏུ)
grammar-bo-298 DIFFERENT FIX gold འགོ་ཁྲིད་ང→འགོ་ཁྲིད་ཀྱིས་ང  ours ཁྲིད→ཁྲིད་ཀྱིས
grammar-bo-298 DIFFERENT FIX gold ཁོང་ལོ→ཁོང་གིས་ལོ  ours ཁོང→ཁོང་གིས
grammar-bo-309 TYPE gold genitive_allomorph ours spelling (དེ་གྱི→དེའི)
grammar-bo-315 DIFFERENT FIX gold རྒན་ལགས་ང→རྒན་ལགས་ཀྱིས་ང  ours ལགས→ལགས་ཀྱིས
grammar-bo-315 DIFFERENT FIX gold ཁོང་མི→ཁོང་གིས་མི  ours ཁོང→ཁོང་གིས
grammar-bo-331 DIFFERENT FIX gold ཁོང་ང→ཁོང་གིས་ང  ours ཁོང→ཁོང་གིས
grammar-bo-332 DIFFERENT FIX gold ཁོང་ང→ཁོང་གིས་ང  ours ཁོང→ཁོང་གིས
grammar-bo-335 DIFFERENT FIX gold རྒན་ལགས་ང→རྒན་ལགས་ཀྱིས་ང  ours ལགས→ལགས་ཀྱིས
grammar-bo-338 DIFFERENT FIX gold སྲི་ཞུ་ཁང་ཁ→སྲི་ཞུ་ཁང་གིས་ཁ  ours ཁང→ཁང་གིས
grammar-bo-351 TYPE gold honorific_mismatch ours word_choice (ཁང་པར→གཟིམ་ཤག་ཏུ)
grammar-bo-359 TYPE gold missing_ergative ours spelling (ང→ཀྱིས་ང)
grammar-bo-381 DIFFERENT FIX gold བདེ་སྐྱིད་དངུལ→བདེ་སྐྱིད་ཀྱིས་དངུལ  ours སྐྱིད→སྐྱིད་ཀྱིས
grammar-bo-388 TYPE gold honorific_mismatch ours spelling (ཚེ→སྐུ་ཚེ)
grammar-bo-400 DIFFERENT FIX gold སྡེ་ཚན་ཚོང→སྡེ་ཚན་གྱིས་ཚོང  ours ཚན→ཚན་གྱིས
grammar-bo-400 DIFFERENT FIX gold སྒྲོལ་དཀར་དྲ→སྒྲོལ་དཀར་གྱིས་དྲ  ours དཀར→དཀར་གྱིས
grammar-bo-408 TYPE gold missing_ergative ours spelling (སྤྲང→གིས་སྤྲང)
grammar-bo-416 DIFFERENT FIX gold ཁོང་ཐོག→ཁོང་གིས་ཐོག  ours ཁོང→ཁོང་གིས
grammar-bo-417 DIFFERENT FIX gold ཁྱེད་རང་ང→ཁྱེད་རང་གིས་ང  ours རང→རང་གིས
grammar-bo-436 TYPE gold honorific_mismatch ours connective_allomorph (ཅིང→གནང་ཞིང)
grammar-bo-437 TYPE gold missing_ergative ours spelling (སྔོན→གིས་སྔོན)
grammar-bo-441 DIFFERENT FIX gold ཁོང་ང→ཁོང་གིས་ང  ours ཁོང→ཁོང་གིས
grammar-bo-443 TYPE gold missing_tsheg ours shad_tsheg (འཁྲུསྟངས→འཁྲུ་སྟངས)
grammar-bo-455 TYPE gold missing_tsheg ours shad_tsheg (གཏོངསྟངས→གཏོང་སྟངས)
grammar-bo-457 DIFFERENT FIX gold ལས་ཁུངས་ལོ→ལས་ཁུངས་ཀྱིས་ལོ  ours ཁུངས→ཁུངས་ཀྱིས
grammar-bo-457 TYPE gold honorific_mismatch ours word_choice (ཀྱི→གནང་གི)
grammar-bo-467 DIFFERENT FIX gold ཚེ་རིང་ལས→ཚེ་རིང་གིས་ལས  ours རིང→རིང་གིས
grammar-bo-477 TYPE gold missing_ergative ours spelling (སློབ→ཀྱིས་སློབ)
grammar-bo-485 DIFFERENT FIX gold འགོ་ཁྲིད་ཁོང→འགོ་ཁྲིད་ཀྱིས་ཁོང  ours ཁྲིད→ཁྲིད་ཀྱིས
grammar-bo-488 DIFFERENT FIX gold ཁྱེད་རང་བཏང→ཁྱེད་རང་གིས་བཏང  ours རང→རང་གིས
grammar-bo-489 DIFFERENT FIX gold ལས་ཁུངས་བཤད→ལས་ཁུངས་ཀྱིས་བཤད  ours ཁུངས→ཁུངས་ཀྱིས
grammar-bo-498 DIFFERENT FIX gold ཁྱེད་རང་བསྐུར→ཁྱེད་རང་གིས་བསྐུར  ours རང→རང་གིས
grammar-bo-509 DIFFERENT FIX gold བསོད་ནམས་གླུ→བསོད་ནམས་ཀྱིས་གླུ  ours ནམས→ནམས་ཀྱིས
grammar-bo-512 DIFFERENT FIX gold ཁྱེད་རང་ལོ→ཁྱེད་རང་གིས་ལོ  ours རང→རང་གིས
grammar-bo-531 DIFFERENT FIX gold ཞེས་རྫོང་འབོད་སྐུལ→ཞེས་རྫོང་གིས་འབོད་སྐུལ  ours རྫོང→རྫོང་གིས
grammar-bo-532 DIFFERENT FIX gold ར་ལུག་མ་ཟ་བའི→ར་ལུག་གིས་མ་ཟ་བའི  ours ལུག→ལུག་གིས
grammar-bo-535 DIFFERENT FIX gold ལས་ཁུངས་བདུན་ཕྲག→ལས་ཁུངས་ཀྱིས་བདུན་ཕྲག  ours ཁུངས→ཁུངས་ཀྱིས
grammar-bo-544 TYPE gold ladon_allomorph ours spelling (དུ→ཏུ)
grammar-bo-549 SPLIT gold བོད་གྱི་སྐད→བོད་ཀྱི་སྐད into གྱི→ཀྱི + སྐདཡིག→སྐད་ཡིག
grammar-bo-549 MERGED བོད་གྱི་སྐད→བོད་ཀྱི་སྐད + སྐདཡིག་ནི→སྐད་ཡིག་ནི into སྐདཡིག→སྐད་ཡིག
grammar-bo-550 TYPE gold spelling ours missing_ergative (གཤི→གཤིས)
grammar-bo-565 TYPE gold final_particle ours spelling (དམ→ནམ)
grammar-bo-565 TYPE gold missing_ergative ours spelling (ཞིང→ཀྱིས་ཞིང)
grammar-bo-577 DIFFERENT FIX gold ལས་བྱེད་པ་གསུམ་ཉིན་ལྟར→ལས་བྱེད་པ་གསུམ་གྱིས་ཉིན་ལྟར  ours གསུམ→གསུམ་གྱིས
grammar-bo-587 TYPE gold missing_tsheg ours shad_tsheg (ཕྱགའཚལ→ཕྱག་འཚལ)
grammar-bo-589 DIFFERENT FIX gold ཨ་ཕ་ལགས་ཆང་གསར་པ→ཨ་ཕ་ལགས་ཀྱིས་ཆང་གསར་པ  ours ལགས→ལགས་ཀྱིས
grammar-bo-590 TYPE gold missing_ergative ours spelling (གཤམ→གིས་གཤམ)
grammar-bo-596 DIFFERENT FIX gold ཚེ་རིང་གཉིས་ཁ་དོག→ཚེ་རིང་གཉིས་ཀྱིས་ཁ་དོག  ours གཉིས→གཉིས་ཀྱིས
grammar-bo-598 TYPE gold missing_tsheg ours shad_tsheg (ཀྱིསཁེངས→ཀྱིས་ཁེངས)
grammar-bo-600 TYPE gold genitive_allomorph ours word_choice (ཀྱི→གི)
grammar-bo-604 DIFFERENT FIX gold ཁ་ཤས་ཤོ་རྒྱག→ཁ་ཤས་ཀྱིས་ཤོ་རྒྱག  ours ཤས→ཤས་ཀྱིས
grammar-bo-610 DIFFERENT FIX gold ཉན་མཁན་ཞིག་ཁ་པར→ཉན་མཁན་ཞིག་གིས་ཁ་པར  ours ཞིག→ཞིག་གིས
grammar-bo-615 DIFFERENT FIX gold ཁོང་ང་ཚོར་སྤོ་ལོ→ཁོང་གིས་ང་ཚོར་སྤོ་ལོ  ours ཁོང→ཁོང་གིས
grammar-bo-633 TYPE gold missing_tsheg ours shad_tsheg (ཟདགོས→ཟ་དགོས)
grammar-bo-638 TYPE gold honorific_mismatch ours word_choice (ཁང་པའི→གཟིམ་ཤག་གི)
grammar-bo-647 TYPE gold spelling ours missing_ergative (ཤི→ཤིས)
grammar-bo-665 TYPE gold honorific_mismatch ours word_choice (ཁང་པའི→གཟིམ་ཤག་གི)
grammar-bo-667 DIFFERENT FIX gold ཁོང་ང་ཚོར་གླུ་གཞས→ཁོང་གིས་ང་ཚོར་གླུ་གཞས  ours ཁོང→ཁོང་གིས
grammar-bo-688 TYPE gold spelling ours missing_ergative (ཤི→ཤིས)
grammar-bo-711 DIFFERENT FIX gold ཉིན་གུང་ཚེ་རིང་ཁ་ལག་ཁང→ཉིན་གུང་ཚེ་རིང་གིས་ཁ་ལག་ཁང  ours རིང→རིང་གིས
grammar-bo-716 TYPE gold missing_tsheg ours shad_tsheg (བརྗེདརོགས→བརྗེད་རོགས)
grammar-bo-718 TYPE gold connective_allomorph ours spelling (ཞིང→ཅིང)
```

## Cases the reviewer changed (what the engine reports for the new expected)
```
grammar-bo-141  (reviewer changed expected; old errors no longer apply)
   input    སློབ་ཕྲུག་ཚང་མ་ལས་འགན་བྲིས་ཚར་སོང་།
   expected སློབ་ཕྲུག་ཚང་མས་ལས་འགན་བྱས་ཚར་སོང་།
   engine   [missing_ergative] མ→མས | The doer of a completed action takes the ergative here: write མས.
            [spelling] བྲིས→བྱས | བྱས is the correct spelling.
grammar-bo-145  (reviewer changed expected; old errors no longer apply)
   input    ང་ཞོགས་པ་སློབགྲྭར་འགྲོ་གི་ཡིན།
   expected ང་ཞོགས་པ་སློབ་གྲྭར་འགྲོ་ཡི་ཡིན།
   engine   [missing_tsheg] སློབགྲྭར→སློབ་གྲྭར | A tsheg (་) is needed between the syllables of སློབ་གྲྭར.
            [spelling] གི→ཡི | ཡི is the correct spelling.
grammar-bo-225  (reviewer changed expected; old errors no longer apply)
   input    རྨོ་ལགས་ཁ་སང་ནས་སྐུ་གཟུགས་བདེ་པོ་མེད། ཁོང་གཟིམས་ས་ནས་བཞེངས་མ་ཐུབ་པར་ཉིན་གཉིས་སོང་། ཨ་མ་ཁོང་ལ་ཐུག་པ་དྲོན་མོ་བཟོས་ནས་དྲངས་སོང་། སང་ཉིན་ང་ཚོས་ཁོང་སྨནཁང་དུ་གདན་འདྲེན་ཞུ་རྒྱུ་ཡིན།
   expected རྨོ་ལགས་ཁ་སང་ནས་སྐུ་གཟུགས་བདེ་པོ་མེད། ཁོང་གཟིམས་ས་ནས་བཞེངས་མ་ཐུབ་པར་ཉིན་གཉིས་སོང་། ཨ་མས་ཁོང་ལ་ཐུག་པ་དྲོན་མོ་བཟོས་ནས་དྲངས་སོང་། སང་ཉིན་ང་ཚོས་ཁོང་སྨན་ཁང་དུ་འཁྲིད་ཞུ་རྒྱུ་ཡིན།
   engine   [missing_ergative] མ→མས | The doer of a completed action takes the ergative here: write མས.
            [missing_tsheg] སྨནཁང→སྨན་ཁང | A tsheg (་) is needed between the syllables of སྨན་ཁང.
            [word_choice] དུ་གདན→དུ | Suggested wording: དུ.
            [spelling] འདྲེན→འཁྲིད | འཁྲིད is the correct spelling.
grammar-bo-321  (reviewer changed expected; old errors no longer apply)
   input    ཤོ་ཏོན་དུསཆེན་སྐབས་ནོར་བུ་གླིང་ཁར་མི་ཁྲི་ཕྲག་མང་པོ་འཛོམས་པ་རེད། ཉིན་དང་པོར་འབྲས་སྤུངས་དགོན་པར་གོས་སྐུ་ཆེན་པོ་ཞིག་ཞལ་ཕྱེ་ཞིང་དེ་རྗེས་ཉིན་བདུནརིང་ལྷ་མོ་གཞུང་མང་པོ་བཞག་སོང་། ཕྱི་རྒྱལ་གྱི་ཡུལ་སྐོར་སྤྲོ་འཆམ་པ་ཚོ་ཀྱང་དུས་ཆེན་འདིར་དགའ་མོས་ཆེན་པོ་བྱས་པ་རེད།
   expected ཞོ་སྟོན་དུས་ཆེན་སྐབས་ནོར་བུ་གླིང་ཁར་མི་ཁྲི་ཕྲག་མང་པོ་འཛོམས་པ་རེད། ཉིན་དང་པོར་འབྲས་སྤུངས་དགོན་པར་གོས་སྐུ་ཆེན་པོ་ཞིག་ཞལ་ཕྱེ་ཞིང་དེ་རྗེས་ཉིན་བདུན་རིང་ལྷ་མོ་གཞུང་མང་པོ་བཞག་སོང་། ཕྱི་རྒྱལ་གྱི་ཡུལ་སྐོར་སྤྲོ་འཆམ་པ་ཚོས་ཀྱང་དུས་ཆེན་འདིར་དགའ་མོས་ཆེན་པོ་བྱས་པ་རེད།
   engine   [spelling] ཤོ→ཞོ | ཞོ is the correct spelling.
            [spelling] ཏོན→སྟོན | སྟོན is the correct spelling.
            [missing_tsheg] དུསཆེན→དུས་ཆེན | A tsheg (་) is needed between the syllables of དུས་ཆེན.
            [missing_tsheg] བདུནརིང→བདུན་རིང | A tsheg (་) is needed between the syllables of བདུན་རིང.
            [missing_ergative] ཚོ→ཚོས | The doer of a completed action takes the ergative here: write ཚོས.
grammar-bo-339  (reviewer changed expected; old errors no longer apply)
   input    ཤོ་ཏོན་སྐབས་ང་ཚོ་གྱི་ཁྱིམ་ཚང་ནོར་བུ་གླིང་ཁར་ལྷ་མོ་ལྟ་བར་ཕྱིན་པ་ཡིན། ཨ་མ་ཞོགས་པ་སྔ་པོ་ནས་ཁ་ལག་གྲ་སྒྲིག་བྱས་ཤིང་ཨ་ཕས་གུར་ཆུང་ཆུང་ཞིག་ཕུབ་སོང་། ང་ཚོ་ལྗོན་ཤིང་གི་འོག་ཏུ་བསྡད་ནས་ཉིན་གང་བོར་ལྷ་མོ་བལྟས་པ་ཡིན།
   expected ཞོ་སྟོན་སྐབས་ང་ཚོའི་ཁྱིམ་ཚང་ནོར་བུ་གླིང་ཁར་ལྷ་མོ་ལྟ་བར་ཕྱིན་པ་ཡིན། ཨ་མས་ཞོགས་པ་སྔ་པོ་ནས་ཁ་ལག་གྲ་སྒྲིག་བྱས་ཤིང་ཨ་ཕས་གུར་ཆུང་ཆུང་ཞིག་ཕུབ་སོང་། ང་ཚོས་ལྗོན་ཤིང་གི་འོག་ཏུ་བསྡད་ནས་ཉིན་གང་བོར་ལྷ་མོ་བལྟས་པ་ཡིན།
   engine   [spelling] ཤོ→ཞོ | ཞོ is the correct spelling.
            [spelling] ཏོན→སྟོན | སྟོན is the correct spelling.
            [genitive_allomorph] ཚོ་གྱི→ཚོའི | After a syllable ending in a vowel (or འ) the genitive is འི joined to the syllable (ཚོའི), not a separate གྱི.
            [missing_ergative] མ→མས | The doer of a completed action takes the ergative here: write མས.
            [missing_ergative] ཚོ→ཚོས | The doer of a completed action takes the ergative here: write ཚོས.
grammar-bo-375  (reviewer changed expected; old errors no longer apply)
   input    བོད་ཀྱི་ལོ་གསར་གི་ཁ་ཟས་གཙོ་བོ་ནི་དེར་ཀ་དང་ཁབ་སེ་དང་གུ་ཐུག་རེད། ལོ་གསར་གྱི་ཉེར་དགུའི་དགོང་མོ་ཁྱིམ་མི་ཚང་མ་ཀྱིས་གུ་ཐུག་ཟ་ཞིང་ཐུག་པ་གྱི་ནང་གི་བག་ལེབ་ཆུང་ཆུང་ཚོའི་ནང་ནས་རང་གི་སྐལ་བ་ལྟ་གི་རེད། ཁབ་སེ་ནི་ཕྱེ་དང་མར་ལས་བཟོས་པའི་ཁ་ཟས་ཤིག་ཡིན་ཞིང་ཨ་མ་ཚོ་གིས་ལོ་གསར་གྱི་སྔོན་ལ་ཉིན་མང་པོ་རིང་དེ་བཟོ་གི་ཡོད། མགྲོན་པོ་སླེབས་དུས་ཐོག་མར་དེར་ཀ་དང་ཆང་ཕུད་དྲངས་ནས་བཀྲཤིས་བདེ་ལེགས་ཞུ་གི་རེད།
   expected བོད་ཀྱི་ལོ་གསར་གྱི་ཁ་ཟས་གཙོ་བོ་ནི་དེར་ཀ་དང་ཁབ་སེ་དང་གུ་ཐུག་རེད། ལོ་གསར་གྱི་ཉེར་དགུའི་དགོང་མོ་ཁྱིམ་མི་ཚང་མས་གུ་ཐུག་ཟ་ཞིང་ཐུག་པའི་ནང་གི་བག་ལེབ་ཆུང་ཆུང་ཚོའི་ནང་ནས་རང་གི་སྐལ་བ་ལྟ་གི་རེད། ཁབ་སེ་ནི་ཕྱེ་དང་མར་ལས་བཟོས་པའི་ཁ་ཟས་ཤིག་ཡིན་ཞིང་ཨ་མ་ཚོས་ལོ་གསར་གྱི་སྔོན་ལ་ཉིན་མང་པོ་རིང་དེ་བཟོ་གི་ཡོད། མགྲོན་པོ་སླེབས་དུས་ཐོག་མར་སྡེར་ཀ་དང་ཆང་ཕུད་དྲངས་ནས་བཀྲ་ཤིས་བདེ་ལེགས་ཞུ་གི་རེད།
   engine   [genitive_allomorph] གི→གྱི | After a final ར the genitive particle is གྱི, not གི.
            [ergative_allomorph] མ་ཀྱིས→མས | After a syllable ending in a vowel (or འ) the ergative is ས joined to the syllable (མས), not a separate ཀྱིས.
            [genitive_allomorph] པ་གྱི→པའི | After a syllable ending in a vowel (or འ) the genitive is འི joined to the syllable (པའི), not a separate གྱི.
            [ergative_allomorph] ཚོ་གིས→ཚོས | After a syllable ending in a vowel (or འ) the ergative is ས joined to the syllable (ཚོས), not a separate གིས.
            [spelling] དེར→སྡེར | སྡེར is the correct spelling.
            [missing_tsheg] བཀྲཤིས→བཀྲ་ཤིས | A tsheg (་) is needed between the syllables of བཀྲ་ཤིས.
grammar-bo-413  (reviewer changed expected; old errors no longer apply)
   input    ལོ་གསར་ཀྱི་ཉིན་དང་པོར་བོད་མི་ཚོ་སྔ་པོ་ལངས་ནས་ཆུ་གསར་ལེན་ཏུ་འགྲོ་གི་རེད། དེ་ནས་ཁྱིམ་མི་ཚང་མ་མཆོད་ཁང་དུ་འཛོམས་ནས་མརམེ་འབུལ་ཞིང་ཕན་ཚུན་ལ་བཀྲ་ཤིས་བདེ་ལེགས་ཞུ་གི་ཡོད། ཨ་མ་ཚོས་དེར་ཀ་དང་ཆང་ཕུད་འདྲེན་ཞིང་ཕྲུ་གུ་ཚོས་གོས་གསར་པ་གྱོན་ནས་སྤོ་ལགས་དང་རྨོ་ལགས་ལ་ཕྱགའཚལ་གྱི་རེད། ཉིན་གཉིས་པ་ནས་མི་ཚོ་གཉེན་ཉེ་དང་གྲོགས་པོ་ཚོའི་ཁྱིམ་དུ་འཚམས་འདྲི་ལ་འགྲོ་ཤིང་ཁྱིམ་རེ་རེར་ཇ་དང་ཆང་འཐུང་གི་ཡོད།
   expected ལོ་གསར་གྱི་ཉིན་དང་པོར་བོད་མི་ཚོ་སྔ་པོ་ལངས་ནས་ཆུ་གསར་ལེན་དུ་འགྲོ་གི་རེད། དེ་ནས་ཁྱིམ་མི་ཚང་མ་མཆོད་ཁང་དུ་འཛོམས་ནས་མར་མེ་འབུལ་ཞིང་ཕན་ཚུན་ལ་བཀྲ་ཤིས་བདེ་ལེགས་ཞུ་གི་ཡོད། ཨ་མ་ཚོས་སྡེར་ཀ་དང་ཆང་ཕུད་འདྲེན་ཞིང་ཕྲུ་གུ་ཚོས་གོས་གསར་པ་གྱོན་ནས་སྤོ་ལགས་དང་རྨོ་ལགས་ལ་ཕྱག་འཚལ་གྱི་རེད། ཉིན་གཉིས་པ་ནས་མི་ཚོ་གཉེན་ཉེ་དང་གྲོགས་པོ་ཚོའི་ཁྱིམ་དུ་འཚམས་འདྲི་ལ་འགྲོ་ཞིང་ཁྱིམ་རེ་རེར་ཇ་དང་ཆང་འཐུང་གི་ཡོད།
   engine   [genitive_allomorph] ཀྱི→གྱི | After a final ར the genitive particle is གྱི, not ཀྱི.
            [ladon_allomorph] ཏུ→དུ | After a final ན the la-don is དུ, not ཏུ.
            [missing_tsheg] མརམེ→མར་མེ | A tsheg (་) is needed between the syllables of མར་མེ.
            [spelling] དེར→སྡེར | སྡེར is the correct spelling.
            [missing_tsheg] ཕྱགའཚལ→ཕྱག་འཚལ | A tsheg (་) is needed between the syllables of ཕྱག་འཚལ.
            [connective_allomorph] ཤིང→ཞིང | After a syllable ending in a vowel (or འ) the connective is ཞིང, not ཤིང.
```