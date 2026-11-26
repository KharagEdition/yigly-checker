# Tone quality: tone-quality-2026-11-20-round2

Prompt versions (arms): `baseline` = origin/main (2fe1f73a6ef6, system prompt 1616 chars); `new` = working tree (9cdb2d76a130, system prompt 9336 chars).

Each answer is 3 rewrites of one input in one tone. Judge scores are 0-100 per answer (RUBRICS.md §3b); **quality** is the plain average of the four. "Fact errors" is the share of single rewrites in which the judge found a fact added, dropped or changed. Auto columns are computed by code.

## English

| Arm | Model | Answers | Failed | Quality | Meaning | Tone fit | Naturalness | Variety | Fact errors | Auto: facts kept | Auto: variation difference | Auto: clichés added / answer | Auto: length ratio | Median s | In tokens | $ / 1,000 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| baseline | deepseek/deepseek-v4.1-flash | 84 | 0 | **72.5** | 74.8 | 76 | 72 | 67.1 | 35.3% | 92.3 | 60.8 | 0.3 | 1.5 | 2.2 | 465.8 | 0.1 |
| baseline | inclusionai/ling-3.0-flash | 84 | 0 | **66.6** | 68.9 | 65.8 | 68.8 | 62.7 | 39.7% | 89.5 | 59.3 | 0.2 | 1.3 | 2.0 | 535.5 | 0 |
| new | deepseek/deepseek-v4.1-flash | 84 | 0 | **75.6** | 92.8 | 70.4 | 78.7 | 60.5 | 5.2% | 100 | 51.5 | 0 | 1.3 | 2.3 | 2384.8 | 0.1 |
| new | gemini-3.8-flash | 84 | 0 | **77.9** | 83.6 | 78.9 | 76.7 | 72.6 | 17.1% | 100 | 68 | 0.1 | 1.4 | 3.5 | 2392 | 2.7 |
| new | inclusionai/ling-3.0-flash | 84 | 0 | **69.4** | 82.8 | 62.1 | 74.6 | 58.3 | 18.3% | 98.6 | 54.1 | 0.1 | 1.3 | 2.1 | 2495.5 | 0 |

### Per tone (quality · meaning / tone fit / naturalness / variety · fact errors · auto length ratio)

| Tone | baseline · deepseek/deepseek-v4.1-flash | baseline · inclusionai/ling-3.0-flash | new · deepseek/deepseek-v4.1-flash | new · gemini-3.8-flash | new · inclusionai/ling-3.0-flash |
|---|---|---|---|---|---|
| formal | **69.5** · 83.4/68.1/63.1/63.5 · 17.6% · ×1.5 | **65.2** · 75.2/62.1/61.6/61.8 · 29.4% · ×1.4 | **77.6** · 95.3/74.1/80.1/61.1 · 2% · ×1.3 | **79.2** · 87.1/80.4/76.3/73 · 11.8% · ×1.4 | **70.9** · 84.2/71.7/69.1/58.5 · 15.7% · ×1.4 |
| simple | **80.9** · 87.3/86.7/85.3/64.2 · 13.9% · ×1 | **70.6** · 83.7/67.1/81.8/49.9 · 13.9% · ×1 | **78.8** · 93.5/81/75.7/64.8 · 2.8% · ×1.2 | **80.6** · 83.8/84.2/79.8/74.5 · 13.9% · ×1.1 | **76** · 88.9/75.7/79.8/59.6 · 5.6% · ×1.1 |
| standard | **79.3** · 92.7/80.8/81.4/62.3 · 2.8% · ×1.1 | **72.9** · 82.7/72.6/75.1/61.4 · 19.4% · ×1.2 | **77.1** · 94.9/78.4/79/56.3 · 0% · ×1.1 | **82.8** · 89.8/85.6/82.8/73 · 5.6% · ×1.2 | **74** · 88.1/71.7/75.2/61 · 8.3% · ×1.1 |
| longer | **63.2** · 49/67.3/65.4/71.1 · 75.8% · ×2.6 | **60.5** · 49.1/65.5/61.6/65.9 · 69.7% · ×2.2 | **73.4** · 90.8/63.9/74.4/64.5 · 6.1% · ×1.6 | **72.6** · 71.1/78.5/68.5/72.3 · 39.4% · ×2.1 | **67.4** · 86.1/42.7/82.4/58.5 · 15.2% · ×1.6 |
| shorter | **75.2** · 63.1/87.1/81/69.5 · 57.6% · ×0.7 | **68.5** · 58.1/72.7/76.3/66.8 · 60.6% · ×0.8 | **73.5** · 85.8/72.7/81.5/54 · 18.2% · ×0.8 | **75.3** · 82.4/72.6/78.2/67.8 · 15.2% · ×0.9 | **66.7** · 77.3/60.9/83.9/44.8 · 27.3% · ×0.8 |
| academic | **65.1** · 70.1/63.2/59.5/67.7 · 45.5% · ×1.8 | **63.9** · 65.6/62.4/58.4/69.1 · 48.5% · ×1.6 | **73.8** · 96.1/55.6/80.3/63 · 3% · ×1.3 | **75.6** · 82/73.5/71.8/75.3 · 21.2% · ×1.5 | **69.8** · 77.8/67.9/64.3/69 · 21.2% · ×1.6 |
| funny | **74.5** · 70/82/71/75.1 · 50% · ×1.8 | **63.9** · 61.3/58.7/69.2/66.2 · 46.7% · ×1.3 | **73** · 91/62.7/79.4/59 · 6.7% · ×1.4 | **78.3** · 86.7/75.4/79.2/72 · 16.7% · ×1.4 | **58.6** · 74.3/34.5/70/55.5 · 40% · ×1.3 |

## Tibetan (provisional: cases and judging not checked by a native speaker)

| Arm | Model | Answers | Failed | Quality | Meaning | Tone fit | Naturalness | Variety | Fact errors | Auto: facts kept | Auto: variation difference | Auto: clichés added / answer | Auto: length ratio | Median s | In tokens | $ / 1,000 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| baseline | deepseek/deepseek-v4.1-flash-1017 | 15 | 0 | **58.8** | 69.7 | 61.3 | 61.3 | 42.7 | 44.4% | 100 | 30.3 | - | 1.5 | 3.3 | 581.8 | 0.2 |
| new | deepseek/deepseek-v4.1-flash-1017 | 15 | 0 | **56.4** | 71.3 | 58 | 54.3 | 42 | 31.1% | 97.8 | 33.9 | - | 1.5 | 4.4 | 2500.8 | 0.2 |

### Per tone (quality · meaning / tone fit / naturalness / variety · fact errors · auto length ratio)

| Tone | baseline · deepseek/deepseek-v4.1-flash-1017 | new · deepseek/deepseek-v4.1-flash-1017 |
|---|---|---|
| formal | **58.8** · 88.3/60/58.3/28.3 · 0% · ×1.2 | **40.4** · 50/41.7/38.3/31.7 · 44.4% · ×1.9 |
| simple | **61.3** · 75/52.5/72.5/45 · 33.3% · ×1 | **63.1** · 65/65/67.5/55 · 50% · ×1.1 |
| standard | **71.3** · 85/72.5/80/47.5 · 16.7% · ×1.1 | **72.5** · 95/80/77.5/37.5 · 0% · ×1.1 |
| longer | **44.4** · 47.5/47.5/52.5/30 · 100% · ×2.9 | **50.6** · 67.5/50/40/45 · 33.3% · ×2.4 |
| shorter | **63.8** · 57.5/75/72.5/50 · 66.7% · ×0.8 | **65** · 75/70/72.5/42.5 · 33.3% · ×0.8 |
| academic | **56.3** · 65/62.5/47.5/50 · 66.7% · ×1.5 | **53.1** · 87.5/52.5/37.5/35 · 0% · ×1.2 |
| funny | **55.6** · 60/60/47.5/55 · 50% · ×2.7 | **58.1** · 70/55/55/52.5 · 50% · ×1.9 |
