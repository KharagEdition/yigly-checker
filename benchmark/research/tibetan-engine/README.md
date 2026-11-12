# Tibetan grammar engine: research prototype and experiments

The write-up, with all numbers and what they do and do not prove, is
[`docs/ai-models/TIBETAN-GRAMMAR-ENGINE.md`](../../../docs/ai-models/TIBETAN-GRAMMAR-ENGINE.md).

**The TypeScript in `backend/src/utils/tibetan/` is the source of truth.** The `.mjs` files here are the
prototype the numbers were first measured with, kept so the experiments can be re-run without a build.

| File | What it is |
|---|---|
| `engine.mjs` | Syllable tokenizer, particle rules (safe and risky tier), `applyRuleFixes` (the safety net) |
| `diff.mjs` | Word-level diff, classification and reasons, honorific lexicon learner |
| `eval-diff.mjs` | Indexing and classification against the reviewed grammar data, using `expected` as the model's answer |
| `eval-detect.mjs` | Particle rules: recall on the gold errors, false positives on the corrected text (`nolex` skips the dictionary) |
| `real-text-check.mjs` | Runs the rules over natural reviewed text and lists what they flag |
| `format-test.mjs` | Calls real models on a fixed set of 66 cases in several prompt formats (`fixed_text`, `edits`, `checklist`, `checklist_lex`); costs real money |
| `analyze-format.mjs` | Accuracy, tokens and cost per model and format |
| `eval-hybrid.mjs` | Model alone against model + rules |
| `recall-by-type.mjs` | Which kinds of mistake are still missed |
| `show*.mjs`, `why-worse.mjs` | Debugging helpers |
| `results/` | Raw answers (`run1.jsonl`: whole text vs edit list; `run2.jsonl`: prompt checklist) and summaries |

Run everything from this folder. `eval-detect.mjs` and `real-text-check.mjs` use the dictionary in
`../segmenter/` only when asked; that dictionary is not committed (see the licence note in the doc).
