# Tone quality: tone-quality-2026-11-20-bo

Prompt versions (arms): `baseline` = origin/main (2fe1f73a6ef6, system prompt 1616 chars); `round1` = 08673ffd (f5ce88b813f6, system prompt 8607 chars); `compact` = working tree (459918135145, system prompt 2151 chars).

Each answer is 3 rewrites of one input in one tone. Judge scores are 0-100 per answer (RUBRICS.md §3b); **quality** is the plain average of the four. "Fact errors" is the share of single rewrites in which the judge found a fact added, dropped or changed. Auto columns are computed by code.

## Tibetan (provisional: cases and judging not checked by a native speaker)

| Arm | Model | Answers | Failed | Quality | Meaning | Tone fit | Naturalness | Variety | Fact errors | Auto: facts kept | Auto: variation difference | Auto: clichés added / answer | Auto: length ratio | Median s | In tokens | $ / 1,000 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| baseline | deepseek/deepseek-v4.1-flash-1017 | 15 | 0 | **64** | 73 | 66 | 67.3 | 49.7 | 37.8% | 100 | 31.3 | - | 1.4 | 3.3 | 581.8 | 0.2 |
| compact | deepseek/deepseek-v4.1-flash-1017 | 15 | 0 | **63.7** | 89.3 | 59.3 | 68 | 38 | 4.4% | 100 | 19.5 | - | 1.3 | 4.4 | 704.5 | 0.2 |
| round1 | deepseek/deepseek-v4.1-flash-1017 | 15 | 0 | **60.9** | 78 | 59.7 | 62.7 | 43.3 | 24.4% | 100 | 28.7 | - | 1.3 | 4.4 | 2250.8 | 0.2 |

### Per tone (quality · meaning / tone fit / naturalness / variety · fact errors · auto length ratio)

| Tone | baseline · deepseek/deepseek-v4.1-flash-1017 | compact · deepseek/deepseek-v4.1-flash-1017 | round1 · deepseek/deepseek-v4.1-flash-1017 |
|---|---|---|---|
| formal | **63.3** · 90/65/68.3/30 · 0% · ×1.2 | **64.2** · 88.3/66.7/68.3/33.3 · 11.1% · ×1.1 | **69.6** · 93.3/60/76.7/48.3 · 0% · ×1.2 |
| simple | **70** · 90/60/80/50 · 0% · ×1 | **65** · 87.5/70/65/37.5 · 0% · ×1.1 | **42.5** · 52.5/45/40/32.5 · 50% · ×1.1 |
| standard | **77.5** · 87.5/82.5/80/60 · 33.3% · ×1 | **76.3** · 95/82.5/80/47.5 · 0% · ×1.2 | **76.3** · 95/85/77.5/47.5 · 0% · ×1.1 |
| longer | **61.9** · 50/70/70/57.5 · 83.3% · ×2.3 | **62.5** · 90/50/72.5/37.5 · 0% · ×1.5 | **66.9** · 75/70/67.5/55 · 33.3% · ×1.7 |
| shorter | **62.5** · 60/67.5/65/57.5 · 66.7% · ×0.7 | **64.4** · 92.5/50/85/30 · 16.7% · ×0.9 | **64.4** · 97.5/47.5/85/27.5 · 0% · ×1 |
| academic | **69.4** · 72.5/67.5/75/62.5 · 50% · ×1.3 | **66.9** · 90/60/70/47.5 · 0% · ×1.2 | **34.4** · 47.5/37.5/27.5/25 · 83.3% · ×1.2 |
| funny | **43.8** · 52.5/50/32.5/40 · 50% · ×2.6 | **46.3** · 82.5/32.5/35/35 · 0% · ×2 | **68.1** · 77.5/72.5/57.5/65 · 16.7% · ×1.7 |
