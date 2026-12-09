# Tibetan cost and accuracy run (2026-12-09)

Raw answers for [`docs/ai-models/TIBETAN-COST-ACCURACY.md`](../../../docs/ai-models/TIBETAN-COST-ACCURACY.md).

- `four-way/` — per model (and host or prompt tag) and stage: the AI alone, app path, rules-first, rules alone,
  with billed cost and token counts per call. Made by `benchmark/scripts/tibetan-four-way.mjs --reviewed-only`.
- The judged run built from these answers is `../tib-cost-2026-12-09-judged/` (`report.md`, `summary.json`,
  `cost.md`), made by `benchmark/scripts/tibetan-cost-export.mjs`.

734 reviewed cases from `benchmark/data/grammar/bo.jsonl`. Judged by Claude; Tibetan results wait for native review.

Prompt rounds 2 and 3 (tags v0, v4–v10, v4r) are in `four-way/` too; their judged runs are
`../tib-prompts-2026-12-09-judged/` (v4b, v5b, v6, v7, v8) and `../tib-prompts3-2026-12-09-judged/` (v9, v10), each
with two runs of today's prompt (`1017/app` and `@v0/app`) judged in the same blind pool. v4 and v5 are kept only to
show the JSON failure on multi-paragraph texts; v4r is a repeat of v4b used to check its honorific gain.
