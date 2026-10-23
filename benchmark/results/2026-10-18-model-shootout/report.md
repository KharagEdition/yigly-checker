# Model shootout — 2026-10-18

Same 15 cases per task for every model, same prompt, temperature 0. Speed = median seconds per request (one request at a time per model). chrF = character overlap with the benchmark reference (0–100, higher is better; references are **unreviewed**, so compare models relative to each other). "BO script" = share of Tibetan characters in the output. Grammar exact = output identical to the corrected sentence.

| # | Model | Maker | OK | Median s | vs Gemini 2.5 FL | EN→BO chrF | BO script | BO→EN chrF | BO grammar exact | BO grammar chrF | Cost $ |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | z-ai/glm-5.2 | Zhipu | 45/45 | 0.91 | 1.04× | 45.8 | 1.00 | 83.9 | 9/15 | 93.7 | 0.0074 |
| 2 | qwen/qwen3.7-plus | Alibaba | 45/45 | 2.22 | 0.43× | 51.5 | 1.00 | 77.4 | 9/15 | 92.5 | 0.0050 |
| 3 | gemini-3.5-flash-lite | Google | 45/45 | 1.07 | 0.89× | 46.7 | 0.99 | 80.8 | 7/15 | 90.1 | – |
| 4 | bytedance-seed/seed-2-1-turbo | ByteDance | 45/45 | 2.15 | 0.44× | 47.4 | 1.00 | 78.3 | 8/15 | 91.4 | 0.0153 |
| 5 | deepseek/deepseek-v4-pro | DeepSeek | 45/45 | 1.50 | 0.64× | 47.4 | 1.00 | 77.4 | 10/15 | 92.1 | 0.0040 |
| 6 | deepseek/deepseek-v4.1-flash | DeepSeek | 45/45 | 1.16 | 0.82× | 48.0 | 1.00 | 76.1 | 8/15 | 91.6 | 0.0024 |
| 7 | moonshotai/kimi-k2.6 | Moonshot | 45/45 | 1.28 | 0.75× | 45.9 | 1.00 | 76.5 | 7/15 | 91.3 | 0.0081 |
| 8 | xiaomi/mimo-v2.6-flash | Xiaomi | 45/45 | 1.71 | 0.56× | 46.3 | 1.00 | 75.5 | 7/15 | 90.7 | 0.0013 |
| 9 | tencent/hy3 | Tencent | 45/45 | 2.37 | 0.40× | 47.5 | 1.00 | 73.7 | 9/15 | 93.4 | 0.0019 |
| 10 | z-ai/glm-5.3-flash | Zhipu | 45/45 | 5.90 | 0.16× | 40.1 | 0.73 | 77.6 | 7/15 | 63.1 | 0.0145 |
| 11 | gemini-2.5-flash-lite **(production)** | Google | 45/45 | 0.95 | 1.00× | 40.0 | 0.93 | 76.1 | 6/15 | 88.4 | – |
| 12 | google/gemma-4-26b-a4b-it | Google | 45/45 | 0.83 | 1.15× | 40.3 | 0.96 | 74.1 | 5/15 | 87.5 | 0.0007 |
| 13 | qwen/qwen3.8-flash | Alibaba | 45/45 | 1.68 | 0.57× | 41.9 | 1.00 | 71.6 | 10/15 | 91.8 | 0.0020 |
| 14 | qwen/qwen3.7-flash | Alibaba | 45/45 | 1.38 | 0.69× | 39.1 | 1.00 | 67.9 | 6/15 | 89.5 | 0.0006 |
| 15 | bytedance-seed/seed-2.0-mini | ByteDance | 45/45 | 0.72 | 1.33× | 30.4 | 0.94 | 76.0 | 5/15 | 88.7 | 0.0035 |
| 16 | tencent/hy-mt2-7b | Tencent | 30/30 | 0.70 | 1.36× | 41.6 | 1.00 | 61.1 | n/a | – | 0.0006 |
| 17 | minimax/minimax-m3 | MiniMax | 45/45 | 2.21 | 0.43× | 29.3 | 0.87 | 68.4 | 6/15 | 90.4 | 0.0191 |
| 18 | tencent/hy-mt2-30b-a3b | Tencent | 30/30 | 0.67 | 1.42× | 33.2 | 0.80 | 62.4 | n/a | – | 0.0006 |
| 19 | mistralai/mistral-small-2603 | Mistral | 44/45 | 1.13 | 0.84× | 34.0 | 1.00 | 53.9 | 3/15 | 83.5 | 0.0042 |
| 20 | stepfun/step-3.5-flash | StepFun | 45/45 | 6.49 | 0.15× | 28.4 | 0.80 | 54.6 | 0/15 | 5.7 | 0.0113 |
| 21 | openai/gpt-oss-120b | OpenAI | 45/45 | 11.05 | 0.09× | 14.2 | 0.47 | 51.8 | 0/15 | 70.0 | 0.0084 |
| 22 | anthropic/claude-haiku-5.5 | Anthropic | 0/45 | 0.00 | – | – | – | – | 0/15 | – | – |
| 23 | openai/gpt-5.6-luna | OpenAI | 0/45 | 0.00 | – | – | – | – | 0/15 | – | – |

"vs Gemini 2.5 FL" > 1× means faster than the current production model.

## Errors

- **anthropic/claude-haiku-5.5** (0/45 OK): The request is prohibited due to a violation of provider Terms Of Service.
- **openai/gpt-5.6-luna** (0/45 OK): The request is prohibited due to a violation of provider Terms Of Service.
- **mistralai/mistral-small-2603** (44/45 OK): Provider returned error
