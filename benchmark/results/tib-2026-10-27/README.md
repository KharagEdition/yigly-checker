# Tibetan run tib-2026-10-27

44 models on the reviewed Tibetan sets: grammar-bo (734 cases) and translation-bo-en (284 cases), 42,022 answers, judged blind by Claude on every answer.

- Report page with the combined charts (quality, cost, speed, tokens, failures): https://claude.ai/artifact/F4oL4NddKTngdzr2rfyWEm (private until shared)
- `report.md`, `summary.json`, `charts.html`: the standard benchmark report (`report.mjs`, `charts.mjs`).
- `tibetan-rules-view.md/json`: each model alone and with the app's rule safety net (`tibetan-rules-view.mjs`).
- `analysis.json`, `dashboard/*.json`: cost, speed, tokens per Tibetan character, hidden thinking, provider totals (`tibetan-analysis.mjs`); the report page reads `dashboard/`.
- `dashboard/billing.json`: the OpenRouter bill check (per-request bills against the key and account, read from OpenRouter's API on 2026-10-27).

Not committed, rebuilt exactly from what is here: `judge-queue/*.jsonl` (`node scripts/score.mjs --run tib-2026-10-27`; `judge-queue/mapping.json` is kept) and the judge view files `judge-work/<chunk>.txt` (`node scripts/judge-prep.mjs --run tib-2026-10-27 --size grammar-bo=4,translation-bo-en=3`). The judges' raw scores are in `judge-work/raw/`.

Claude Sonnet 5.5 and Haiku 5.5 have grammar results only: the Anthropic API credit ran out before their translations, and the 24 answers each got before that are kept in `excluded/claude-translation/` and left out of scoring so every translation model is compared on the same 284 cases.
