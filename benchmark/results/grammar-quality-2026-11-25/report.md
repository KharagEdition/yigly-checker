# Grammar + clarity (clarity data, blind judge): grammar-quality-2026-11-25

- `main`: ref:origin/main (0ad4f59cfdd5, system prompt 1589 chars)
- `g1-minimal`: file:benchmark/research/grammar-prompts/g1-minimal.mjs (00759c6ce1f3, system prompt 647 chars)
- `g2-kinds`: file:benchmark/research/grammar-prompts/g2-kinds.mjs (96313fc1cdaf, system prompt 888 chars)
- `g3-kinds-examples`: file:benchmark/research/grammar-prompts/g3-kinds-examples.mjs (e2ec515d899a, system prompt 1145 chars)
- `c2-light`: file:benchmark/research/grammar-prompts/c2-light.mjs (2098ecca67cb, system prompt 1072 chars)
- `c3-minimal`: file:benchmark/research/grammar-prompts/c3-minimal.mjs (9218ef745d56, system prompt 428 chars)
- `g5-main-english`: file:benchmark/research/grammar-prompts/g5-main-english.mjs (0b7b56fce26a, system prompt 504 chars)
- `c1-short`: file:benchmark/research/grammar-prompts/c1-short.mjs (3c9629a947a8, system prompt 972 chars)
- `g6-splices-pronouns`: file:benchmark/research/grammar-prompts/g6-splices-pronouns.mjs (210978822064, system prompt 1108 chars)

Judge scores 0-100 per answer (RUBRICS.md §1b); **quality** = average of errors fixed, clarity, meaning and voice. **Needless** = needless changes (0 none, 1 some, 2 many). **Facts changed** = share of answers where a fact, number, name or claim changed. Auto: must-keep items kept, word change from the input (0-100), length ratio, AI clichés added.

| Arm | Model | Answers | Failed | **Quality** | Errors fixed | Clarity | Meaning | Voice | Needless | Facts changed | Auto: kept | Auto: change | Auto: length | Auto: clichés | Median s | In tokens | Out tokens | $ / 1,000 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| c1-short | deepseek/deepseek-v4-flash | 62 | 0 | **95.2** | 99.8 | 86.9 | 96.6 | 97.6 | 0 | 3.2% | 97.6 | 26.2 | ×0.879 | 0 | 1.1 | 267.4 | 32.8 | 0.03 |
| c1-short | inclusionai/ling-3.0-flash | 62 | 0 | **92.8** | 99.4 | 88.1 | 89.5 | 94.3 | 0.1 | 14.5% | 93.1 | 33.8 | ×0.852 | 0 | 0.8 | 297.4 | 32.5 | 0.004 |
| c2-light | deepseek/deepseek-v4-flash | 62 | 0 | **93.9** | 99.8 | 79.6 | 97.7 | 98.4 | 0 | 1.6% | 98.4 | 22.3 | ×0.903 | 0 | 1.3 | 288.4 | 33.6 | 0.014 |
| c2-light | inclusionai/ling-3.0-flash | 62 | 0 | **94.1** | 99.5 | 89.2 | 92.2 | 95.6 | 0 | 11.3% | 93.5 | 31.4 | ×0.852 | 0 | 0.8 | 317.4 | 32.7 | 0.005 |
| c3-minimal | deepseek/deepseek-v4-flash | 62 | 0 | **93.9** | 99.7 | 87.7 | 93.9 | 94.4 | 0.2 | 9.7% | 97.3 | 33.1 | ×0.853 | 0 | 1.1 | 132.4 | 32 | 0.018 |
| c3-minimal | inclusionai/ling-3.0-flash | 62 | 0 | **92.2** | 99.5 | 86.5 | 90.2 | 92.6 | 0.2 | 9.7% | 91.9 | 34.2 | ×0.848 | 0 | 0.8 | 153.4 | 32.2 | 0.005 |
| main | deepseek/deepseek-v4-flash | 62 | 0 | **87.1** | 96.8 | 53.3 | 99.6 | 98.6 | 0 | 0% | 99.2 | 8.5 | ×0.972 | 0 | 1.4 | 486.4 | 48.9 | 0.034 |
| main | inclusionai/ling-3.0-flash | 62 | 0 | **86.9** | 97.2 | 51.5 | 99.7 | 99.3 | 0 | 0% | 99.2 | 6.2 | ×0.993 | 0 | 0.9 | 586.4 | 52.7 | 0.009 |

### By kind (quality · clarity · auto change)

| Kind | c1-short · deepseek/deepseek-v4-flash | c1-short · inclusionai/ling-3.0-flash | c2-light · deepseek/deepseek-v4-flash | c2-light · inclusionai/ling-3.0-flash | c3-minimal · deepseek/deepseek-v4-flash | c3-minimal · inclusionai/ling-3.0-flash | main · deepseek/deepseek-v4-flash | main · inclusionai/ling-3.0-flash |
|---|---|---|---|---|---|---|---|---|
| wordy | **96.7** · 90 · 43 | **95.8** · 95 · 53 | **93.5** · 75.9 · 36.5 | **95.9** · 94.4 · 51.6 | **96** · 89 · 45.5 | **94.8** · 90.6 · 52.5 | **83.6** · 34.4 · 15.9 | **79.4** · 17.5 · 3.4 |
| tangled | **93.3** · 80.7 · 41.1 | **90.5** · 84.7 · 49.3 | **90.7** · 67.9 · 33.7 | **91.4** · 86.4 · 43.6 | **94.8** · 85.4 · 45.1 | **91.3** · 83.6 · 45.3 | **80** · 20 · 3.7 | **82** · 27.9 · 7.9 |
| passive | **94** · 78 · 37.6 | **92.8** · 87 · 52.4 | **92.3** · 75 · 35 | **92.8** · 87 · 52.4 | **95.5** · 87 · 61.2 | **93** · 81 · 57.2 | **83.3** · 33 · 4.2 | **82** · 28 · 0.8 |
| vague | **92.6** · 84 · 21.2 | **85.3** · 73.4 · 49.8 | **84.7** · 44 · 8.8 | **91.4** · 82 · 39.6 | **91** · 83 · 25.2 | **82.5** · 70 · 38.2 | **81.5** · 26 · 0.8 | **81.3** · 25 · 0 |
| errors | **95.3** · 90.6 · 24.7 | **94.3** · 91.1 · 26.1 | **97.1** · 90 · 25.1 | **95.6** · 90 · 25.4 | **95.1** · 91.1 · 25.6 | **95.6** · 90 · 25 | **94.4** · 85.6 · 23.9 | **94** · 84.8 · 23.8 |
| clear | **96.8** · 93 · 2.7 | **95.5** · 93.5 · 3.8 | **97.1** · 94 · 2.2 | **97.5** · 95 · 1.3 | **92.5** · 86 · 9.6 | **95.5** · 93.5 · 3.8 | **98.8** · 98.5 · 0.8 | **99.6** · 100 · 0 |
| facts | **96** · 85 · 28.8 | **95** · 88 · 34.2 | **96** · 84 · 26.8 | **94.8** · 88 · 32.2 | **95.8** · 94 · 42.4 | **92.3** · 92 · 46.8 | **83.5** · 38 · 8 | **81.3** · 29 · 3 |
| casual | **95.3** · 90 · 17.8 | **78.1** · 76.3 · 31.3 | **93.4** · 86.3 · 15 | **80.6** · 78.8 · 31.5 | **81.3** · 78.8 · 30.3 | **75.3** · 71.3 · 37.5 | **87.8** · 72.5 · 12.5 | **93.4** · 80 · 10.8 |
| technical | **97.2** · 88.8 · 27.8 | **96.9** · 88.8 · 28.5 | **96.6** · 86.3 · 21 | **97.5** · 90 · 27.5 | **97.8** · 91.3 · 28.5 | **97.2** · 90 · 30.3 | **82.5** · 37.5 · 6 | **80.9** · 31.3 · 2 |
| list | **97.1** · 88.3 · 27.3 | **97.5** · 90 · 24 | **96.3** · 85 · 21 | **97.5** · 90 · 24 | **97.5** · 90 · 34 | **93.8** · 88.3 · 25.7 | **88.3** · 53.3 · 3.3 | **88.3** · 53.3 · 3.3 |
| mixed-script | **89.4** · 72.5 · 22 | **96.9** · 90 · 29.5 | **89.4** · 72.5 · 22 | **96.9** · 90 · 29.5 | **95** · 87.5 · 32.5 | **96.9** · 90 · 29.5 | **72.5** · 25 · 1.5 | **76.3** · 40 · 4.5 |
