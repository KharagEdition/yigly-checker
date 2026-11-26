# Tone quality: tone-quality-2026-11-23-friendly

Prompt versions (arms): `friendly` = working tree (0f48950746c7, system prompt 2440 chars); `friendly2` = working tree (109ee260a5ed, system prompt 2440 chars).

Each answer is 3 rewrites of one input in one tone. Judge scores are 0-100 per answer (RUBRICS.md §3b); **quality** is the plain average of the four. "Fact errors" is the share of single rewrites in which the judge found a fact added, dropped or changed. Auto columns are computed by code.

## English

| Arm | Model | Answers | Failed | Quality | Meaning | Tone fit | Naturalness | Variety | Fact errors | Auto: facts kept | Auto: variation difference | Auto: clichés added / answer | Auto: length ratio | Median s | In tokens | $ / 1,000 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| friendly2 | inclusionai/ling-3.0-flash | 14 | 0 | **-** | - | - | - | - | -% | 100 | 49.2 | 0 | 1.1 | 2.0 | 732.1 | 0 |
| friendly | inclusionai/ling-3.0-flash | 28 | 0 | **77.8** | 94 | 73.8 | 86 | 57.5 | 8.3% | 94 | 46.1 | 0 | 1.1 | 1.8 | 688.6 | 0 |

### Per tone (quality · meaning / tone fit / naturalness / variety · fact errors · auto length ratio)

| Tone | friendly2 · inclusionai/ling-3.0-flash | friendly · inclusionai/ling-3.0-flash |
|---|---|---|
| formal | - | - |
| simple | - | - |
| standard | - | **82.2** · 94.8/89.7/89.2/55 · 4.8% · ×1 |
| friendly | **-** · null/null/null/null · null% · ×1.1 | **73.5** · 93.2/57.9/82.9/60 · 11.9% · ×1.1 |
| longer | - | - |
| shorter | - | - |
| academic | - | - |
| funny | - | - |

## Problems (14)

- not judged: toneq-en-096 friendly2|inclusionai/ling-3.0-flash
- not judged: toneq-en-093 friendly2|inclusionai/ling-3.0-flash
- not judged: toneq-en-094 friendly2|inclusionai/ling-3.0-flash
- not judged: toneq-en-097 friendly2|inclusionai/ling-3.0-flash
- not judged: toneq-en-092 friendly2|inclusionai/ling-3.0-flash
- not judged: toneq-en-100 friendly2|inclusionai/ling-3.0-flash
- not judged: toneq-en-095 friendly2|inclusionai/ling-3.0-flash
- not judged: toneq-en-105 friendly2|inclusionai/ling-3.0-flash
- not judged: toneq-en-104 friendly2|inclusionai/ling-3.0-flash
- not judged: toneq-en-102 friendly2|inclusionai/ling-3.0-flash
- not judged: toneq-en-101 friendly2|inclusionai/ling-3.0-flash
- not judged: toneq-en-098 friendly2|inclusionai/ling-3.0-flash
- not judged: toneq-en-103 friendly2|inclusionai/ling-3.0-flash
- not judged: toneq-en-099 friendly2|inclusionai/ling-3.0-flash
