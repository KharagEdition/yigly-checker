# AI Model Research — Cost & Quality Benchmarking

Status: **research / planning only** — nothing in this folder has been implemented yet. No code
in `src/` has been changed as a result of these documents. See each file's "Next steps" section
for what implementing a recommendation would actually require.

## Why this folder exists

Today, `src/config/models.ts` hardcodes every task (`grammar`, `tone`, `translation`, `content`,
`general`) to a single model: `gemini-2.5-flash-lite`, via the Gemini provider. This folder tracks
the research into whether that's still the best choice, split into two tracks because the two
languages this product serves have completely different evidence bases available:

| Doc                                                            | Covers                                                                                                             | Status                                                                                                  |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| [`english-models-benchmark.md`](./english-models-benchmark.md) | Cheaper/better models for **English** grammar/writing tasks, with real published benchmarks and OpenRouter pricing | Research complete, ready for a go/no-go decision                                                        |
| [`tibetan-models.md`](./tibetan-models.md)                     | Benchmarking plan for **Tibetan** — this product's primary language                                                | Blocked on sourcing a real labeled Tibetan dataset; planned as the next phase                           |
| [`free-tier-key-pool.md`](./free-tier-key-pool.md)             | Legitimate multi-provider free-tier signup + rotation/failover design for running eval traffic at $0 cost          | Design only, not implemented — explicitly rejects multi-account-per-provider farming as a ToS violation |

## Current baseline (what we're comparing against)

```80:88:backend/src/config/models.ts
export const TASK_MODEL_DEFAULTS: Record<AiTask, string> = {
  grammar: 'gemini-2.5-flash-lite',
  tone: 'gemini-2.5-flash-lite',
  translation: 'gemini-2.5-flash-lite',
  content: 'gemini-2.5-flash-lite',
  general: 'gemini-2.5-flash-lite',
};
```

- Provider: Google Gemini, direct API (`GEMINI_API_KEY` in `backend/src/config/env.ts`)
- Pricing (standard, per 1M tokens): **$0.10 input / $0.40 output**
- Already the cheapest model in Google's own lineup — see pricing table in
  `english-models-benchmark.md` for the full Gemini family for context.
