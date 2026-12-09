# Tone quality: tone-quality-2026-11-23-friendly-v2

Prompt versions (arms): `friendly` = working tree (0f48950746c7, system prompt 2440 chars); `friendly2` = working tree (109ee260a5ed, system prompt 2440 chars).

Each answer is 3 rewrites of one input in one tone. Judge scores are 0-100 per answer (RUBRICS.md §3b); **quality** is the plain average of the four. "Fact errors" is the share of single rewrites in which the judge found a fact added, dropped or changed. Auto columns are computed by code.

## English

| Arm | Model | Answers | Failed | Quality | Meaning | Tone fit | Naturalness | Variety | Fact errors | Auto: facts kept | Auto: variation difference | Auto: clichés added / answer | Auto: length ratio | Median s | In tokens | $ / 1,000 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| friendly2 | inclusionai/ling-3.0-flash | 14 | 0 | **74.8** | 87.1 | 62.3 | 78.4 | 71.3 | 11.9% | 100 | 49.2 | 0 | 1.1 | 2.0 | 732.1 | 0 |
| friendly | inclusionai/ling-3.0-flash | 14 | 0 | **74.6** | 88.4 | 61.8 | 77.9 | 70.3 | 9.5% | 95.2 | 53.6 | 0 | 1.1 | 1.9 | 696.1 | 0 |

### Per tone (quality · meaning / tone fit / naturalness / variety · fact errors · auto length ratio)

| Tone | friendly2 · inclusionai/ling-3.0-flash | friendly · inclusionai/ling-3.0-flash |
|---|---|---|
| formal | - | - |
| simple | - | - |
| standard | - | - |
| friendly | **74.8** · 87.1/62.3/78.4/71.3 · 11.9% · ×1.1 | **74.6** · 88.4/61.8/77.9/70.3 · 9.5% · ×1.1 |
| longer | - | - |
| shorter | - | - |
| academic | - | - |
| funny | - | - |
