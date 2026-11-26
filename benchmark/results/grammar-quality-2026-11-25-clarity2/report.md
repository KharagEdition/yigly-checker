# Grammar + clarity (clarity data, blind judge): grammar-quality-2026-11-25-clarity2

- `c2-light`: file:benchmark/research/grammar-prompts/c2-light.mjs (2098ecca67cb, system prompt 1072 chars)
- `c4-light-keep`: file:benchmark/research/grammar-prompts/c4-light-keep.mjs (8a8963216e2b, system prompt 1285 chars)

Judge scores 0-100 per answer (RUBRICS.md §1b); **quality** = average of errors fixed, clarity, meaning and voice. **Needless** = needless changes (0 none, 1 some, 2 many). **Facts changed** = share of answers where a fact, number, name or claim changed. Auto: must-keep items kept, word change from the input (0-100), length ratio, AI clichés added.

| Arm | Model | Answers | Failed | **Quality** | Errors fixed | Clarity | Meaning | Voice | Needless | Facts changed | Auto: kept | Auto: change | Auto: length | Auto: clichés | Median s | In tokens | Out tokens | $ / 1,000 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| c2-light | deepseek/deepseek-v4-flash | 62 | 0 | **94.8** | 100 | 80.6 | 99.4 | 99.2 | 0 | 0% | 100 | 21.6 | ×0.899 | 0 | 1.9 | 288.4 | 33.5 | 0.015 |
| c2-light | inclusionai/ling-3.0-flash | 62 | 0 | **94.3** | 99.6 | 86.9 | 94.3 | 96.3 | 0.1 | 6.5% | 93.5 | 31.2 | ×0.855 | 0 | 0.9 | 317.4 | 32.7 | 0.005 |
| c4-light-keep | deepseek/deepseek-v4-flash | 62 | 0 | **94.1** | 99.7 | 79.4 | 98.8 | 98.6 | 0 | 0% | 98.4 | 20.6 | ×0.903 | 0 | 1.9 | 343.4 | 33.6 | 0.02 |
| c4-light-keep | inclusionai/ling-3.0-flash | 62 | 0 | **94** | 99.7 | 85.9 | 93.8 | 96.5 | 0.1 | 8.1% | 94.7 | 30.6 | ×0.858 | 0 | 0.9 | 373.4 | 32.8 | 0.005 |

### By kind (quality · clarity · auto change)

| Kind | c2-light · deepseek/deepseek-v4-flash | c2-light · inclusionai/ling-3.0-flash | c4-light-keep · deepseek/deepseek-v4-flash | c4-light-keep · inclusionai/ling-3.0-flash |
|---|---|---|---|---|
| wordy | **93** · 75 · 38.6 | **94.1** · 85.9 · 51.3 | **92.8** · 74.4 · 38.3 | **94.3** · 84.6 · 49 |
| tangled | **90.5** · 63.6 · 31.6 | **91.6** · 87.9 · 43.6 | **88.4** · 59.3 · 29.6 | **90.5** · 82.9 · 44.4 |
| passive | **93.3** · 73 · 35 | **94.3** · 87 · 52.4 | **91** · 64 · 25.8 | **94.3** · 87 · 52.4 |
| vague | **88** · 53 · 8.8 | **92.8** · 74 · 39.6 | **91.3** · 66 · 9.8 | **91.8** · 70 · 36.2 |
| errors | **96.4** · 86.1 · 23.9 | **95.1** · 86.1 · 25.4 | **96.4** · 86.1 · 23.9 | **93.8** · 85.6 · 25.4 |
| clear | **99.9** · 100 · 1.3 | **97.5** · 96.5 · 1.3 | **97.9** · 97 · 1.3 | **97.9** · 97 · 1.3 |
| facts | **95.7** · 84.8 · 24.8 | **94.5** · 86 · 31.2 | **95.6** · 84.4 · 24 | **94.5** · 86 · 30.8 |
| casual | **95.9** · 87.5 · 15 | **84.1** · 75 · 28.8 | **96.6** · 88.8 · 13.5 | **84.1** · 75 · 28.8 |
| technical | **96.5** · 86 · 21 | **96.6** · 88.3 · 28.5 | **97.6** · 90.3 · 23.8 | **96.8** · 89.3 · 27.5 |
| list | **96.1** · 84.3 · 21 | **97.8** · 91.3 · 24 | **94.6** · 78.3 · 17.3 | **97.8** · 91.3 · 24 |
| mixed-script | **95.6** · 87.5 · 16.5 | **97.8** · 91 · 29.5 | **89.4** · 72.5 · 18 | **97.8** · 91 · 29.5 |
