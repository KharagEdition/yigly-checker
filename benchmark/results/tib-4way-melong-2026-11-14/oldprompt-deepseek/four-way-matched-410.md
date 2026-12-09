# Tibetan grammar four ways (tib-4way-melong-2026-11-14/oldprompt-deepseek)

Cases: 410 reviewed + 0 draft (draft cases are not yet checked by a native speaker).
"Found" = share of the planted errors fixed. "+ flagged" adds errors the rules point at as a possible issue without changing the text.
"Exact" = the whole answer equals the answer key. "Harm" = already-correct texts that came back changed. "Precision" = share of the edits that were needed. Failed model answers count as nothing fixed.

## deepseek/deepseek-v4.1-flash-1017 — reviewed (410 cases)

| Setup | Found | Found + flagged | Exact | Precision | Harm (of 39 correct texts) | Flags on correct texts | Failed answers |
|---|---|---|---|---|---|---|---|
| Rules only | 83.5% | 93.2% | 74.1% | 95.6% | 0 | 1 | 0 |
| AI only | 70.7% | 70.7% | 52.9% | 94.1% | 2 | 0 | 0 |
| AI, then rules | 92.3% | 95.1% | 78% | 97.1% | 2 | 1 | 0 |
| Rules, then AI | 0% | 0% | 0% | 0% | 0 | 0 | 410 |
| Rules, then AI, then rules | 0% | 0% | 0% | 0% | 0 | 0 | 410 |

| Kind of mistake | Errors | Rules only | AI only | AI, then rules | Rules, then AI | Rules, then AI, then rules |
|---|---|---|---|---|---|---|
| genitive_allomorph | 131 | 99.2% | 86.3% | 100.0% | 0.0% | 0.0% |
| ergative_allomorph | 131 | 100.0% | 97.7% | 99.2% | 0.0% | 0.0% |
| ladon_allomorph | 108 | 100.0% | 63.9% | 95.4% | 0.0% | 0.0% |
| missing_tsheg | 102 | 95.1% (+1.0% flagged) | 92.2% | 94.1% | 0.0% | 0.0% |
| honorific_mismatch | 89 | 41.6% (+42.7% flagged) | 66.3% | 71.9% (+18.0% flagged) | 0.0% | 0.0% |
| missing_ergative | 73 | 6.8% (+54.8% flagged) | 75.3% | 76.7% (+9.6% flagged) | 0.0% | 0.0% |
| shad_tsheg | 56 | 94.6% (+5.4% flagged) | 94.6% | 100.0% | 0.0% | 0.0% |
| final_particle | 43 | 95.3% | 14.0% | 95.3% | 0.0% | 0.0% |
| connective_allomorph | 43 | 100.0% | 18.6% | 100.0% | 0.0% | 0.0% |
| concessive_allomorph | 42 | 100.0% | 21.4% | 100.0% | 0.0% | 0.0% |
| spelling | 41 | 73.2% (+4.9% flagged) | 31.7% | 75.6% (+2.4% flagged) | 0.0% | 0.0% |

## deepseek/deepseek-v4.1-flash-1017 — all (410 cases)

| Setup | Found | Found + flagged | Exact | Precision | Harm (of 39 correct texts) | Flags on correct texts | Failed answers |
|---|---|---|---|---|---|---|---|
| Rules only | 83.5% | 93.2% | 74.1% | 95.6% | 0 | 1 | 0 |
| AI only | 70.7% | 70.7% | 52.9% | 94.1% | 2 | 0 | 0 |
| AI, then rules | 92.3% | 95.1% | 78% | 97.1% | 2 | 1 | 0 |
| Rules, then AI | 0% | 0% | 0% | 0% | 0 | 0 | 410 |
| Rules, then AI, then rules | 0% | 0% | 0% | 0% | 0 | 0 | 410 |

| Kind of mistake | Errors | Rules only | AI only | AI, then rules | Rules, then AI | Rules, then AI, then rules |
|---|---|---|---|---|---|---|
| genitive_allomorph | 131 | 99.2% | 86.3% | 100.0% | 0.0% | 0.0% |
| ergative_allomorph | 131 | 100.0% | 97.7% | 99.2% | 0.0% | 0.0% |
| ladon_allomorph | 108 | 100.0% | 63.9% | 95.4% | 0.0% | 0.0% |
| missing_tsheg | 102 | 95.1% (+1.0% flagged) | 92.2% | 94.1% | 0.0% | 0.0% |
| honorific_mismatch | 89 | 41.6% (+42.7% flagged) | 66.3% | 71.9% (+18.0% flagged) | 0.0% | 0.0% |
| missing_ergative | 73 | 6.8% (+54.8% flagged) | 75.3% | 76.7% (+9.6% flagged) | 0.0% | 0.0% |
| shad_tsheg | 56 | 94.6% (+5.4% flagged) | 94.6% | 100.0% | 0.0% | 0.0% |
| final_particle | 43 | 95.3% | 14.0% | 95.3% | 0.0% | 0.0% |
| connective_allomorph | 43 | 100.0% | 18.6% | 100.0% | 0.0% | 0.0% |
| concessive_allomorph | 42 | 100.0% | 21.4% | 100.0% | 0.0% | 0.0% |
| spelling | 41 | 73.2% (+4.9% flagged) | 31.7% | 75.6% (+2.4% flagged) | 0.0% | 0.0% |
