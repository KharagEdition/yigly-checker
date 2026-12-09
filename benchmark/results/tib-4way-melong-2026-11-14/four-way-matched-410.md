# Tibetan grammar four ways (tib-4way-melong-2026-11-14)

Cases: 410 reviewed + 0 draft (draft cases are not yet checked by a native speaker).
"Found" = share of the planted errors fixed. "+ flagged" adds errors the rules point at as a possible issue without changing the text.
"Exact" = the whole answer equals the answer key. "Harm" = already-correct texts that came back changed. "Precision" = share of the edits that were needed. Failed model answers count as nothing fixed.

## deepseek/deepseek-v4.1-flash-1017 — reviewed (410 cases)

| Setup | Found | Found + flagged | Exact | Precision | Harm (of 39 correct texts) | Flags on correct texts | Failed answers |
|---|---|---|---|---|---|---|---|
| Rules only | 83.5% | 93.2% | 74.1% | 95.6% | 0 | 1 | 0 |
| AI only | 66.9% | 66.9% | 51.7% | 94.3% | 2 | 0 | 0 |
| AI, then rules | 91.9% | 95% | 81% | 97.3% | 1 | 1 | 0 |
| Rules, then AI | 91.6% | 91.6% | 80.5% | 97% | 4 | 0 | 0 |
| Rules, then AI, then rules | 92.3% | 95.7% | 82% | 97% | 2 | 1 | 0 |

| Kind of mistake | Errors | Rules only | AI only | AI, then rules | Rules, then AI | Rules, then AI, then rules |
|---|---|---|---|---|---|---|
| genitive_allomorph | 131 | 99.2% | 82.4% | 100.0% | 100.0% | 100.0% |
| ergative_allomorph | 131 | 100.0% | 94.7% | 99.2% | 100.0% | 100.0% |
| ladon_allomorph | 108 | 100.0% | 58.3% | 95.4% | 100.0% | 100.0% |
| missing_tsheg | 102 | 95.1% (+1.0% flagged) | 93.1% | 95.1% | 96.1% | 96.1% |
| honorific_mismatch | 89 | 41.6% (+42.7% flagged) | 58.4% | 69.7% (+19.1% flagged) | 66.3% | 66.3% (+21.3% flagged) |
| missing_ergative | 73 | 6.8% (+54.8% flagged) | 71.2% | 72.6% (+12.3% flagged) | 72.6% | 72.6% (+12.3% flagged) |
| shad_tsheg | 56 | 94.6% (+5.4% flagged) | 87.5% | 100.0% | 89.3% | 100.0% |
| final_particle | 43 | 95.3% | 7.0% | 95.3% | 95.3% | 95.3% |
| connective_allomorph | 43 | 100.0% | 16.3% | 100.0% | 100.0% | 100.0% |
| concessive_allomorph | 42 | 100.0% | 21.4% | 100.0% | 100.0% | 100.0% |
| spelling | 41 | 73.2% (+4.9% flagged) | 31.7% | 75.6% (+2.4% flagged) | 75.6% | 75.6% (+2.4% flagged) |

## deepseek/deepseek-v4.1-flash-1017 — all (410 cases)

| Setup | Found | Found + flagged | Exact | Precision | Harm (of 39 correct texts) | Flags on correct texts | Failed answers |
|---|---|---|---|---|---|---|---|
| Rules only | 83.5% | 93.2% | 74.1% | 95.6% | 0 | 1 | 0 |
| AI only | 66.9% | 66.9% | 51.7% | 94.3% | 2 | 0 | 0 |
| AI, then rules | 91.9% | 95% | 81% | 97.3% | 1 | 1 | 0 |
| Rules, then AI | 91.6% | 91.6% | 80.5% | 97% | 4 | 0 | 0 |
| Rules, then AI, then rules | 92.3% | 95.7% | 82% | 97% | 2 | 1 | 0 |

| Kind of mistake | Errors | Rules only | AI only | AI, then rules | Rules, then AI | Rules, then AI, then rules |
|---|---|---|---|---|---|---|
| genitive_allomorph | 131 | 99.2% | 82.4% | 100.0% | 100.0% | 100.0% |
| ergative_allomorph | 131 | 100.0% | 94.7% | 99.2% | 100.0% | 100.0% |
| ladon_allomorph | 108 | 100.0% | 58.3% | 95.4% | 100.0% | 100.0% |
| missing_tsheg | 102 | 95.1% (+1.0% flagged) | 93.1% | 95.1% | 96.1% | 96.1% |
| honorific_mismatch | 89 | 41.6% (+42.7% flagged) | 58.4% | 69.7% (+19.1% flagged) | 66.3% | 66.3% (+21.3% flagged) |
| missing_ergative | 73 | 6.8% (+54.8% flagged) | 71.2% | 72.6% (+12.3% flagged) | 72.6% | 72.6% (+12.3% flagged) |
| shad_tsheg | 56 | 94.6% (+5.4% flagged) | 87.5% | 100.0% | 89.3% | 100.0% |
| final_particle | 43 | 95.3% | 7.0% | 95.3% | 95.3% | 95.3% |
| connective_allomorph | 43 | 100.0% | 16.3% | 100.0% | 100.0% | 100.0% |
| concessive_allomorph | 42 | 100.0% | 21.4% | 100.0% | 100.0% | 100.0% |
| spelling | 41 | 73.2% (+4.9% flagged) | 31.7% | 75.6% (+2.4% flagged) | 75.6% | 75.6% (+2.4% flagged) |

## melong-2.5 — reviewed (410 cases)

| Setup | Found | Found + flagged | Exact | Precision | Harm (of 39 correct texts) | Flags on correct texts | Failed answers |
|---|---|---|---|---|---|---|---|
| Rules only | 83.5% | 93.2% | 74.1% | 95.6% | 0 | 1 | 0 |
| AI only | 79% | 79% | 53.2% | 92.2% | 12 | 0 | 0 |
| AI, then rules | 85% | 88.6% | 60% | 92.9% | 12 | 0 | 0 |
| Rules, then AI | 0% | 0% | 0% | 0% | 0 | 0 | 410 |
| Rules, then AI, then rules | 0% | 0% | 0% | 0% | 0 | 0 | 410 |

| Kind of mistake | Errors | Rules only | AI only | AI, then rules | Rules, then AI | Rules, then AI, then rules |
|---|---|---|---|---|---|---|
| genitive_allomorph | 131 | 99.2% | 90.8% | 92.4% | 0.0% | 0.0% |
| ergative_allomorph | 131 | 100.0% | 82.4% | 87.0% | 0.0% | 0.0% |
| ladon_allomorph | 108 | 100.0% | 84.3% | 86.1% | 0.0% | 0.0% |
| missing_tsheg | 102 | 95.1% (+1.0% flagged) | 95.1% | 96.1% | 0.0% | 0.0% |
| honorific_mismatch | 89 | 41.6% (+42.7% flagged) | 67.4% | 70.8% (+18.0% flagged) | 0.0% | 0.0% |
| missing_ergative | 73 | 6.8% (+54.8% flagged) | 46.6% | 52.1% (+19.2% flagged) | 0.0% | 0.0% |
| shad_tsheg | 56 | 94.6% (+5.4% flagged) | 73.2% | 91.1% | 0.0% | 0.0% |
| final_particle | 43 | 95.3% | 67.4% | 86.0% | 0.0% | 0.0% |
| connective_allomorph | 43 | 100.0% | 88.4% | 100.0% | 0.0% | 0.0% |
| concessive_allomorph | 42 | 100.0% | 76.2% | 97.6% | 0.0% | 0.0% |
| spelling | 41 | 73.2% (+4.9% flagged) | 73.2% | 75.6% (+2.4% flagged) | 0.0% | 0.0% |

## melong-2.5 — all (410 cases)

| Setup | Found | Found + flagged | Exact | Precision | Harm (of 39 correct texts) | Flags on correct texts | Failed answers |
|---|---|---|---|---|---|---|---|
| Rules only | 83.5% | 93.2% | 74.1% | 95.6% | 0 | 1 | 0 |
| AI only | 79% | 79% | 53.2% | 92.2% | 12 | 0 | 0 |
| AI, then rules | 85% | 88.6% | 60% | 92.9% | 12 | 0 | 0 |
| Rules, then AI | 0% | 0% | 0% | 0% | 0 | 0 | 410 |
| Rules, then AI, then rules | 0% | 0% | 0% | 0% | 0 | 0 | 410 |

| Kind of mistake | Errors | Rules only | AI only | AI, then rules | Rules, then AI | Rules, then AI, then rules |
|---|---|---|---|---|---|---|
| genitive_allomorph | 131 | 99.2% | 90.8% | 92.4% | 0.0% | 0.0% |
| ergative_allomorph | 131 | 100.0% | 82.4% | 87.0% | 0.0% | 0.0% |
| ladon_allomorph | 108 | 100.0% | 84.3% | 86.1% | 0.0% | 0.0% |
| missing_tsheg | 102 | 95.1% (+1.0% flagged) | 95.1% | 96.1% | 0.0% | 0.0% |
| honorific_mismatch | 89 | 41.6% (+42.7% flagged) | 67.4% | 70.8% (+18.0% flagged) | 0.0% | 0.0% |
| missing_ergative | 73 | 6.8% (+54.8% flagged) | 46.6% | 52.1% (+19.2% flagged) | 0.0% | 0.0% |
| shad_tsheg | 56 | 94.6% (+5.4% flagged) | 73.2% | 91.1% | 0.0% | 0.0% |
| final_particle | 43 | 95.3% | 67.4% | 86.0% | 0.0% | 0.0% |
| connective_allomorph | 43 | 100.0% | 88.4% | 100.0% | 0.0% | 0.0% |
| concessive_allomorph | 42 | 100.0% | 76.2% | 97.6% | 0.0% | 0.0% |
| spelling | 41 | 73.2% (+4.9% flagged) | 73.2% | 75.6% (+2.4% flagged) | 0.0% | 0.0% |

## melong-2.8 — reviewed (410 cases)

| Setup | Found | Found + flagged | Exact | Precision | Harm (of 39 correct texts) | Flags on correct texts | Failed answers |
|---|---|---|---|---|---|---|---|
| Rules only | 83.5% | 93.2% | 74.1% | 95.6% | 0 | 1 | 0 |
| AI only | 80.7% | 80.7% | 59.3% | 94.5% | 8 | 0 | 0 |
| AI, then rules | 86.1% | 89.8% | 66.6% | 95.2% | 8 | 0 | 0 |
| Rules, then AI | 0% | 0% | 0% | 0% | 0 | 0 | 410 |
| Rules, then AI, then rules | 0% | 0% | 0% | 0% | 0 | 0 | 410 |

| Kind of mistake | Errors | Rules only | AI only | AI, then rules | Rules, then AI | Rules, then AI, then rules |
|---|---|---|---|---|---|---|
| genitive_allomorph | 131 | 99.2% | 90.1% | 92.4% | 0.0% | 0.0% |
| ergative_allomorph | 131 | 100.0% | 87.8% | 91.6% | 0.0% | 0.0% |
| ladon_allomorph | 108 | 100.0% | 84.3% | 85.2% | 0.0% | 0.0% |
| missing_tsheg | 102 | 95.1% (+1.0% flagged) | 95.1% | 96.1% | 0.0% | 0.0% |
| honorific_mismatch | 89 | 41.6% (+42.7% flagged) | 65.2% | 70.8% (+18.0% flagged) | 0.0% | 0.0% |
| missing_ergative | 73 | 6.8% (+54.8% flagged) | 49.3% | 54.8% (+19.2% flagged) | 0.0% | 0.0% |
| shad_tsheg | 56 | 94.6% (+5.4% flagged) | 78.6% | 92.9% | 0.0% | 0.0% |
| final_particle | 43 | 95.3% | 74.4% | 88.4% | 0.0% | 0.0% |
| connective_allomorph | 43 | 100.0% | 88.4% | 100.0% | 0.0% | 0.0% |
| concessive_allomorph | 42 | 100.0% | 81.0% | 97.6% | 0.0% | 0.0% |
| spelling | 41 | 73.2% (+4.9% flagged) | 73.2% | 78.0% (+2.4% flagged) | 0.0% | 0.0% |

## melong-2.8 — all (410 cases)

| Setup | Found | Found + flagged | Exact | Precision | Harm (of 39 correct texts) | Flags on correct texts | Failed answers |
|---|---|---|---|---|---|---|---|
| Rules only | 83.5% | 93.2% | 74.1% | 95.6% | 0 | 1 | 0 |
| AI only | 80.7% | 80.7% | 59.3% | 94.5% | 8 | 0 | 0 |
| AI, then rules | 86.1% | 89.8% | 66.6% | 95.2% | 8 | 0 | 0 |
| Rules, then AI | 0% | 0% | 0% | 0% | 0 | 0 | 410 |
| Rules, then AI, then rules | 0% | 0% | 0% | 0% | 0 | 0 | 410 |

| Kind of mistake | Errors | Rules only | AI only | AI, then rules | Rules, then AI | Rules, then AI, then rules |
|---|---|---|---|---|---|---|
| genitive_allomorph | 131 | 99.2% | 90.1% | 92.4% | 0.0% | 0.0% |
| ergative_allomorph | 131 | 100.0% | 87.8% | 91.6% | 0.0% | 0.0% |
| ladon_allomorph | 108 | 100.0% | 84.3% | 85.2% | 0.0% | 0.0% |
| missing_tsheg | 102 | 95.1% (+1.0% flagged) | 95.1% | 96.1% | 0.0% | 0.0% |
| honorific_mismatch | 89 | 41.6% (+42.7% flagged) | 65.2% | 70.8% (+18.0% flagged) | 0.0% | 0.0% |
| missing_ergative | 73 | 6.8% (+54.8% flagged) | 49.3% | 54.8% (+19.2% flagged) | 0.0% | 0.0% |
| shad_tsheg | 56 | 94.6% (+5.4% flagged) | 78.6% | 92.9% | 0.0% | 0.0% |
| final_particle | 43 | 95.3% | 74.4% | 88.4% | 0.0% | 0.0% |
| connective_allomorph | 43 | 100.0% | 88.4% | 100.0% | 0.0% | 0.0% |
| concessive_allomorph | 42 | 100.0% | 81.0% | 97.6% | 0.0% | 0.0% |
| spelling | 41 | 73.2% (+4.9% flagged) | 73.2% | 78.0% (+2.4% flagged) | 0.0% | 0.0% |
