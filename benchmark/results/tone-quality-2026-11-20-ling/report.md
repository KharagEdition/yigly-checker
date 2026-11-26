# Tone quality: tone-quality-2026-11-20-ling

Prompt versions (arms): `baseline` = origin/main (2fe1f73a6ef6, system prompt 1616 chars); `round1` = 08673ffd (f5ce88b813f6, system prompt 8607 chars); `compact` = working tree (459918135145, system prompt 2440 chars); `minimal` = working tree (50b321141254, system prompt 976 chars).

Each answer is 3 rewrites of one input in one tone. Judge scores are 0-100 per answer (RUBRICS.md §3b); **quality** is the plain average of the four. "Fact errors" is the share of single rewrites in which the judge found a fact added, dropped or changed. Auto columns are computed by code.

## English

| Arm | Model | Answers | Failed | Quality | Meaning | Tone fit | Naturalness | Variety | Fact errors | Auto: facts kept | Auto: variation difference | Auto: clichés added / answer | Auto: length ratio | Median s | In tokens | $ / 1,000 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| baseline | inclusionai/ling-3.0-flash | 91 | 3 | **64.4** | 64.2 | 64.3 | 66.4 | 62.5 | 44.7% | 88.7 | 59.1 | 0.2 | 1.3 | 2.1 | 535.3 | 0 |
| compact | inclusionai/ling-3.0-flash | 91 | 0 | **72** | 84.5 | 66.3 | 80.8 | 56.3 | 16.1% | 98.1 | 48.8 | 0.1 | 1.1 | 1.9 | 702.7 | 0 |
| minimal | inclusionai/ling-3.0-flash | 91 | 3 | **67** | 80.3 | 63.5 | 75.9 | 48.5 | 20.1% | 98.7 | 44.2 | 0.1 | 1.2 | 1.9 | 322.8 | 0 |
| round1 | inclusionai/ling-3.0-flash | 91 | 2 | **70.7** | 84.2 | 64.8 | 78 | 55.7 | 15.8% | 97.5 | 49.6 | 0.1 | 1.2 | 2.1 | 2244.3 | 0 |

### Per tone (quality · meaning / tone fit / naturalness / variety · fact errors · auto length ratio)

| Tone | baseline · inclusionai/ling-3.0-flash | compact · inclusionai/ling-3.0-flash | minimal · inclusionai/ling-3.0-flash | round1 · inclusionai/ling-3.0-flash |
|---|---|---|---|---|
| formal | **64.3** · 71.3/61.8/59.4/64.6 · 33.3% · ×1.4 | **75.3** · 88.5/76.6/80.4/55.7 · 9.3% · ×1.2 | **74.4** · 90.8/74.6/79.9/52.5 · 5.6% · ×1.2 | **71.6** · 81.5/73.6/74.2/57.3 · 20.4% · ×1.3 |
| simple | **71.6** · 79.2/70.4/83.8/53.1 · 23.1% · ×0.9 | **77.5** · 88.7/82.9/82.8/55.4 · 10.3% · ×1 | **69.2** · 85.2/68.7/81.6/41.2 · 12.8% · ×0.9 | **77.1** · 88.2/82.2/83.8/54.2 · 12.8% · ×1 |
| standard | **67.9** · 77.5/67.3/70/56.7 · 20.5% · ×1.1 | **76.8** · 86.5/78.8/82.8/59 · 15.4% · ×1.1 | **72** · 90.4/73.5/76.8/47.3 · 7.7% · ×1.1 | **78.3** · 91.5/79.4/81.6/60.5 · 2.6% · ×1.1 |
| longer | **63.3** · 50.6/71.3/61.7/69.8 · 66.7% · ×2.2 | **63.4** · 87.9/36.4/81.6/47.5 · 11.1% · ×1.3 | **56.7** · 76.3/38.3/71.6/40.4 · 30.6% · ×1.7 | **70.5** · 87.1/53.3/82.4/59.2 · 8.3% · ×1.4 |
| shorter | **67.8** · 54.6/72.8/78.5/65.4 · 63.9% · ×0.8 | **68.4** · 74.6/62.8/82.3/53.8 · 36.1% · ×0.8 | **64.8** · 65.3/68.8/74.8/50.4 · 44.4% · ×0.8 | **63.9** · 82.1/46.3/82.5/44.6 · 22.2% · ×0.9 |
| academic | **58.8** · 57.7/55/52.7/70 · 55.6% · ×1.6 | **76.2** · 83.9/78.8/78.2/63.8 · 11.1% · ×1.3 | **68.1** · 70.8/70.7/74/57.1 · 25% · ×1.3 | **71.5** · 80/73.6/70.1/62.3 · 25% · ×1.5 |
| funny | **55.2** · 51.5/51.4/60.2/57.7 · 60.6% · ×1.2 | **63.1** · 78.5/37.7/77/59.1 · 24.2% · ×1.1 | **59** · 76.1/41.3/69.7/49.1 · 24.2% · ×1.2 | **59.5** · 79.3/36.1/72.5/50 · 18.2% · ×1.2 |
