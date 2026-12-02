# Tibetan ground-truth check

File: C:\@work_file\@Kharag_Edition\Yigly_Checker\yigly-checker\.claude\worktrees\tib-review2\benchmark\data\grammar\bo.jsonl  (734 cases; 0 with an expected the reviewer changed, listed at the end)
The model's answer is the ground-truth fix, so this measures only our code. Run 2026-12-02T13:41:22.277Z.

## Whole text
| Check | Result |
|---|---|
| Detected as Tibetan (language: auto, as Android sends) | 734 / 734 |
| Final corrected text equals the ground truth (rules did not change it) | 734 / 734 |
| … of which only after accepting the optional-ergative card (CASE-25) | 13 |
| Every offset points at the original text | 734 / 734 |
| Web: applying each suggestion in order gives the ground truth | 734 / 734 |
| Web: applying in reverse order gives the ground truth | 734 / 734 |
| Android: "Accept all" gives the ground truth | 734 / 734 |
| Android: accepting one by one gives the ground truth | 734 / 734 |
| Already-correct texts with any correction shown | 0 |
| Inputs not in Unicode NFC (offset risk) | 0 |

## Error by error (2005 gold errors in cases whose errors are current)
| Check | Result |
|---|---|
| One correction for exactly one gold error | 1979 (98.7%) |
| ...and the same change (wrong → right) | 1940 (96.8%) |
| ...same type (spelling / grammar / punctuation / honorific) | 1957 (97.6%) |
| ...same detailed kind (e.g. genitive_allomorph) | 1946 (97.1%) |
| ...word-for-word the same reason | 833 (41.5%) |
| Two gold errors shown as one correction | 6 |
| One gold error shown as two corrections | 6 |
| Gold error with no correction | 14 |
| Correction with no gold error | 0 |

## By kind of mistake
| Kind | Gold errors | One-to-one | Same kind named |
|---|---|---|---|
| genitive_allomorph | 317 | 99.4% | 99.1% |
| ergative_allomorph | 304 | 100.0% | 100.0% |
| ladon_allomorph | 249 | 98.8% | 97.2% |
| missing_tsheg | 238 | 99.2% | 96.2% |
| honorific_mismatch | 224 | 99.1% | 94.6% |
| missing_ergative | 189 | 92.1% | 88.9% |
| shad_tsheg | 123 | 99.2% | 99.2% |
| concessive_allomorph | 101 | 100.0% | 100.0% |
| connective_allomorph | 96 | 100.0% | 100.0% |
| spelling | 90 | 98.9% | 94.4% |
| final_particle | 74 | 100.0% | 98.6% |

## Every difference
```
grammar-bo-010 SPLIT gold ང་ཁོ→ངས་ཁོ into ང→ངས + ཁོ་ཀྱི→ཁོའི
grammar-bo-010 MERGED ང་ཁོ→ངས་ཁོ + ཁོ་ཀྱི→ཁོའི into ཁོ་ཀྱི→ཁོའི
grammar-bo-049 SPLIT gold ལངས་སོང→བཞེངས་སོང into ལངས→བཞེངས + སོང→སོང་།
grammar-bo-049 SPLIT gold བཞེངས་སོང→བཞེངས་སོང་། into ལངས→བཞེངས + སོང→སོང་།
grammar-bo-050 TYPE gold honorific_mismatch ours honorific_mixed (ཟ་གི→བཞེས་ཀྱི)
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
grammar-bo-224 TYPE gold final_particle ours spelling (མོ→བོ)
grammar-bo-224 TYPE gold ladon_allomorph ours spelling (མོ་དུ→མོར)
grammar-bo-225 TYPE gold spelling ours word_choice (དུ་གདན→དུ)
grammar-bo-273 TYPE gold honorific_mismatch ours word_choice (སྦྱོང→གནང)
grammar-bo-276 DIFFERENT FIX gold འགོ་ཁྲིད་ལས→འགོ་ཁྲིད་ཀྱིས་ལས  ours ཁྲིད→ཁྲིད་ཀྱིས
grammar-bo-289 TYPE gold missing_tsheg ours shad_tsheg (བུལགས→བུ་ལགས)
grammar-bo-298 DIFFERENT FIX gold འགོ་ཁྲིད་ང→འགོ་ཁྲིད་ཀྱིས་ང  ours ཁྲིད→ཁྲིད་ཀྱིས
grammar-bo-298 DIFFERENT FIX gold ཁོང་ལོ→ཁོང་གིས་ལོ  ours ཁོང→ཁོང་གིས
grammar-bo-315 DIFFERENT FIX gold རྒན་ལགས་ང→རྒན་ལགས་ཀྱིས་ང  ours ལགས→ལགས་ཀྱིས
grammar-bo-315 DIFFERENT FIX gold ཁོང་མི→ཁོང་གིས་མི  ours ཁོང→ཁོང་གིས
grammar-bo-331 DIFFERENT FIX gold ཁོང་ང→ཁོང་གིས་ང  ours ཁོང→ཁོང་གིས
grammar-bo-332 DIFFERENT FIX gold ཁོང་ང→ཁོང་གིས་ང  ours ཁོང→ཁོང་གིས
grammar-bo-335 DIFFERENT FIX gold རྒན་ལགས་ང→རྒན་ལགས་ཀྱིས་ང  ours ལགས→ལགས་ཀྱིས
grammar-bo-338 DIFFERENT FIX gold སྲི་ཞུ་ཁང་ཁ→སྲི་ཞུ་ཁང་གིས་ཁ  ours ཁང→ཁང་གིས
grammar-bo-359 TYPE gold missing_ergative ours spelling (ང→ཀྱིས་ང)
grammar-bo-377 TYPE gold honorific_mismatch ours honorific_mixed (ལས་ཀ→ཕྱག་ལས)
grammar-bo-381 DIFFERENT FIX gold བདེ་སྐྱིད་དངུལ→བདེ་སྐྱིད་ཀྱིས་དངུལ  ours སྐྱིད→སྐྱིད་ཀྱིས
grammar-bo-400 DIFFERENT FIX gold སྡེ་ཚན་ཚོང→སྡེ་ཚན་གྱིས་ཚོང  ours ཚན→ཚན་གྱིས
grammar-bo-400 DIFFERENT FIX gold སྒྲོལ་དཀར་དྲ→སྒྲོལ་དཀར་གྱིས་དྲ  ours དཀར→དཀར་གྱིས
grammar-bo-408 TYPE gold missing_ergative ours spelling (སྤྲང→གིས་སྤྲང)
grammar-bo-411 TYPE gold honorific_mismatch ours word_choice (ལྟད→གཟིགས)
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
grammar-bo-500 TYPE gold honorific_mismatch ours honorific_mixed (ལས་ཀ→ཕྱག་ལས)
grammar-bo-509 DIFFERENT FIX gold བསོད་ནམས་གླུ→བསོད་ནམས་ཀྱིས་གླུ  ours ནམས→ནམས་ཀྱིས
grammar-bo-512 DIFFERENT FIX gold ཁྱེད་རང་ལོ→ཁྱེད་རང་གིས་ལོ  ours རང→རང་གིས
grammar-bo-522 MISSED gold མི་ཚང་མ་ཚ་བོ་དེར→མི་ཚང་མས་ཚ་བོ་དེར
grammar-bo-531 DIFFERENT FIX gold ཞེས་རྫོང་འབོད་སྐུལ→ཞེས་རྫོང་གིས་འབོད་སྐུལ  ours རྫོང→རྫོང་གིས
grammar-bo-532 DIFFERENT FIX gold ར་ལུག་མ་ཟ་བའི→ར་ལུག་གིས་མ་ཟ་བའི  ours ལུག→ལུག་གིས
grammar-bo-535 DIFFERENT FIX gold ལས་ཁུངས་བདུན་ཕྲག→ལས་ཁུངས་ཀྱིས་བདུན་ཕྲག  ours ཁུངས→ཁུངས་ཀྱིས
grammar-bo-538 MISSED gold ང་ཚོ་ཆུ་ལ་དོ་སྣང→ང་ཚོས་ཆུ་ལ་དོ་སྣང
grammar-bo-546 MISSED gold ཟ་ཁང་དེ་དགོང་མོ→ཟ་ཁང་དེས་དགོང་མོ
grammar-bo-548 MISSED gold གྲོགས་པོ་ཚོ་རོགས་པ→གྲོགས་པོ་ཚོས་རོགས་པ
grammar-bo-549 SPLIT gold བོད་གྱི་སྐད→བོད་ཀྱི་སྐད into གྱི→ཀྱི + སྐདཡིག→སྐད་ཡིག
grammar-bo-549 MERGED བོད་གྱི་སྐད→བོད་ཀྱི་སྐད + སྐདཡིག་ནི→སྐད་ཡིག་ནི into སྐདཡིག→སྐད་ཡིག
grammar-bo-550 TYPE gold spelling ours missing_ergative (གཤི→གཤིས)
grammar-bo-551 MISSED gold ཉེན་རྟོག་པ་ཚོ་གཞུང→ཉེན་རྟོག་པ་ཚོས་གཞུང
grammar-bo-565 TYPE gold missing_ergative ours spelling (ཞིང→ཀྱིས་ཞིང)
grammar-bo-567 TYPE gold ladon_allomorph ours spelling (མོ་དུ→མོར)
grammar-bo-577 DIFFERENT FIX gold ལས་བྱེད་པ་གསུམ་ཉིན་ལྟར→ལས་བྱེད་པ་གསུམ་གྱིས་ཉིན་ལྟར  ours གསུམ→གསུམ་གྱིས
grammar-bo-587 TYPE gold missing_tsheg ours shad_tsheg (ཕྱགའཚལ→ཕྱག་འཚལ)
grammar-bo-587 MISSED gold ད་ལྟ་ང་རྐུ་མ་མི་བྱེད→ད་ལྟ་ངས་རྐུ་མ་མི་བྱེད
grammar-bo-589 DIFFERENT FIX gold ཨ་ཕ་ལགས་ཆང་གསར་པ→ཨ་ཕ་ལགས་ཀྱིས་ཆང་གསར་པ  ours ལགས→ལགས་ཀྱིས
grammar-bo-590 TYPE gold missing_ergative ours spelling (གཤམ→གིས་གཤམ)
grammar-bo-596 DIFFERENT FIX gold ཚེ་རིང་གཉིས་ཁ་དོག→ཚེ་རིང་གཉིས་ཀྱིས་ཁ་དོག  ours གཉིས→གཉིས་ཀྱིས
grammar-bo-597 MISSED gold ཁོ་མོ་བཟོ་པ་གསར་པ→ཁོ་མོས་བཟོ་པ་གསར་པ
grammar-bo-598 TYPE gold ladon_allomorph ours spelling (མོ་དུ→མོར)
grammar-bo-598 TYPE gold missing_tsheg ours shad_tsheg (ཀྱིསཁེངས→ཀྱིས་ཁེངས)
grammar-bo-600 TYPE gold genitive_allomorph ours word_choice (ཀྱི→གི)
grammar-bo-604 DIFFERENT FIX gold ཁ་ཤས་ཤོ་རྒྱག→ཁ་ཤས་ཀྱིས་ཤོ་རྒྱག  ours ཤས→ཤས་ཀྱིས
grammar-bo-610 DIFFERENT FIX gold ཉན་མཁན་ཞིག་ཁ་པར→ཉན་མཁན་ཞིག་གིས་ཁ་པར  ours ཞིག→ཞིག་གིས
grammar-bo-611 TYPE gold ladon_allomorph ours spelling (མོ་དུ→མོར)
grammar-bo-612 TYPE gold honorific_mismatch ours word_choice (ན→སྐུ་བསྙུང)
grammar-bo-615 MISSED gold ཁོང་ང་ཚོར་སྤོ་ལོ→ཁོང་གིས་ང་ཚོར་སྤོ་ལོ
grammar-bo-633 TYPE gold missing_tsheg ours shad_tsheg (ཟདགོས→ཟ་དགོས)
grammar-bo-647 TYPE gold spelling ours missing_ergative (ཤི→ཤིས)
grammar-bo-661 MISSED gold མི་ཚང་མ་མོ་ལ→མི་ཚང་མས་མོ་ལ
grammar-bo-665 TYPE gold honorific_mismatch ours word_choice (ཁང་པའི→གཟིམ་ཤག་གི)
grammar-bo-666 MISSED gold ལྷ་མོ་ཁོ་མོའི་གྲོགས་མོ→ལྷ་མོས་ཁོ་མོའི་གྲོགས་མོ
grammar-bo-667 DIFFERENT FIX gold ཁོང་ང་ཚོར་གླུ་གཞས→ཁོང་གིས་ང་ཚོར་གླུ་གཞས  ours ཁོང→ཁོང་གིས
grammar-bo-671 MISSED gold ཚོང་པ་ཚོ་ཁོང་ངོ་ཤེས→ཚོང་པ་ཚོས་ཁོང་ངོ་ཤེས
grammar-bo-688 TYPE gold spelling ours missing_ergative (ཤི→ཤིས)
grammar-bo-689 MISSED gold ང་ཁྱོད་ལ་དབྱིན་ཇིའི→ངས་ཁྱོད་ལ་དབྱིན་ཇིའི
grammar-bo-689 MISSED gold ང་ཨ་མ་ལགས་ལ་ཟླ་བ→ངས་ཨ་མ་ལགས་ལ་ཟླ་བ
grammar-bo-711 DIFFERENT FIX gold ཉིན་གུང་ཚེ་རིང་ཁ་ལག་ཁང→ཉིན་གུང་ཚེ་རིང་གིས་ཁ་ལག་ཁང  ours རིང→རིང་གིས
grammar-bo-716 TYPE gold missing_tsheg ours shad_tsheg (བརྗེདརོགས→བརྗེད་རོགས)
grammar-bo-718 MISSED gold ད་ནས་བཟུང་ང་ཁ་པར→ད་ནས་བཟུང་ངས་ཁ་པར
grammar-bo-721 TYPE gold honorific_mismatch ours honorific_mixed (ཟ་གི→བཞེས་ཀྱི)
```

## Cases the reviewer changed (what the engine reports for the new expected)
```
```