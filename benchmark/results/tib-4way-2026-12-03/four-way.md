# Tibetan grammar four ways (tib-4way-2026-12-03)

Cases: 734 reviewed + 571 draft (draft cases are not yet checked by a native speaker).
"Found" = share of the planted errors fixed. "+ flagged" adds errors the rules point at as a possible issue without changing the text.
"Exact" = the whole answer equals the answer key. "Harm" = already-correct texts that came back changed. "Precision" = share of the edits that were needed. Failed model answers count as nothing fixed.

## deepseek/deepseek-v4.1-flash-1017 — reviewed (734 cases)

| Setup | Found | Found + flagged | Exact | Precision | Harm (of 67 correct texts) | Flags on correct texts | Failed answers |
|---|---|---|---|---|---|---|---|
| Rules only | 81.5% | 91.4% | 62.8% | 94.6% | 0 | 2 | 0 |
| AI only | 66.1% | 66.1% | 43.3% | 92.6% | 3 | 0 | 1 |
| AI, then rules | 89.4% | 93% | 73.2% | 96.5% | 1 | 2 | 1 |
| Rules, then AI | 89.5% | 89.5% | 72.6% | 96.7% | 5 | 0 | 0 |
| Rules, then AI, then rules | 90.2% | 93.8% | 74.5% | 96.8% | 2 | 2 | 0 |
| Rules, then AI with the options, then rules | 91.7% | 92.2% | 79% | 98.7% | 4 | 0 | 3 |
| AI, then rules, then AI picks an option | 91.3% | 92.8% | 75.2% | 97.5% | 1 | 2 | 1 |

| Kind of mistake | Errors | Rules only | AI only | AI, then rules | Rules, then AI | Rules, then AI, then rules | Rules, then AI with the options, then rules | AI, then rules, then AI picks an option |
|---|---|---|---|---|---|---|---|---|
| genitive_allomorph | 317 | 99.7% | 84.2% | 99.4% | 99.7% | 99.7% | 98.4% | 99.4% |
| ergative_allomorph | 304 | 100.0% | 91.8% | 99.0% | 99.7% | 100.0% | 98.7% | 99.0% |
| ladon_allomorph | 249 | 99.2% (+0.8% flagged) | 55.8% | 94.4% (+0.4% flagged) | 99.2% | 99.2% (+0.4% flagged) | 98.0% (+0.4% flagged) | 94.8% |
| missing_tsheg | 238 | 95.0% (+2.5% flagged) | 94.1% | 96.2% (+0.4% flagged) | 97.5% | 97.5% (+0.4% flagged) | 97.5% | 96.6% |
| honorific_mismatch | 224 | 33.9% (+49.6% flagged) | 47.8% | 60.3% (+25.0% flagged) | 58.5% | 59.4% (+25.0% flagged) | 81.7% (+1.8% flagged) | 75.0% (+9.4% flagged) |
| missing_ergative | 189 | 3.7% (+37.6% flagged) | 62.4% | 59.3% (+7.4% flagged) | 61.9% | 58.2% (+7.4% flagged) | 57.7% (+3.2% flagged) | 61.4% (+5.3% flagged) |
| shad_tsheg | 123 | 96.7% (+3.3% flagged) | 86.2% | 99.2% | 86.2% | 100.0% | 96.7% | 99.2% |
| concessive_allomorph | 101 | 100.0% | 19.8% | 99.0% | 100.0% | 100.0% | 99.0% | 99.0% |
| connective_allomorph | 96 | 100.0% | 19.8% | 100.0% | 100.0% | 100.0% | 95.8% | 97.9% |
| spelling | 90 | 76.7% (+4.4% flagged) | 46.7% | 82.2% (+1.1% flagged) | 81.1% | 81.1% (+1.1% flagged) | 82.2% | 83.3% |
| final_particle | 74 | 98.6% | 6.8% | 98.6% | 97.3% | 98.6% | 98.6% | 98.6% |

## deepseek/deepseek-v4.1-flash-1017 — draft (571 cases)

| Setup | Found | Found + flagged | Exact | Precision | Harm (of 107 correct texts) | Flags on correct texts | Failed answers |
|---|---|---|---|---|---|---|---|
| Rules only | 64.9% | 93.9% | 71.5% | 91.3% | 0 | 1 | 0 |
| AI only | 49.8% | 49.8% | 55.7% | 86.5% | 10 | 0 | 0 |
| AI, then rules | 73.7% | 90.8% | 75.7% | 92.6% | 7 | 2 | 0 |
| Rules, then AI | 75% | 75% | 76.4% | 92.7% | 7 | 0 | 0 |
| Rules, then AI, then rules | 75% | 91.6% | 76.7% | 92.7% | 5 | 2 | 0 |
| Rules, then AI with the options, then rules | 89.1% | 91% | 88.4% | 97.4% | 6 | 1 | 0 |
| AI, then rules, then AI picks an option | 87.8% | 89.5% | 87.6% | 96.3% | 6 | 1 | 0 |

| Kind of mistake | Errors | Rules only | AI only | AI, then rules | Rules, then AI | Rules, then AI, then rules | Rules, then AI with the options, then rules | AI, then rules, then AI picks an option |
|---|---|---|---|---|---|---|---|---|
| genitive_allomorph | 65 | 100.0% | 83.1% | 100.0% | 100.0% | 100.0% | 96.9% | 100.0% |
| ergative_allomorph | 43 | 100.0% | 95.3% | 100.0% | 93.0% | 93.0% | 90.7% | 100.0% |
| verb_tense | 40 | 10.0% (+70.0% flagged) | 0.0% | 7.5% (+57.5% flagged) | 12.5% | 12.5% (+50.0% flagged) | 67.5% (+5.0% flagged) | 57.5% (+5.0% flagged) |
| ladon_allomorph | 35 | 100.0% | 68.6% | 97.1% | 100.0% | 100.0% | 100.0% | 97.1% |
| honorific_mismatch | 29 | 75.9% (+13.8% flagged) | 34.5% | 75.9% (+13.8% flagged) | 75.9% | 75.9% (+13.8% flagged) | 82.8% | 79.3% (+6.9% flagged) |
| verb_connective | 28 | 82.1% (+7.1% flagged) | 10.7% | 82.1% (+7.1% flagged) | 85.7% | 85.7% (+7.1% flagged) | 85.7% | 89.3% |
| connective_allomorph | 22 | 95.5% (+4.5% flagged) | 36.4% | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% |
| concessive_allomorph | 17 | 100.0% | 11.8% | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% |
| ergative_intransitive | 17 | 0.0% (+94.1% flagged) | 17.6% | 17.6% (+70.6% flagged) | 17.6% | 17.6% (+70.6% flagged) | 82.4% (+5.9% flagged) | 88.2% |
| word_order | 17 | 5.9% (+64.7% flagged) | 29.4% | 41.2% (+11.8% flagged) | 41.2% | 41.2% (+17.6% flagged) | 76.5% (+5.9% flagged) | 52.9% |
| shad_tsheg | 17 | 100.0% | 100.0% | 100.0% | 94.1% | 94.1% | 94.1% | 100.0% |
| final_particle | 16 | 100.0% | 6.3% | 87.5% | 100.0% | 100.0% | 93.8% | 87.5% |
| spelling | 14 | 50.0% (+42.9% flagged) | 92.9% | 92.9% | 100.0% | 100.0% | 92.9% | 92.9% |
| honorific_self | 14 | 14.3% (+78.6% flagged) | 14.3% | 28.6% (+64.3% flagged) | 35.7% | 35.7% (+57.1% flagged) | 64.3% (+7.1% flagged) | 71.4% |
| missing_tsheg | 14 | 92.9% (+7.1% flagged) | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% |
| verb_negation | 12 | 58.3% (+41.7% flagged) | 25.0% | 75.0% (+16.7% flagged) | 91.7% | 91.7% (+8.3% flagged) | 100.0% | 91.7% |
| missing_ladon | 12 | 0.0% (+100.0% flagged) | 75.0% | 75.0% (+16.7% flagged) | 75.0% | 75.0% (+16.7% flagged) | 100.0% | 83.3% (+8.3% flagged) |
| verb_auxiliary | 10 | 0.0% (+90.0% flagged) | 0.0% | 0.0% (+90.0% flagged) | 0.0% | 0.0% (+90.0% flagged) | 80.0% | 80.0% |
| verb_imperative | 9 | 0.0% (+77.8% flagged) | 11.1% | 11.1% (+55.6% flagged) | 11.1% | 11.1% (+66.7% flagged) | 77.8% (+11.1% flagged) | 66.7% |
| missing_ergative | 9 | 22.2% (+77.8% flagged) | 100.0% | 100.0% | 88.9% | 88.9% (+11.1% flagged) | 100.0% | 100.0% |
| extra_shad | 8 | 0.0% (+50.0% flagged) | 75.0% | 75.0% | 75.0% | 75.0% | 75.0% | 75.0% |
| indefinite_allomorph | 8 | 50.0% (+50.0% flagged) | 25.0% | 50.0% (+50.0% flagged) | 50.0% | 50.0% (+50.0% flagged) | 75.0% (+25.0% flagged) | 75.0% (+25.0% flagged) |
| wrong_case | 7 | 0.0% (+100.0% flagged) | 42.9% | 42.9% (+57.1% flagged) | 42.9% | 42.9% (+57.1% flagged) | 100.0% | 100.0% |
| honorific_mixed | 7 | 57.1% (+42.9% flagged) | 14.3% | 42.9% (+42.9% flagged) | 57.1% | 57.1% (+42.9% flagged) | 85.7% (+14.3% flagged) | 71.4% (+14.3% flagged) |
| extra_tsheg | 6 | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% |

## deepseek/deepseek-v4.1-flash-1017 — all (1305 cases)

| Setup | Found | Found + flagged | Exact | Precision | Harm (of 174 correct texts) | Flags on correct texts | Failed answers |
|---|---|---|---|---|---|---|---|
| Rules only | 78.3% | 91.9% | 66.6% | 93.2% | 0 | 3 | 0 |
| AI only | 63% | 63% | 48.7% | 90.1% | 13 | 0 | 1 |
| AI, then rules | 86.4% | 92.6% | 74.3% | 94.9% | 8 | 4 | 1 |
| Rules, then AI | 86.7% | 86.7% | 74.3% | 95.1% | 12 | 0 | 0 |
| Rules, then AI, then rules | 87.3% | 93.4% | 75.5% | 95.1% | 7 | 4 | 0 |
| Rules, then AI with the options, then rules | 91.2% | 92% | 83.1% | 98.2% | 10 | 1 | 3 |
| AI, then rules, then AI picks an option | 90.6% | 92.2% | 80.6% | 97% | 7 | 3 | 1 |

| Kind of mistake | Errors | Rules only | AI only | AI, then rules | Rules, then AI | Rules, then AI, then rules | Rules, then AI with the options, then rules | AI, then rules, then AI picks an option |
|---|---|---|---|---|---|---|---|---|
| genitive_allomorph | 382 | 99.7% | 84.0% | 99.5% | 99.7% | 99.7% | 98.2% | 99.5% |
| ergative_allomorph | 347 | 100.0% | 92.2% | 99.1% | 98.8% | 99.1% | 97.7% | 99.1% |
| ladon_allomorph | 284 | 99.3% (+0.7% flagged) | 57.4% | 94.7% (+0.4% flagged) | 99.3% | 99.3% (+0.4% flagged) | 98.2% (+0.4% flagged) | 95.1% |
| honorific_mismatch | 253 | 38.7% (+45.5% flagged) | 46.2% | 62.1% (+23.7% flagged) | 60.5% | 61.3% (+23.7% flagged) | 81.8% (+1.6% flagged) | 75.5% (+9.1% flagged) |
| missing_tsheg | 252 | 94.8% (+2.8% flagged) | 94.4% | 96.4% (+0.4% flagged) | 97.6% | 97.6% (+0.4% flagged) | 97.6% | 96.8% |
| missing_ergative | 198 | 4.5% (+39.4% flagged) | 64.1% | 61.1% (+7.1% flagged) | 63.1% | 59.6% (+7.6% flagged) | 59.6% (+3.0% flagged) | 63.1% (+5.1% flagged) |
| shad_tsheg | 140 | 97.1% (+2.9% flagged) | 87.9% | 99.3% | 87.1% | 99.3% | 96.4% | 99.3% |
| connective_allomorph | 118 | 99.2% (+0.8% flagged) | 22.9% | 100.0% | 100.0% | 100.0% | 96.6% | 98.3% |
| concessive_allomorph | 118 | 100.0% | 18.6% | 99.2% | 100.0% | 100.0% | 99.2% | 99.2% |
| spelling | 104 | 73.1% (+9.6% flagged) | 52.9% | 83.7% (+1.0% flagged) | 83.7% | 83.7% (+1.0% flagged) | 83.7% | 84.6% |
| final_particle | 90 | 98.9% | 6.7% | 96.7% | 97.8% | 98.9% | 97.8% | 96.7% |
| verb_tense | 40 | 10.0% (+70.0% flagged) | 0.0% | 7.5% (+57.5% flagged) | 12.5% | 12.5% (+50.0% flagged) | 67.5% (+5.0% flagged) | 57.5% (+5.0% flagged) |
| verb_connective | 28 | 82.1% (+7.1% flagged) | 10.7% | 82.1% (+7.1% flagged) | 85.7% | 85.7% (+7.1% flagged) | 85.7% | 89.3% |
| ergative_intransitive | 17 | 0.0% (+94.1% flagged) | 17.6% | 17.6% (+70.6% flagged) | 17.6% | 17.6% (+70.6% flagged) | 82.4% (+5.9% flagged) | 88.2% |
| word_order | 17 | 5.9% (+64.7% flagged) | 29.4% | 41.2% (+11.8% flagged) | 41.2% | 41.2% (+17.6% flagged) | 76.5% (+5.9% flagged) | 52.9% |
| honorific_self | 14 | 14.3% (+78.6% flagged) | 14.3% | 28.6% (+64.3% flagged) | 35.7% | 35.7% (+57.1% flagged) | 64.3% (+7.1% flagged) | 71.4% |
| verb_negation | 12 | 58.3% (+41.7% flagged) | 25.0% | 75.0% (+16.7% flagged) | 91.7% | 91.7% (+8.3% flagged) | 100.0% | 91.7% |
| missing_ladon | 12 | 0.0% (+100.0% flagged) | 75.0% | 75.0% (+16.7% flagged) | 75.0% | 75.0% (+16.7% flagged) | 100.0% | 83.3% (+8.3% flagged) |
| verb_auxiliary | 10 | 0.0% (+90.0% flagged) | 0.0% | 0.0% (+90.0% flagged) | 0.0% | 0.0% (+90.0% flagged) | 80.0% | 80.0% |
| verb_imperative | 9 | 0.0% (+77.8% flagged) | 11.1% | 11.1% (+55.6% flagged) | 11.1% | 11.1% (+66.7% flagged) | 77.8% (+11.1% flagged) | 66.7% |
| extra_shad | 8 | 0.0% (+50.0% flagged) | 75.0% | 75.0% | 75.0% | 75.0% | 75.0% | 75.0% |
| indefinite_allomorph | 8 | 50.0% (+50.0% flagged) | 25.0% | 50.0% (+50.0% flagged) | 50.0% | 50.0% (+50.0% flagged) | 75.0% (+25.0% flagged) | 75.0% (+25.0% flagged) |
| wrong_case | 7 | 0.0% (+100.0% flagged) | 42.9% | 42.9% (+57.1% flagged) | 42.9% | 42.9% (+57.1% flagged) | 100.0% | 100.0% |
| honorific_mixed | 7 | 57.1% (+42.9% flagged) | 14.3% | 42.9% (+42.9% flagged) | 57.1% | 57.1% (+42.9% flagged) | 85.7% (+14.3% flagged) | 71.4% (+14.3% flagged) |
| extra_tsheg | 6 | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% |
