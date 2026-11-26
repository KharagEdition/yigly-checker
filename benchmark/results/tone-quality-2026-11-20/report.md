# Tone quality: tone-quality-2026-11-20

Prompt versions (arms): `baseline` = origin/main (2fe1f73a6ef6, system prompt 1616 chars); `new` = working tree (f5ce88b813f6, system prompt 8607 chars).

Each answer is 3 rewrites of one input in one tone. Judge scores are 0-100 per answer (RUBRICS.md §3b); **quality** is the plain average of the four. "Fact errors" is the share of single rewrites in which the judge found a fact added, dropped or changed. Auto columns are computed by code.

## English

| Arm | Model | Answers | Failed | Quality | Meaning | Tone fit | Naturalness | Variety | Fact errors | Auto: facts kept | Auto: variation difference | Auto: clichés added / answer | Auto: length ratio | Median s | In tokens | $ / 1,000 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| baseline | deepseek/deepseek-v4.1-flash | 84 | 0 | **72.7** | 74.7 | 76.2 | 70.8 | 69.2 | 39.7% | 92.3 | 60.8 | 0.3 | 1.5 | 2.2 | 465.8 | 0.1 |
| baseline | inclusionai/ling-3.0-flash | 84 | 0 | **66.7** | 69.7 | 65.1 | 67.2 | 64.7 | 44.8% | 89.5 | 59.3 | 0.2 | 1.3 | 2.0 | 535.5 | 0 |
| new | deepseek/deepseek-v4.1-flash | 84 | 0 | **79.6** | 94.5 | 74.4 | 85.4 | 64 | 5.2% | 99.8 | 49.9 | 0 | 1.2 | 1.9 | 2134.8 | 0.1 |
| new | gemini-3.8-flash | 84 | 0 | **80.8** | 85.2 | 80.4 | 80.2 | 77.5 | 19% | 99.3 | 66.9 | 0 | 1.3 | 3.6 | 2144 | 2.5 |
| new | inclusionai/ling-3.0-flash | 84 | 0 | **72.2** | 87 | 62.1 | 80.3 | 59.3 | 17.9% | 97.7 | 50.2 | 0.1 | 1.2 | 2.0 | 2244.5 | 0 |

### Per tone (quality · meaning / tone fit / naturalness / variety · fact errors · auto length ratio)

| Tone | baseline · deepseek/deepseek-v4.1-flash | baseline · inclusionai/ling-3.0-flash | new · deepseek/deepseek-v4.1-flash | new · gemini-3.8-flash | new · inclusionai/ling-3.0-flash |
|---|---|---|---|---|---|
| formal | **67.2** · 82.6/61.2/56.6/68.3 · 27.5% · ×1.5 | **63.3** · 73.7/57.2/55.9/66.2 · 41.2% · ×1.4 | **82.8** · 97.1/82.8/88.1/62.9 · 3.9% · ×1.2 | **81.9** · 87.4/84.4/79.5/76.1 · 9.8% · ×1.3 | **76.5** · 89.9/75.2/76.9/63.8 · 11.8% · ×1.3 |
| simple | **83.5** · 87.8/90/89.5/66.9 · 13.9% · ×1 | **74** · 88.2/69.4/85.8/52.5 · 11.1% · ×1 | **86.1** · 93.6/92.6/86.3/72.2 · 5.6% · ×1.1 | **84.2** · 89.3/85.9/84.3/77.3 · 11.1% · ×1.1 | **76.7** · 89.2/79.8/85.2/52.8 · 13.9% · ×1 |
| standard | **82.6** · 93.8/82.3/84.3/70.1 · 2.8% · ×1.1 | **72.2** · 79.5/70/73.5/65.7 · 30.6% · ×1.2 | **80.6** · 97.3/81.2/87.5/56.5 · 2.8% · ×1.1 | **84.8** · 89.7/86/84.3/79.2 · 11.1% · ×1.1 | **80.1** · 88/81.2/83.4/67.9 · 13.9% · ×1.1 |
| longer | **63.9** · 50/74.1/66.5/65.1 · 81.8% · ×2.6 | **60.5** · 52.1/67.5/59.5/62.9 · 69.7% · ×2.2 | **71.9** · 94.1/56.8/75/61.5 · 3% · ×1.5 | **79** · 74.2/83.7/77.8/80.5 · 48.5% · ×2 | **66.5** · 90.7/37.7/83.2/54.5 · 12.1% · ×1.4 |
| shorter | **77.6** · 63.2/89.4/85.1/72.7 · 66.7% · ×0.7 | **72.7** · 62/75.3/80.5/73 · 60.6% · ×0.8 | **74.2** · 90.8/64/87.3/54.5 · 15.2% · ×0.8 | **74.7** · 85.8/59.5/80.5/72.9 · 18.2% · ×0.9 | **64.3** · 85.9/43.6/85.1/42.5 · 21.2% · ×0.9 |
| academic | **60.5** · 66/60.8/49.2/66.1 · 57.6% · ×1.8 | **60** · 62.1/59.9/49.1/68.8 · 57.6% · ×1.6 | **81.2** · 95.4/72.6/86.5/70.2 · 3% · ×1.3 | **77.7** · 80.8/79.4/72.5/78.2 · 27.3% · ×1.4 | **73.2** · 79.9/73.6/66.1/73.2 · 30.3% · ×1.5 |
| funny | **75.1** · 72.3/82.3/69/76.7 · 40% · ×1.8 | **64.5** · 64.9/58.9/70.3/63.9 · 50% · ×1.3 | **77.9** · 91.8/62.7/85.6/71.5 · 3.3% · ×1.4 | **82.4** · 87.3/80.8/81.8/79.5 · 13.3% · ×1.3 | **63.7** · 83.3/30.2/83.3/57.9 · 26.7% · ×1.2 |

## Tibetan (provisional: cases and judging not checked by a native speaker)

| Arm | Model | Answers | Failed | Quality | Meaning | Tone fit | Naturalness | Variety | Fact errors | Auto: facts kept | Auto: variation difference | Auto: clichés added / answer | Auto: length ratio | Median s | In tokens | $ / 1,000 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| baseline | deepseek/deepseek-v4.1-flash-1017 | 15 | 0 | **63.7** | 70.5 | 66.7 | 66 | 51.7 | 48.9% | 100 | 30.3 | - | 1.5 | 3.3 | 581.8 | 0.2 |
| new | deepseek/deepseek-v4.1-flash-1017 | 15 | 0 | **67.8** | 87.1 | 63 | 67.5 | 53.7 | 20% | 100 | 28.8 | - | 1.3 | 4.4 | 2250.8 | 0.2 |

### Per tone (quality · meaning / tone fit / naturalness / variety · fact errors · auto length ratio)

| Tone | baseline · deepseek/deepseek-v4.1-flash-1017 | new · deepseek/deepseek-v4.1-flash-1017 |
|---|---|---|
| formal | **63.9** · 93.3/65/64/33.3 · 0% · ×1.2 | **66.5** · 92.7/60/66.7/46.7 · 0% · ×1.2 |
| simple | **64.5** · 74/56.5/75/52.5 · 50% · ×1 | **76.9** · 90/72.5/75/70 · 16.7% · ×1 |
| standard | **78.5** · 90/80/79/65 · 16.7% · ×1.1 | **75.3** · 100/81/75/45 · 0% · ×1.2 |
| longer | **46.3** · 40/50/57.5/37.5 · 100% · ×2.9 | **61.8** · 83.5/45/58.5/60 · 33.3% · ×1.6 |
| shorter | **72.9** · 65/86.5/82.5/57.5 · 66.7% · ×0.8 | **66** · 87.5/57.5/79/40 · 16.7% · ×0.9 |
| academic | **62.5** · 65/67.5/55/62.5 · 66.7% · ×1.5 | **65.5** · 84/61.5/56.5/60 · 33.3% · ×1.4 |
| funny | **57.5** · 55/62.5/50/62.5 · 66.7% · ×2.7 | **63.5** · 69/65/62.5/57.5 · 50% · ×1.8 |
