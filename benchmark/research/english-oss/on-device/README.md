# Small models on the device (2026-11-25)

Scripts behind [`docs/ai-models/ON-DEVICE-GRAMMAR.md`](../../../../docs/ai-models/ON-DEVICE-GRAMMAR.md).
They run 12 small open models and 3 T5 grammar models over the benchmark's 354 English grammar
cases and score them with the parent folder's `score.py`. No user text is used.

| File | Does |
|---|---|
| `bench-all.sh` | For each model in `list.txt`: a quality run on the GPU (Vulkan llama.cpp, all cases), then a speed sample on the CPU only (8 threads, first 40 cases). Needs `MODELS` (folder with the GGUF files and `vulkan/llama-server.exe`), `CPU_SERVER` (CPU llama-server), `REPO`. |
| `llm-run.mjs` | The parent runner plus `SYSTEM_FILE` (another prompt), `PORT`, `LIMIT` and a JSON schema for the answer (`JSON_SCHEMA=0` turns it off). |
| `t5-run.py` | T5 grammar models (ONNX, onnxruntime, CPU), one sentence at a time. Needs `onnxruntime`, `tokenizers`, `numpy`. |
| `guard.mjs` | Refuses answers much shorter or longer than the input, as a client would, and writes copies into `guarded/`. |
| `sim.py` | "The local check decides whether the AI is called": final score and how often the AI is called. |
| `list.txt` | The models and their GGUF files. |
| `results/` | Answers (`llm-*.json`), `final-scores.txt`, `final-scores-guarded.txt` (the table in the doc), `gate-sim.txt`, `by-error-type.txt`, CPU speed samples in `speed/`. |

Models, all from their makers' or well-known quantizers' Hugging Face repos:
- `unsloth/Qwen3.5-{0.8B,2B,4B}-GGUF`
- `Qwen/Qwen3-0.6B-GGUF`, `Qwen/Qwen3-1.7B-GGUF`
- `ibm-granite/granite-4.0-{h-350m,h-1b,micro}-GGUF`
- `ggml-org/SmolLM3-3B-GGUF`
- `bartowski/microsoft_Phi-4-mini-instruct-GGUF`
- `google/gemma-4-E2B-it-qat-q4_0-gguf`, `google/gemma-4-E4B-it-qat-q4_0-gguf`
- `visheratin/t5-efficient-{mini,tiny}-grammar-correction`

Q4_K_M unless noted. About 25 GB in all; none of it is committed.

```bash
# from a scratch folder holding en.jsonl, judge-grammar.jsonl, mapping.json, score.py, safe-results.json,
# rule-results.json, nano-minimal-prompt.txt and these scripts
mkdir -p logs speed
MODELS=... CPU_SERVER=... REPO=... LIST=list.txt bash bench-all.sh
python -I t5-run.py <t5-mini-dir> t5-mini llm-t5-mini.json
node guard.mjs && python score.py guarded safe-results.json
python sim.py . safe-results.json
```

Peak RAM was read from the `llama-server` process (`PeakWorkingSet64`) after three checks with a
2,048-token context.
