# Tibetan grammar four ways (tib-4way-melong-2026-11-14/oldprompt-deepseek)

Cases: 734 reviewed + 0 draft (draft cases are not yet checked by a native speaker).
"Found" = share of the planted errors fixed. "+ flagged" adds errors the rules point at as a possible issue without changing the text.
"Exact" = the whole answer equals the answer key. "Harm" = already-correct texts that came back changed. "Precision" = share of the edits that were needed. Failed model answers count as nothing fixed.

## deepseek/deepseek-v4.1-flash-1017 — reviewed (734 cases)

| Setup | Found | Found + flagged | Exact | Precision | Harm (of 67 correct texts) | Flags on correct texts | Failed answers |
|---|---|---|---|---|---|---|---|
| Rules only | 81.4% | 91.1% | 62.5% | 94.6% | 0 | 1 | 0 |
| AI only | 69.8% | 69.8% | 45% | 93.5% | 4 | 0 | 4 |
| AI, then rules | 90.1% | 93% | 71.1% | 96.8% | 4 | 1 | 4 |
| Rules, then AI | 0% | 0% | 0% | 0% | 0 | 0 | 734 |
| Rules, then AI, then rules | 0% | 0% | 0% | 0% | 0 | 0 | 734 |

| Kind of mistake | Errors | Rules only | AI only | AI, then rules | Rules, then AI | Rules, then AI, then rules |
|---|---|---|---|---|---|---|
| genitive_allomorph | 317 | 99.4% | 86.8% | 98.7% | 0.0% | 0.0% |
| ergative_allomorph | 304 | 100.0% | 95.1% | 98.0% | 0.0% | 0.0% |
| ladon_allomorph | 249 | 99.2% (+0.8% flagged) | 62.2% | 94.8% (+0.8% flagged) | 0.0% | 0.0% |
| missing_tsheg | 238 | 95.0% (+2.5% flagged) | 92.4% | 95.0% (+0.4% flagged) | 0.0% | 0.0% |
| honorific_mismatch | 224 | 33.9% (+47.8% flagged) | 55.4% | 63.8% (+19.2% flagged) | 0.0% | 0.0% |
| missing_ergative | 189 | 3.7% (+37.6% flagged) | 67.7% | 68.3% (+5.8% flagged) | 0.0% | 0.0% |
| shad_tsheg | 123 | 96.7% (+3.3% flagged) | 91.1% | 99.2% | 0.0% | 0.0% |
| concessive_allomorph | 101 | 100.0% | 24.8% | 98.0% | 0.0% | 0.0% |
| connective_allomorph | 96 | 100.0% | 20.8% | 100.0% | 0.0% | 0.0% |
| spelling | 90 | 76.7% (+4.4% flagged) | 50.0% | 82.2% (+1.1% flagged) | 0.0% | 0.0% |
| final_particle | 74 | 97.3% | 9.5% | 94.6% | 0.0% | 0.0% |

## deepseek/deepseek-v4.1-flash-1017 — all (734 cases)

| Setup | Found | Found + flagged | Exact | Precision | Harm (of 67 correct texts) | Flags on correct texts | Failed answers |
|---|---|---|---|---|---|---|---|
| Rules only | 81.4% | 91.1% | 62.5% | 94.6% | 0 | 1 | 0 |
| AI only | 69.8% | 69.8% | 45% | 93.5% | 4 | 0 | 4 |
| AI, then rules | 90.1% | 93% | 71.1% | 96.8% | 4 | 1 | 4 |
| Rules, then AI | 0% | 0% | 0% | 0% | 0 | 0 | 734 |
| Rules, then AI, then rules | 0% | 0% | 0% | 0% | 0 | 0 | 734 |

| Kind of mistake | Errors | Rules only | AI only | AI, then rules | Rules, then AI | Rules, then AI, then rules |
|---|---|---|---|---|---|---|
| genitive_allomorph | 317 | 99.4% | 86.8% | 98.7% | 0.0% | 0.0% |
| ergative_allomorph | 304 | 100.0% | 95.1% | 98.0% | 0.0% | 0.0% |
| ladon_allomorph | 249 | 99.2% (+0.8% flagged) | 62.2% | 94.8% (+0.8% flagged) | 0.0% | 0.0% |
| missing_tsheg | 238 | 95.0% (+2.5% flagged) | 92.4% | 95.0% (+0.4% flagged) | 0.0% | 0.0% |
| honorific_mismatch | 224 | 33.9% (+47.8% flagged) | 55.4% | 63.8% (+19.2% flagged) | 0.0% | 0.0% |
| missing_ergative | 189 | 3.7% (+37.6% flagged) | 67.7% | 68.3% (+5.8% flagged) | 0.0% | 0.0% |
| shad_tsheg | 123 | 96.7% (+3.3% flagged) | 91.1% | 99.2% | 0.0% | 0.0% |
| concessive_allomorph | 101 | 100.0% | 24.8% | 98.0% | 0.0% | 0.0% |
| connective_allomorph | 96 | 100.0% | 20.8% | 100.0% | 0.0% | 0.0% |
| spelling | 90 | 76.7% (+4.4% flagged) | 50.0% | 82.2% (+1.1% flagged) | 0.0% | 0.0% |
| final_particle | 74 | 97.3% | 9.5% | 94.6% | 0.0% | 0.0% |
