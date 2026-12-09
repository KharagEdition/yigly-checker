# Rules on other models' saved answers (2026-11-14)

No new model calls ($0). Saved answers on the 734 reviewed cases (`benchmark/data/grammar/bo.jsonl`) were scored with
`tibetan-four-way.mjs --stage score`, as "AI only" and "AI, then rules" (model check + rule engine, as the app does).
"Rules, then AI" rows show 0% / failed: that setup needs new model calls and was not run.

| Folder / file | Answers from |
|---|---|
| `four-way/melong-2.5.ai.jsonl` | `monlam-grammar-2026-11-06/outputs/melong-2.5` (734 answered, prompt version 1) |
| `four-way/melong-2.8.ai.jsonl` | `monlam-grammar-2026-11-06/outputs/melong-2.8` (410 answered; allowance ran out) |
| `four-way/deepseek__…1017.*.jsonl` | copy of `tib-4way-2026-11-13` (prompt version 3) |
| `oldprompt-deepseek/four-way/…` | `tib-2026-10-27/outputs/deepseek__deepseek-v4.1-flash-1017` (prompt version 1, production) |

Results: `four-way-full-734.md` (Melong on all 734), `four-way-matched-410.md` (DeepSeek v3, Melong 2.5, Melong 2.8
on the 410 cases Melong 2.8 answered; case list in `subset-melong-2.8/bo.jsonl`), `oldprompt-deepseek/four-way.md`
(734) and `oldprompt-deepseek/four-way-matched-410.md`. Summary and reading: `docs/ai-models/TIBETAN-RULE-BASE-REPORT.md` §4.5.

Rebuild (answers converted to `{case, ok, text}` lines from each output row's `parsed.text`):

    node benchmark/scripts/tibetan-four-way.mjs --run tib-4way-melong-2026-11-14 --stage score --models melong-2.5,melong-2.8 --files benchmark/data/grammar/bo.jsonl
    node benchmark/scripts/tibetan-four-way.mjs --run tib-4way-melong-2026-11-14/oldprompt-deepseek --stage score --models deepseek/deepseek-v4.1-flash-1017 --files benchmark/data/grammar/bo.jsonl
