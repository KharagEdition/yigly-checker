# Benchmark report — pipeline-smoke

Generated 2026-10-18 09:20 · judge: claude-session · prompts: grammar@80ff806156c6, translation@bc20c96fd2eb, tone@2fe1f73a6ef6, humanize@a51b0964dcf9 · git 1e676c4

Quality = weighted rubric total (0–100, RUBRICS.md). "pending" = outputs whose judged criteria are not scored yet; their quality uses automatic criteria only and will change after judging. Scores on unreviewed Tibetan cases are provisional until native review.

## Overall

| # | Model | Quality | Short | Medium | Long | Judged / pending | Failed | Median s | p90 s | $ / 1k req |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | deepseek/deepseek-v4.1-flash | **92.6** | 91.5 | 94.1 | – | 0 / 24 | 0 | 0.9 | 2.6 | 0.28 |
| 2 | z-ai/glm-5.2 | **90.9** | 88.6 | 94.2 | – | 0 / 24 | 0 | 1.0 | 1.6 | 0.66 |
| 3 | gemini-2.5-flash-lite **(production)** | **85.5** | 82.9 | 89.3 | – | 0 / 24 | 0 | 1.6 | 2.5 | 0.10 |

## grammar-bo

| Model | Quality | G1 exact fix | G2 error recall | G3 error precision | G5 meaning preserved | G6 language lock & orthography | G7 minimal edit | G8 explanation | G4 clean control untouched | Failed |
|---|---|---|---|---|---|---|---|---|---|---|
| deepseek/deepseek-v4.1-flash | **85.2** | 66.7 | 83.3 | 100.0 | pending | 100.0 | 98.0 | pending | – | 0 |
| z-ai/glm-5.2 | **74.5** | 66.7 | 66.7 | 66.7 | pending | 100.0 | 96.3 | pending | – | 0 |
| gemini-2.5-flash-lite | **74.4** | 66.7 | 66.7 | 66.7 | pending | 100.0 | 95.0 | pending | – | 0 |

## grammar-en

| Model | Quality | G1 exact fix | G2 error recall | G3 error precision | G5 meaning preserved | G6 language lock & orthography | G7 minimal edit | G8 explanation | G4 clean control untouched | Failed |
|---|---|---|---|---|---|---|---|---|---|---|
| deepseek/deepseek-v4.1-flash | **100.0** | 100.0 | 100.0 | 100.0 | pending | 100.0 | 100.0 | pending | – | 0 |
| z-ai/glm-5.2 | **100.0** | 100.0 | 100.0 | 100.0 | pending | 100.0 | 100.0 | pending | – | 0 |
| gemini-2.5-flash-lite | **85.3** | 66.7 | 83.3 | 100.0 | pending | 100.0 | 99.3 | pending | – | 0 |

## humanize-bo

| Model | Quality | H1 naturalness | H2 pattern removal | H3 meaning & facts | H4 preservation | H5 voice match | H6 language lock | H7 length discipline | Failed |
|---|---|---|---|---|---|---|---|---|---|
| z-ai/glm-5.2 | **95.8** | pending | 100.0 | pending | 83.3 | pending | 100.0 | 100.0 | 0 |
| gemini-2.5-flash-lite | **89.6** | pending | 100.0 | pending | 66.7 | pending | 100.0 | 83.3 | 0 |
| deepseek/deepseek-v4.1-flash | **87.5** | pending | 83.3 | pending | 83.3 | pending | 100.0 | 100.0 | 0 |

## humanize-en

| Model | Quality | H1 naturalness | H2 pattern removal | H3 meaning & facts | H4 preservation | H5 voice match | H6 language lock | H7 length discipline | Failed |
|---|---|---|---|---|---|---|---|---|---|
| deepseek/deepseek-v4.1-flash | **100.0** | pending | 100.0 | pending | 100.0 | pending | 100.0 | 100.0 | 0 |
| gemini-2.5-flash-lite | **100.0** | pending | 100.0 | pending | 100.0 | pending | 100.0 | 100.0 | 0 |
| z-ai/glm-5.2 | **100.0** | pending | 100.0 | pending | 100.0 | pending | 100.0 | 100.0 | 0 |

## tone-bo

| Model | Quality | N1 tone match | N2 meaning preserved | N3 preservation | N4 fluency | N5 language lock | N6 length fit | Failed |
|---|---|---|---|---|---|---|---|---|
| deepseek/deepseek-v4.1-flash | **97.2** | pending | pending | 100.0 | pending | 91.7 | 100.0 | 0 |
| z-ai/glm-5.2 | **88.9** | pending | pending | 83.3 | pending | 91.7 | 100.0 | 0 |
| gemini-2.5-flash-lite | **83.3** | pending | pending | 66.7 | pending | 100.0 | 100.0 | 0 |

Flags: deepseek/deepseek-v4.1-flash: bo_shad_after_ga×1; z-ai/glm-5.2: bo_missing_tsheg×1

## tone-en

| Model | Quality | N1 tone match | N2 meaning preserved | N3 preservation | N4 fluency | N5 language lock | N6 length fit | Failed |
|---|---|---|---|---|---|---|---|---|
| deepseek/deepseek-v4.1-flash | **97.2** | pending | pending | 100.0 | pending | 100.0 | 83.3 | 0 |
| gemini-2.5-flash-lite | **97.2** | pending | pending | 100.0 | pending | 100.0 | 83.3 | 0 |
| z-ai/glm-5.2 | **94.4** | pending | pending | 100.0 | pending | 100.0 | 66.7 | 0 |

## translation-bo-en

| Model | Quality | T1 adequacy | T2 fluency | T3 chrF | T4 preservation | T5 language lock & script | T6 register & honorifics | Failed |
|---|---|---|---|---|---|---|---|---|
| deepseek/deepseek-v4.1-flash | **89.8** | pending | pending | 76.1 | 100.0 | 100.0 | pending | 0 |
| z-ai/glm-5.2 | **89.4** | pending | pending | 75.2 | 100.0 | 100.0 | pending | 0 |
| gemini-2.5-flash-lite | **83.9** | pending | pending | 62.5 | 100.0 | 100.0 | pending | 0 |

## translation-en-bo

| Model | Quality | T1 adequacy | T2 fluency | T3 chrF | T4 preservation | T5 language lock & script | T6 register & honorifics | Failed |
|---|---|---|---|---|---|---|---|---|
| z-ai/glm-5.2 | **84.3** | pending | pending | 63.4 | 100.0 | 100.0 | pending | 0 |
| deepseek/deepseek-v4.1-flash | **83.6** | pending | pending | 61.7 | 100.0 | 100.0 | pending | 0 |
| gemini-2.5-flash-lite | **70.5** | pending | pending | 47.8 | 100.0 | 75.0 | pending | 0 |

Flags: gemini-2.5-flash-lite: bo_shad_after_ga×1

## Weakest criterion per model

- **deepseek/deepseek-v4.1-flash**: T3 chrF (61.7)
- **z-ai/glm-5.2**: T3 chrF (63.4)
- **gemini-2.5-flash-lite**: T3 chrF (47.8)
