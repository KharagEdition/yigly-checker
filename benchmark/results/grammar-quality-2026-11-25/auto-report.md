# Grammar quality (grammar data, scored by code): grammar-quality-2026-11-25

- `main`: ref:origin/main (0ad4f59cfdd5, system prompt 1589 chars)
- `g1-minimal`: file:benchmark/research/grammar-prompts/g1-minimal.mjs (00759c6ce1f3, system prompt 647 chars)
- `g2-kinds`: file:benchmark/research/grammar-prompts/g2-kinds.mjs (96313fc1cdaf, system prompt 888 chars)
- `g3-kinds-examples`: file:benchmark/research/grammar-prompts/g3-kinds-examples.mjs (e2ec515d899a, system prompt 1145 chars)
- `c2-light`: file:benchmark/research/grammar-prompts/c2-light.mjs (2098ecca67cb, system prompt 1072 chars)
- `c3-minimal`: file:benchmark/research/grammar-prompts/c3-minimal.mjs (9218ef745d56, system prompt 428 chars)
- `g5-main-english`: file:benchmark/research/grammar-prompts/g5-main-english.mjs (0b7b56fce26a, system prompt 504 chars)
- `c1-short`: file:benchmark/research/grammar-prompts/c1-short.mjs (3c9629a947a8, system prompt 972 chars)
- `g6-splices-pronouns`: file:benchmark/research/grammar-prompts/g6-splices-pronouns.mjs (210978822064, system prompt 1108 chars)

**F0.5** = the standard grammar-correction score (precision counts twice as much as recall). **Exact** = share of texts with errors fixed exactly as the reference. **Recall (lenient)** = share of errors whose wrong form is gone, however it was fixed (an upper bound: one reference misses other valid fixes). **Clean changed** = share of the error-free texts the prompt changed (lower is better). A failed reply counts as the text returned unchanged.

| Arm | Model | Answers | Failed | **F0.5** | Precision | Recall | Recall (lenient) | Exact | Clean changed | Minimal edit | Median s | In tokens | Out tokens | $ / 1,000 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| c1-short | deepseek/deepseek-v4-flash | 354 | 0 | **94.4** | 97 | 85.5 | 96.4 | 48.4 | 50% | 98.9 | 1.7 | 313.1 | 83 | 0.044 |
| c1-short | inclusionai/ling-3.0-flash | 354 | 0 | **84.1** | 86.8 | 74.7 | 98.5 | 35.1 | 62.5% | 96.6 | 1 | 343.4 | 82.9 | 0.009 |
| c2-light | deepseek/deepseek-v4-flash | 354 | 0 | **95.9** | 99 | 85 | 93.8 | 58.4 | 21.9% | 99.3 | 1.7 | 334.1 | 82.9 | 0.027 |
| c2-light | inclusionai/ling-3.0-flash | 354 | 0 | **88.2** | 91.7 | 76.6 | 97.8 | 40.1 | 56.3% | 97.3 | 0.9 | 363.4 | 82.9 | 0.01 |
| c3-minimal | deepseek/deepseek-v4-flash | 354 | 1 | **87** | 89 | 80.1 | 96.9 | 37.9 | 68.8% | 97.3 | 1.5 | 178.1 | 82.3 | 0.032 |
| c3-minimal | inclusionai/ling-3.0-flash | 354 | 0 | **86.8** | 90.4 | 74.9 | 97.6 | 40.1 | 53.1% | 97 | 1 | 199.4 | 82.8 | 0.01 |
| g1-minimal | deepseek/deepseek-v4-flash | 354 | 3 | **94.9** | 99.5 | 80 | 85 | 59.6 | 12.5% | 99.4 | 1.5 | 227.1 | 82.9 | 0.036 |
| g1-minimal | inclusionai/ling-3.0-flash | 354 | 0 | **94.7** | 99.7 | 78.9 | 85.9 | 54.3 | 6.3% | 98.9 | 1 | 253.4 | 83.4 | 0.01 |
| g2-kinds | deepseek/deepseek-v4-flash | 354 | 0 | **95.8** | 99.7 | 82.8 | 87 | 62.1 | 6.3% | 99.3 | 1.5 | 289.1 | 82.9 | 0.042 |
| g2-kinds | inclusionai/ling-3.0-flash | 354 | 0 | **95.4** | 99.5 | 82 | 89.7 | 57.5 | 12.5% | 99.3 | 0.9 | 316.4 | 83.4 | 0.01 |
| g3-kinds-examples | deepseek/deepseek-v4-flash | 354 | 5 | **95.2** | 99.7 | 80.6 | 84.9 | 60.6 | 6.3% | 99.4 | 1.6 | 351.1 | 82.9 | 0.029 |
| g3-kinds-examples | inclusionai/ling-3.0-flash | 354 | 0 | **95.4** | 99.5 | 81.9 | 91.2 | 57.8 | 12.5% | 99.2 | 1 | 382.4 | 83.5 | 0.01 |
| g4-kinds-runons | deepseek/deepseek-v4-flash | 354 | 0 | **96** | 99.6 | 83.7 | 88.5 | 62.4 | 9.4% | 99.5 | 1.9 | 298.1 | 82.9 | 0.047 |
| g4-kinds-runons | inclusionai/ling-3.0-flash | 354 | 0 | **95.7** | 99.6 | 82.7 | 90.8 | 56.8 | 9.4% | 99.3 | 0.9 | 325.4 | 83.5 | 0.009 |
| g5-main-english | deepseek/deepseek-v4-flash | 354 | 2 | **95.7** | 99.9 | 82.1 | 87.6 | 61.5 | 3.1% | 99.4 | 2.1 | 188.1 | 82.9 | 0.036 |
| g5-main-english | inclusionai/ling-3.0-flash | 354 | 0 | **95.3** | 99.7 | 80.7 | 89.8 | 55.6 | 6.3% | 99.1 | 0.9 | 209.4 | 83.4 | 0.009 |
| g6-splices-pronouns | deepseek/deepseek-v4-flash | 354 | 0 | **96** | 99.5 | 84.3 | 90.6 | 64 | 12.5% | 99.5 | 1.6 | 350.1 | 83 | 0.029 |
| g6-splices-pronouns | inclusionai/ling-3.0-flash | 354 | 0 | **95.2** | 99.1 | 82.1 | 91.8 | 56.8 | 21.9% | 99.2 | 1 | 377.4 | 83.6 | 0.009 |
| main | deepseek/deepseek-v4-flash | 354 | 0 | **96** | 99.4 | 84.5 | 92.4 | 59.9 | 15.6% | 99.4 | 1.9 | 532.1 | 96.2 | 0.048 |
| main | inclusionai/ling-3.0-flash | 354 | 0 | **95.6** | 99.6 | 82.4 | 91.5 | 55.6 | 9.4% | 99.4 | 1.1 | 632.4 | 98.3 | 0.013 |

### By length (F0.5 · exact)

| Arm | short | medium | long |
|---|---|---|---|
| c1-short · deepseek/deepseek-v4-flash | 97.8 · 85.9 | 93.7 · 39.4 | 93.9 · 21.9 |
| c1-short · inclusionai/ling-3.0-flash | 91.3 · 75.8 | 86.1 · 26.8 | 79.9 · 4.2 |
| c2-light · deepseek/deepseek-v4-flash | 98.7 · 89.9 | 96.6 · 55.1 | 94.3 · 30.2 |
| c2-light · inclusionai/ling-3.0-flash | 96 · 79.8 | 88.7 · 33.9 | 85.1 · 7.3 |
| c3-minimal · deepseek/deepseek-v4-flash | 88.3 · 74.7 | 86.7 · 26.8 | 86.9 · 14.6 |
| c3-minimal · inclusionai/ling-3.0-flash | 93.6 · 79.8 | 88.2 · 31.5 | 83.3 · 10.4 |
| g1-minimal · deepseek/deepseek-v4-flash | 98.4 · 89.9 | 95.9 · 59.8 | 92.7 · 28.1 |
| g1-minimal · inclusionai/ling-3.0-flash | 97.3 · 83.8 | 95.4 · 54.3 | 93.3 · 24 |
| g2-kinds · deepseek/deepseek-v4-flash | 98.1 · 88.9 | 96.3 · 61.4 | 94.7 · 35.4 |
| g2-kinds · inclusionai/ling-3.0-flash | 98.1 · 87.9 | 96.1 · 58.3 | 94 · 25 |
| g3-kinds-examples · deepseek/deepseek-v4-flash | 98.6 · 89.9 | 96.4 · 61.4 | 93 · 29.2 |
| g3-kinds-examples · inclusionai/ling-3.0-flash | 98.2 · 88.9 | 95.7 · 55.9 | 94.2 · 28.1 |
| g4-kinds-runons · deepseek/deepseek-v4-flash | 98.6 · 90.9 | 96.6 · 61.4 | 94.6 · 34.4 |
| g4-kinds-runons · inclusionai/ling-3.0-flash | 98.2 · 88.9 | 96.2 · 55.1 | 94.4 · 26 |
| g5-main-english · deepseek/deepseek-v4-flash | 98.4 · 88.9 | 96.7 · 61.4 | 94 · 33.3 |
| g5-main-english · inclusionai/ling-3.0-flash | 97.7 · 85.9 | 95.6 · 53.5 | 94.2 · 27.1 |
| g6-splices-pronouns · deepseek/deepseek-v4-flash | 98.7 · 90.9 | 97 · 63.8 | 94.3 · 36.5 |
| g6-splices-pronouns · inclusionai/ling-3.0-flash | 98.2 · 88.9 | 96.2 · 57.5 | 93.3 · 22.9 |
| main · deepseek/deepseek-v4-flash | 98.6 · 88.9 | 97.1 · 57.5 | 94.2 · 33.3 |
| main · inclusionai/ling-3.0-flash | 98.4 · 88.9 | 96.4 · 52.8 | 94 · 25 |
