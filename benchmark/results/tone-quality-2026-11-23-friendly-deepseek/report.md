# Tone quality: tone-quality-2026-11-23-friendly-deepseek

Prompt versions (arms): `friendly` = working tree (0f48950746c7, system prompt 2440 chars).

Each answer is 3 rewrites of one input in one tone. Judge scores are 0-100 per answer (RUBRICS.md §3b); **quality** is the plain average of the four. "Fact errors" is the share of single rewrites in which the judge found a fact added, dropped or changed. Auto columns are computed by code.

## English

| Arm | Model | Answers | Failed | Quality | Meaning | Tone fit | Naturalness | Variety | Fact errors | Auto: facts kept | Auto: variation difference | Auto: clichés added / answer | Auto: length ratio | Median s | In tokens | $ / 1,000 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| friendly | deepseek/deepseek-v4.1-flash | 28 | 0 | **76.2** | 88.6 | 73.3 | 86.8 | 56.3 | 14.3% | 98.8 | 38.9 | 0 | 1.1 | 2.1 | 647.4 | 0.1 |

### Per tone (quality · meaning / tone fit / naturalness / variety · fact errors · auto length ratio)

| Tone | friendly · deepseek/deepseek-v4.1-flash |
|---|---|
| formal | - |
| simple | - |
| standard | **82.7** · 98.6/88/91.7/52.5 · 2.4% · ×1 |
| friendly | **69.8** · 78.7/58.6/81.8/60 · 26.2% · ×1.2 |
| longer | - |
| shorter | - |
| academic | - |
| funny | - |
