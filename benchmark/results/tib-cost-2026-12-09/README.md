# Tibetan cost and accuracy run (2026-12-09)

Raw answers for [`docs/ai-models/TIBETAN-COST-ACCURACY.md`](../../../docs/ai-models/TIBETAN-COST-ACCURACY.md).

- `four-way/` — per model (and host or prompt tag) and stage: the AI alone, app path, rules-first, rules alone,
  with billed cost and token counts per call. Made by `benchmark/scripts/tibetan-four-way.mjs --reviewed-only`.
- The judged run built from these answers is `../tib-cost-2026-12-09-judged/` (`report.md`, `summary.json`,
  `cost.md`), made by `benchmark/scripts/tibetan-cost-export.mjs`.

734 reviewed cases from `benchmark/data/grammar/bo.jsonl`. Judged by Claude; Tibetan results wait for native review.
