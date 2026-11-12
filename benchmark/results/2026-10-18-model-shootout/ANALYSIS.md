# Model shootout — analysis (2026-10-18)

**Question:** which models are faster than our production model (Gemini 2.5 Flash-Lite) for translation, and which are best at Tibetan?

**Setup:** 23 models, the same 15 cases per task from `benchmark/data` (difficulty-balanced), the same prompt, temperature 0, one request at a time per model. Full table: `report.md`; every output: `raw.jsonl`.

- **Speed:** median seconds per request (includes network; one run).
- **chrF:** character overlap with the benchmark reference, 0–100. The references are **not yet reviewed by a native speaker**, so use chrF to rank models against each other, not as an absolute score.
- **BO script:** share of the output that is Tibetan script (1.00 = all Tibetan).
- **Grammar exact:** the corrected Tibetan sentence matches the expected one exactly (of 15).

## Results (complete runs only)

| Model | Speed (s) | vs production | EN→BO chrF | BO→EN chrF | BO grammar exact | BO script | ≈ $ per 1,000 requests |
|---|---|---|---|---|---|---|---|
| **z-ai/glm-5.2** | 0.91 | 1.04× faster | 45.8 | **83.9** | 9/15 | 1.00 | 0.16 |
| qwen/qwen3.7-plus | 2.22 | 0.43× | **51.5** | 77.4 | 9/15 | 1.00 | 0.11 |
| gemini-3.5-flash-lite (direct) | 1.07 | 0.89× | 46.7 | 80.8 | 7/15 | 0.99 | – |
| bytedance-seed/seed-2-1-turbo | 2.15 | 0.44× | 47.4 | 78.3 | 8/15 | 1.00 | 0.34 |
| deepseek/deepseek-v4-pro | 1.50 | 0.64× | 47.4 | 77.4 | **10/15** | 1.00 | 0.09 |
| **deepseek/deepseek-v4.1-flash** | 1.16 | 0.82× | 48.0 | 76.1 | 8/15 | 1.00 | **0.05** |
| moonshotai/kimi-k2.6 | 1.28 | 0.75× | 45.9 | 76.5 | 7/15 | 1.00 | 0.18 |
| xiaomi/mimo-v2.6-flash | 1.71 | 0.56× | 46.3 | 75.5 | 7/15 | 1.00 | 0.03 |
| tencent/hy3 | 2.37 | 0.40× | 47.5 | 73.7 | 9/15 | 1.00 | 0.04 |
| qwen/qwen3.8-flash | 1.68 | 0.57× | 41.9 | 71.6 | **10/15** | 1.00 | 0.04 |
| **gemini-2.5-flash-lite (production)** | **0.95** | 1.00× | 40.0 | 76.1 | 6/15 | **0.93** | ~0.03 |
| google/gemma-4-26b-a4b-it | 0.83 | 1.15× | 40.3 | 74.1 | 5/15 | 0.96 | 0.02 |
| qwen/qwen3.7-flash | 1.38 | 0.69× | 39.1 | 67.9 | 6/15 | 1.00 | 0.01 |
| bytedance-seed/seed-2.0-mini | 0.72 | 1.33× | 30.4 | 76.0 | 5/15 | 0.94 | 0.08 |
| tencent/hy-mt2-7b (translation model) | 0.70 | 1.36× | 41.6 | 61.1 | n/a | 1.00 | 0.02 |
| tencent/hy-mt2-30b-a3b (translation model) | 0.67 | 1.42× | 33.2 | 62.4 | n/a | 0.80 | 0.02 |
| z-ai/glm-5.3-flash | 5.90 | 0.16× | 40.1 | 77.6 | 7/15 | 0.73 | 0.32 |
| minimax/minimax-m3 | 2.21 | 0.43× | 29.3 | 68.4 | 6/15 | 0.87 | 0.42 |
| mistralai/mistral-small-2603 | 1.13 | 0.84× | 34.0 | 53.9 | 3/15 | 1.00 | 0.09 |
| stepfun/step-3.5-flash | 6.49 | 0.15× | 28.4 | 54.6 | 0/15 | 0.80 | 0.25 |
| openai/gpt-oss-120b | 11.05 | 0.09× | 14.2 | 51.8 | 0/15 | 0.47 | 0.19 |

Not measured: **anthropic/claude-haiku-5.5** and **openai/gpt-5.6-luna** were refused by OpenRouter on the funded key ("violation of provider Terms Of Service" — the same refusal Gemini gets via OpenRouter). A partial earlier run on another key put Claude Haiku 5.5 at EN→BO 35.9 / BO→EN 68.1 / grammar 6/15, i.e. below the leaders. They can be re-tested with the direct Anthropic/OpenAI keys.

## Findings

1. **GLM-5.2 is the best all-rounder:** as fast as production (0.91 s vs 0.95 s), clearly better at Tibetan → English (83.9 vs 76.1), better English → Tibetan (45.8 vs 40.0), 9/15 vs 6/15 on grammar, and always answers in Tibetan script. It costs more per token than Gemini 2.5 Flash-Lite but is still about $0.16 per 1,000 requests.
2. **DeepSeek V4.1 Flash is the best value:** slightly slower (1.16 s) but very cheap ($0.05 per 1,000 requests) with EN→BO 48.0 and 8/15 grammar.
3. **Best English → Tibetan quality: Qwen 3.7 Plus (51.5)**, but it is more than twice as slow.
4. **Best Tibetan grammar: DeepSeek V4 Pro and Qwen 3.8 Flash (10/15)**, with GLM-5.2, Qwen 3.7 Plus and Hunyuan 3 close behind (9/15).
5. **The easiest upgrade is Gemini 3.5 Flash-Lite** on the Google key we already use: much better than 2.5 Flash-Lite (EN→BO 46.7, BO→EN 80.8) for a small speed cost (1.07 s).
6. **Production Gemini 2.5 Flash-Lite is behind** on Tibetan: lowest EN→BO among the strong group, 6/15 grammar, and 7% of its "Tibetan" output was not Tibetan script.
7. **Fastest models are weaker:** Tencent's translation models (0.67–0.70 s) and Seed 2.0 Mini (0.72 s) beat Gemini on speed but not on Tibetan quality. Hunyuan-MT needs its own prompt format.
8. **Avoid for this app:** gpt-oss-120b, Step 3.5 Flash, GLM-5.3 Flash (slow, often not answering in Tibetan), MiniMax M3.

This matches outside research: Chinese models (DeepSeek, Qwen, GLM) handle Tibetan better than most Western models, and all models are still far from fluent; dedicated Tibetan evaluation is needed (TLUE found most models below chance on Tibetan understanding).

## Caveats

- 15 cases per task is a small sample; differences of 1–2 chrF points or 1–2 grammar cases are noise.
- References and expected corrections are synthetic and **unreviewed**; a native speaker should read a sample of the top models' outputs (`raw.jsonl`) before a final decision.
- Speed is one run through OpenRouter, whose provider routing can change; check again before switching.
- Prompts here are minimal, not the app's production prompts.

## Suggested next steps

1. A native speaker blind-rates ~20 outputs each from GLM-5.2, DeepSeek V4.1 Flash, Qwen 3.7 Plus, Gemini 3.5 Flash-Lite and production.
2. Re-run the top 5 on more cases (`--per-task 50`) with the app's real prompts, plus tone and humanize.
3. If GLM-5.2 or DeepSeek V4.1 Flash holds up, add an OpenRouter provider to the backend (OpenAI-compatible API) and route translation/grammar to it, keeping Gemini as fallback.

## Sources

- [TLUE: A Tibetan Language Understanding Evaluation Benchmark](https://arxiv.org/pdf/2503.12051)
- [Hunyuan-MT-7B model card (lists Tibetan among 33 languages)](https://huggingface.co/tencent/Hunyuan-MT-7B)
- [HY-MT1.5-1.8B model card](https://huggingface.co/tencent/Hy-MT1.5-1.8B)
- [Tibetan Language and AI: A Comprehensive Survey](https://arxiv.org/pdf/2510.19144)
- [Continual pre-training of LLMs for Tibetan](https://arxiv.org/html/2507.09205v5)
- [MiLiC-Eval: multilingual LLMs for China's minority languages](https://aclanthology.org/2025.findings-acl.578.pdf)
