# Four-way run 2026-12-03: the model chooses a rule option

Same 1,305 cases and model (deepseek-v4.1-flash-1017) as `tib-4way-2026-11-13`, rules version 2026-12-03.
Two new setups:

- **pick** (`--stage pick`): the saved first answers (`ai`), then the rules, then a second call where the
  model only chooses among each possible issue's options (or keeps the words). This is what the app does now.
- **hint** (`--stage hint`): the rules first, then one call with the rules' options listed in the prompt.

The `ai` and `rules-ai` answers are not repeated here. To rescore at $0, copy them in first:

    cp benchmark/results/tib-4way-2026-11-13/four-way/*.ai.jsonl benchmark/results/tib-4way-2026-11-13/four-way/*.rules-ai.jsonl benchmark/results/tib-4way-2026-12-03/four-way/
    node benchmark/scripts/tibetan-four-way.mjs --run tib-4way-2026-12-03 --stage score

Cost of the new calls: pick $0.010, hint $0.133.
