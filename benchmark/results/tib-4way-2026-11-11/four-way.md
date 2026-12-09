# Tibetan grammar four ways (tib-4way-2026-11-11)

Cases: 734 reviewed + 571 draft (draft cases are not yet checked by a native speaker).
"Found" = share of the planted errors fixed. "+ flagged" adds errors the rules point at as a possible issue without changing the text.
"Exact" = the whole answer equals the answer key. "Harm" = already-correct texts that came back changed. "Precision" = share of the edits that were needed. Failed model answers count as nothing fixed.

## deepseek/deepseek-v4.1-flash-1017 — reviewed (734 cases)

| Setup | Found | Found + flagged | Exact | Precision | Harm (of 67 correct texts) | Flags on correct texts | Failed answers |
|---|---|---|---|---|---|---|---|
| Rules only | 79.9% | 91.1% | 60.6% | 94.6% | 0 | 1 | 0 |
| AI only | 65% | 65% | 40.1% | 89.1% | 7 | 0 | 1 |
| AI, then rules | 86% | 91.8% | 65.4% | 94.6% | 7 | 1 | 1 |
| Rules, then AI | 86.7% | 86.7% | 66.8% | 95.3% | 9 | 0 | 0 |
| Rules, then AI, then rules | 86.8% | 93.1% | 66.8% | 95.3% | 9 | 1 | 0 |

| Kind of mistake | Errors | Rules only | AI only | AI, then rules | Rules, then AI | Rules, then AI, then rules |
|---|---|---|---|---|---|---|
| genitive_allomorph | 317 | 99.4% | 88.6% | 98.4% | 99.1% | 99.1% |
| ergative_allomorph | 304 | 100.0% | 93.4% | 97.0% | 97.7% | 97.7% |
| ladon_allomorph | 249 | 99.2% (+0.8% flagged) | 65.1% | 94.8% (+0.8% flagged) | 98.4% | 98.4% (+0.4% flagged) |
| missing_tsheg | 238 | 95.0% (+2.5% flagged) | 93.7% | 96.2% (+0.4% flagged) | 97.1% | 97.1% (+0.4% flagged) |
| honorific_mismatch | 224 | 33.9% (+47.8% flagged) | 15.6% | 38.8% (+37.1% flagged) | 39.7% | 40.2% (+41.1% flagged) |
| missing_ergative | 189 | 3.7% (+37.6% flagged) | 62.4% | 63.0% (+6.9% flagged) | 62.4% | 62.4% (+7.4% flagged) |
| shad_tsheg | 123 | 71.5% (+28.5% flagged) | 85.4% | 86.2% (+13.0% flagged) | 85.4% | 85.4% (+13.8% flagged) |
| concessive_allomorph | 101 | 100.0% | 25.7% | 100.0% | 99.0% | 99.0% |
| connective_allomorph | 96 | 100.0% | 17.7% | 100.0% | 100.0% | 100.0% |
| spelling | 90 | 76.7% (+4.4% flagged) | 50.0% | 82.2% (+1.1% flagged) | 81.1% | 81.1% (+1.1% flagged) |
| final_particle | 74 | 97.3% | 10.8% | 94.6% | 95.9% | 95.9% |

## deepseek/deepseek-v4.1-flash-1017 — draft (571 cases)

| Setup | Found | Found + flagged | Exact | Precision | Harm (of 107 correct texts) | Flags on correct texts | Failed answers |
|---|---|---|---|---|---|---|---|
| Rules only | 65.8% | 95% | 72% | 91.3% | 0 | 1 | 0 |
| AI only | 49.4% | 49.4% | 53.8% | 82.2% | 17 | 0 | 0 |
| AI, then rules | 70.4% | 86.8% | 69.9% | 89.5% | 17 | 3 | 0 |
| Rules, then AI | 72.3% | 72.3% | 70.4% | 90.6% | 14 | 0 | 0 |
| Rules, then AI, then rules | 72.5% | 88.4% | 70.6% | 90.6% | 14 | 3 | 0 |

| Kind of mistake | Errors | Rules only | AI only | AI, then rules | Rules, then AI | Rules, then AI, then rules |
|---|---|---|---|---|---|---|
| genitive_allomorph | 65 | 100.0% | 81.5% | 92.3% | 90.8% | 90.8% |
| ergative_allomorph | 43 | 100.0% | 86.0% | 90.7% | 86.0% | 86.0% |
| verb_tense | 40 | 12.5% (+72.5% flagged) | 7.5% | 10.0% (+55.0% flagged) | 15.0% | 15.0% (+52.5% flagged) |
| ladon_allomorph | 35 | 100.0% | 74.3% | 97.1% | 100.0% | 100.0% |
| honorific_mismatch | 29 | 75.9% (+13.8% flagged) | 13.8% | 72.4% (+6.9% flagged) | 79.3% | 82.8% (+6.9% flagged) |
| verb_connective | 28 | 92.9% (+7.1% flagged) | 10.7% | 82.1% (+7.1% flagged) | 92.9% | 92.9% (+7.1% flagged) |
| connective_allomorph | 22 | 95.5% (+4.5% flagged) | 50.0% | 95.5% | 100.0% | 100.0% |
| concessive_allomorph | 17 | 100.0% | 23.5% | 88.2% | 94.1% | 94.1% |
| ergative_intransitive | 17 | 0.0% (+94.1% flagged) | 11.8% | 11.8% (+76.5% flagged) | 11.8% | 11.8% (+82.4% flagged) |
| word_order | 17 | 5.9% (+64.7% flagged) | 11.8% | 11.8% (+11.8% flagged) | 23.5% | 23.5% (+5.9% flagged) |
| shad_tsheg | 17 | 100.0% | 94.1% | 100.0% | 94.1% | 94.1% |
| final_particle | 16 | 100.0% | 6.3% | 81.3% | 100.0% | 100.0% |
| spelling | 14 | 50.0% (+42.9% flagged) | 100.0% | 100.0% | 100.0% | 100.0% |
| honorific_self | 14 | 14.3% (+78.6% flagged) | 21.4% | 35.7% (+50.0% flagged) | 28.6% | 28.6% (+50.0% flagged) |
| missing_tsheg | 14 | 92.9% (+7.1% flagged) | 100.0% | 100.0% | 100.0% | 100.0% |
| verb_negation | 12 | 58.3% (+41.7% flagged) | 33.3% | 75.0% (+16.7% flagged) | 75.0% | 75.0% (+16.7% flagged) |
| missing_ladon | 12 | 0.0% (+100.0% flagged) | 75.0% | 75.0% (+16.7% flagged) | 75.0% | 75.0% (+16.7% flagged) |
| verb_auxiliary | 10 | 0.0% (+90.0% flagged) | 0.0% | 0.0% (+90.0% flagged) | 0.0% | 0.0% (+90.0% flagged) |
| verb_imperative | 9 | 0.0% (+77.8% flagged) | 11.1% | 11.1% (+77.8% flagged) | 11.1% | 11.1% (+66.7% flagged) |
| missing_ergative | 9 | 22.2% (+77.8% flagged) | 100.0% | 100.0% | 100.0% | 100.0% |
| extra_shad | 8 | 0.0% (+50.0% flagged) | 87.5% | 87.5% | 87.5% | 87.5% |
| indefinite_allomorph | 8 | 50.0% (+50.0% flagged) | 25.0% | 50.0% (+50.0% flagged) | 50.0% | 50.0% (+50.0% flagged) |
| wrong_case | 7 | 0.0% (+100.0% flagged) | 42.9% | 42.9% (+57.1% flagged) | 42.9% | 42.9% (+57.1% flagged) |
| honorific_mixed | 7 | 57.1% (+42.9% flagged) | 28.6% | 57.1% (+28.6% flagged) | 57.1% | 57.1% (+28.6% flagged) |
| extra_tsheg | 6 | 100.0% | 83.3% | 83.3% | 66.7% | 66.7% |

## deepseek/deepseek-v4.1-flash-1017 — all (1305 cases)

| Setup | Found | Found + flagged | Exact | Precision | Harm (of 174 correct texts) | Flags on correct texts | Failed answers |
|---|---|---|---|---|---|---|---|
| Rules only | 77.1% | 91.8% | 65.6% | 93.2% | 0 | 2 | 0 |
| AI only | 62% | 62% | 46.1% | 86.3% | 24 | 0 | 1 |
| AI, then rules | 83% | 90.9% | 67.4% | 92.5% | 24 | 4 | 1 |
| Rules, then AI | 84% | 84% | 68.4% | 93.4% | 23 | 0 | 0 |
| Rules, then AI, then rules | 84% | 92.2% | 68.4% | 93.4% | 23 | 4 | 0 |

| Kind of mistake | Errors | Rules only | AI only | AI, then rules | Rules, then AI | Rules, then AI, then rules |
|---|---|---|---|---|---|---|
| genitive_allomorph | 382 | 99.5% | 87.4% | 97.4% | 97.6% | 97.6% |
| ergative_allomorph | 347 | 100.0% | 92.5% | 96.3% | 96.3% | 96.3% |
| ladon_allomorph | 284 | 99.3% (+0.7% flagged) | 66.2% | 95.1% (+0.7% flagged) | 98.6% | 98.6% (+0.4% flagged) |
| honorific_mismatch | 253 | 38.7% (+43.9% flagged) | 15.4% | 42.7% (+33.6% flagged) | 44.3% | 45.1% (+37.2% flagged) |
| missing_tsheg | 252 | 94.8% (+2.8% flagged) | 94.0% | 96.4% (+0.4% flagged) | 97.2% | 97.2% (+0.4% flagged) |
| missing_ergative | 198 | 4.5% (+39.4% flagged) | 64.1% | 64.6% (+6.6% flagged) | 64.1% | 64.1% (+7.1% flagged) |
| shad_tsheg | 140 | 75.0% (+25.0% flagged) | 86.4% | 87.9% (+11.4% flagged) | 86.4% | 86.4% (+12.1% flagged) |
| connective_allomorph | 118 | 99.2% (+0.8% flagged) | 23.7% | 99.2% | 100.0% | 100.0% |
| concessive_allomorph | 118 | 100.0% | 25.4% | 98.3% | 98.3% | 98.3% |
| spelling | 104 | 73.1% (+9.6% flagged) | 56.7% | 84.6% (+1.0% flagged) | 83.7% | 83.7% (+1.0% flagged) |
| final_particle | 90 | 97.8% | 10.0% | 92.2% | 96.7% | 96.7% |
| verb_tense | 40 | 12.5% (+72.5% flagged) | 7.5% | 10.0% (+55.0% flagged) | 15.0% | 15.0% (+52.5% flagged) |
| verb_connective | 28 | 92.9% (+7.1% flagged) | 10.7% | 82.1% (+7.1% flagged) | 92.9% | 92.9% (+7.1% flagged) |
| ergative_intransitive | 17 | 0.0% (+94.1% flagged) | 11.8% | 11.8% (+76.5% flagged) | 11.8% | 11.8% (+82.4% flagged) |
| word_order | 17 | 5.9% (+64.7% flagged) | 11.8% | 11.8% (+11.8% flagged) | 23.5% | 23.5% (+5.9% flagged) |
| honorific_self | 14 | 14.3% (+78.6% flagged) | 21.4% | 35.7% (+50.0% flagged) | 28.6% | 28.6% (+50.0% flagged) |
| verb_negation | 12 | 58.3% (+41.7% flagged) | 33.3% | 75.0% (+16.7% flagged) | 75.0% | 75.0% (+16.7% flagged) |
| missing_ladon | 12 | 0.0% (+100.0% flagged) | 75.0% | 75.0% (+16.7% flagged) | 75.0% | 75.0% (+16.7% flagged) |
| verb_auxiliary | 10 | 0.0% (+90.0% flagged) | 0.0% | 0.0% (+90.0% flagged) | 0.0% | 0.0% (+90.0% flagged) |
| verb_imperative | 9 | 0.0% (+77.8% flagged) | 11.1% | 11.1% (+77.8% flagged) | 11.1% | 11.1% (+66.7% flagged) |
| extra_shad | 8 | 0.0% (+50.0% flagged) | 87.5% | 87.5% | 87.5% | 87.5% |
| indefinite_allomorph | 8 | 50.0% (+50.0% flagged) | 25.0% | 50.0% (+50.0% flagged) | 50.0% | 50.0% (+50.0% flagged) |
| wrong_case | 7 | 0.0% (+100.0% flagged) | 42.9% | 42.9% (+57.1% flagged) | 42.9% | 42.9% (+57.1% flagged) |
| honorific_mixed | 7 | 57.1% (+42.9% flagged) | 28.6% | 57.1% (+28.6% flagged) | 57.1% | 57.1% (+28.6% flagged) |
| extra_tsheg | 6 | 100.0% | 83.3% | 83.3% | 66.7% | 66.7% |
