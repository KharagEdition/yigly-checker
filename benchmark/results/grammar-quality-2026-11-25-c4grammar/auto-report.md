# Grammar quality (grammar data, scored by code): grammar-quality-2026-11-25-c4grammar

- `c4-light-keep`: file:benchmark/research/grammar-prompts/c4-light-keep.mjs (8a8963216e2b, system prompt 1285 chars)

**F0.5** = the standard grammar-correction score (precision counts twice as much as recall). **Exact** = share of texts with errors fixed exactly as the reference. **Recall (lenient)** = share of errors whose wrong form is gone, however it was fixed (an upper bound: one reference misses other valid fixes). **Clean changed** = share of the error-free texts the prompt changed (lower is better). A failed reply counts as the text returned unchanged.

| Arm | Model | Answers | Failed | **F0.5** | Precision | Recall | Recall (lenient) | Exact | Clean changed | Minimal edit | Median s | In tokens | Out tokens | $ / 1,000 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| c4-light-keep | deepseek/deepseek-v4-flash | 354 | 0 | **95.8** | 98.9 | 85.2 | 93.7 | 59.9 | 18.8% | 99.2 | 1.8 | 389.1 | 82.9 | 0.035 |
| c4-light-keep | inclusionai/ling-3.0-flash | 354 | 0 | **88.8** | 92.8 | 75.7 | 97.2 | 41.6 | 53.1% | 97.3 | 0.9 | 419.4 | 82.9 | 0.009 |

### By length (F0.5 · exact)

| Arm | short | medium | long |
|---|---|---|---|
| c4-light-keep · deepseek/deepseek-v4-flash | 98.6 · 87.9 | 96.7 · 57.5 | 94.2 · 34.4 |
| c4-light-keep · inclusionai/ling-3.0-flash | 95 · 79.8 | 89.2 · 35.4 | 86.3 · 10.4 |
