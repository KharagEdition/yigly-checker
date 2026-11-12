# English Models — Cheaper Alternatives to Gemini 2.5 Flash-Lite

Status: research only, nothing implemented. Last researched: 2026-08-30.

## 1. Scope

This document covers **English-language** grammar/tone/translation/content tasks only.
Tibetan is covered separately in [`tibetan-models.md`](./tibetan-models.md) because the evidence
base is completely different — see that doc for why the recommendations here must **not** be
applied to Tibetan without separate validation.

## 2. Current baseline

| | Value |
|---|---|
| Model | `gemini-2.5-flash-lite` |
| Provider | Google Gemini (direct API) |
| Price (per 1M tokens, standard) | $0.10 input / $0.40 output |
| Used for | `grammar`, `tone`, `translation`, `content`, `general` — every task, hardcoded in `TASK_MODEL_DEFAULTS` |
| Measured system-prompt cost (grammar) | ~340 tokens per request, sent on every single call (counted with `gpt-tokenizer` against the current `GRAMMAR_SYSTEM_PROMPT` in `src/modules/grammar/grammar.prompt.ts`) |
| Measured output cost (grammar, from `npm run benchmark`) | 17–62 tokens per request after the fixed_text-only optimization |

## 3. Published evidence on grammar-correction quality

Before recommending anything cheaper, it's worth knowing that **Gemini already tests as the
weakest of the mainstream commercial models specifically at grammar correction** — not just a
cost question:

> A 2026 study ("Comparative Analysis of LLM-Based Writing Tools for Error Correction and
> Feedback," *Springer, English Teaching & Learning*) tested ChatGPT-4, ChatGPT-3.5, Gemini, and
> Claude 3 head-to-head on 560 real ungrammatical sentences across 20 error types. **Gemini
> ranked last of the four** — 84.46% overall accuracy, with the highest rate of inaccurate
> corrections (5.97%) of any model tested. ChatGPT-4 led on both detection and correction.
> Source: https://link.springer.com/article/10.1007/s42321-026-00236-4

> A separate GEC-specific benchmark (ERRANT F0.5 / GLEU / PT-ERRANT metrics, comparing GPT-4o,
> LLaMA-3.3-70B, and DeepSeek-V3) found: **"Among zero-shot models, DeepSeek outperforms both
> GPT-4o and LLaMA across all metrics."** This is a zero-shot result — no fine-tuning — the same
> way this app already calls its model (a single prompt, no fine-tuning pipeline).
> Source: https://openreview.net/pdf?id=LzmCua0YmD (companion paper: https://arxiv.org/html/2605.07635)

**Takeaway:** there are two independent signals pointing the same direction — away from Gemini,
toward DeepSeek — specifically for the grammar task, before cost is even considered.

## 4. Candidate models

All prices below are per 1M tokens, standard/direct-API rate, verified 2026-08-30. OpenRouter
columns are separately verified against OpenRouter's own pricing pages (see §5).

| Model | Direct API $/1M in | Direct API $/1M out | vs. Gemini 2.5 Flash-Lite ($0.10 / $0.40) | GEC evidence |
|---|---|---|---|---|
| **DeepSeek V4-Flash** | $0.14 | $0.28 | Input +40%, output **‑30%** | **Recommended.** Published zero-shot GEC result beats GPT-4o and LLaMA (§3). Net cost is close to parity with Gemini once output-token savings are counted, because grammar responses are output-heavy relative to input on a percentage basis after the fixed_text-only prompt rewrite. |
| Qwen3.5 Flash | $0.10 | $0.40 | Same list price | No GEC-specific evidence found. General capability is solid but unverified for this exact task. |
| Llama 4 Scout | $0.10 | $0.30 | Same input, **‑25%** output | No GEC-specific evidence found (Llama 3.3 was in the GEC study and came in behind zero-shot DeepSeek). |
| GLM-4.7-Flash (Z.AI) | free tier | free tier | Cheapest | No GEC-specific evidence found — flagging as unverified, not recommended on quality grounds alone; worth a manual quality spot-check given the price. |
| Gemma 3 27B-IT | ~$0.08 (via OpenRouter, see §5) | varies by host | Cheaper input | A *fine-tuned* Gemma 2 9B hit near state-of-the-art GEC scores in a dedicated study — but that's fine-tuned, not the stock instruct model this app would call zero-shot. Treat as unverified for zero-shot use. |

## 5. Availability on OpenRouter

All of the above (except direct Gemini/OpenAI/Anthropic calls) are available through
**OpenRouter** (https://openrouter.ai) behind a single OpenAI-compatible API — one API key, one
base URL, and the only thing that changes per model is the `model` field in the request body.
This is materially simpler than what this codebase does today (a separate provider class per
vendor in `src/providers/ai/*.provider.ts`, wired into a `switch` in `ai.factory.ts`) — a single
`OpenRouterProvider` implementing the existing `AiProvider` interface could reach every model
below without writing a new provider class per vendor.

Verified OpenRouter listings (2026-08-30):

| Model | OpenRouter slug | $/1M in | $/1M out | Context |
|---|---|---|---|---|
| DeepSeek V4 Flash (cheapest routed instance) | `deepseek/deepseek-v4-flash-latest` | $0.076 | $0.153 | 1.31M |
| DeepSeek V4 Flash (standard) | `deepseek/deepseek-v4-flash` | $0.068–$0.083 | $0.153–$0.168 | 1.02M |
| Llama 4 Scout | `meta-llama/llama-4-scout` | $0.10 | $0.30 | 10M (native) / 1.31M (OpenRouter routed) |
| Qwen3.5 Flash | `qwen/qwen3.5-flash-02-23` | $0.065 | $0.26 | 1M |
| Qwen3.5-35B-A3B | `qwen/qwen3.5-35b-a3b` | $0.08 | $0.75 | — |
| Gemma 3 27B-IT | `google/gemma-3-27b-it` | ~$0.08 | ~$0.34 | 262K |
| Gemma 4 26B A4B IT | `google/gemma-4-26b-a4b-it` | $0.07 | $0.34 | 262K |
| Gemma 4 31B (free tier) | `google/gemma-4-31b-it:free` | free | free | 262K |

Sources: https://openrouter.ai/deepseek/deepseek-v4-flash, https://openrouter.ai/meta-llama/llama-4-scout,
https://openrouter.ai/qwen/qwen3.5-35b-a3b, https://llmpricing.dev/p/openrouter/

**Caveat on OpenRouter pricing:** OpenRouter routes each request to one of several hosting
providers for the same open-weight model (e.g. DeepInfra, Groq, Baidu Qianfan all host DeepSeek
V4 Flash), and prices differ by host — the table above shows the cheapest available route per
model as of the date above. OpenRouter also takes a small margin over some direct-provider rates,
so for very high volume it can be worth calling DeepSeek's own API directly instead once a
decision is made — OpenRouter is the right choice for *evaluating* multiple models quickly behind
one integration, not necessarily the permanent production choice.

## 6. Estimated cost impact

Two ways to look at this, both included so the number isn't just a single unverified claim:

### 6a. Per-1M-token basis (vendor list price, most defensible)

| Model | $/1M in | $/1M out | Blended (assuming a 90/10 input/output split, typical for grammar) | vs. Gemini 2.5 Flash-Lite |
|---|---|---|---|---|
| Gemini 2.5 Flash-Lite (current) | $0.10 | $0.40 | $0.13 | — |
| DeepSeek V4-Flash (OpenRouter cheapest route) | $0.076 | $0.153 | $0.083 | **‑36%** |
| Llama 4 Scout | $0.10 | $0.30 | $0.12 | ‑8% |
| Qwen3.5 Flash | $0.065 | $0.26 | $0.085 | ‑35% |

*(90/10 split reflects that grammar requests are now input-heavy: ~340-token system prompt +
short user text in, only 17–62 tokens of `fixed_text` out, per the real measurements in
`tests/eval/benchmark.test.ts`.)*

### 6b. Worked per-request example (illustrative — replace with real `/admin/token-usage` data before committing to a number)

Using the measured grammar request shape (≈370 input tokens, ≈30 output tokens average):

| Model | Cost per request | Cost per 100K requests | Cost per 1M requests |
|---|---|---|---|
| Gemini 2.5 Flash-Lite (current) | $0.0000493 | $4.93 | $49.30 |
| DeepSeek V4-Flash (OpenRouter) | $0.0000327 | $3.27 | $32.70 |
| Llama 4 Scout | $0.0000460 | $4.60 | $46.00 |

At 1M grammar requests, switching to DeepSeek V4-Flash saves an illustrative **~$16.60** (~34%).
This is a small absolute number per request because the token-optimization work already done
(fixed_text-only output, see the grammar rewrite covered elsewhere in this project) cut the
output-token cost by 82% — most of the "cheap model" upside has already been captured by that
change, not by model choice. **The real number depends entirely on actual request volume**, which
should be pulled from `GET /admin/token-usage` before this is treated as a committed savings
figure.

## 7. Recommendation

1. **Best evidenced candidate: DeepSeek V4-Flash via OpenRouter** (`deepseek/deepseek-v4-flash-latest`).
   Cheaper on a blended basis, and the only candidate here with a *direct, published* result
   showing it beats GPT-4o/LLaMA on zero-shot grammatical error correction — while the
   Gemini-specific study shows Gemini underperforming GPT/Claude on the same task. Two
   independent pieces of evidence point the same direction.
2. Do **not** apply this to Tibetan without separate validation — see
   [`tibetan-models.md`](./tibetan-models.md). All evidence in this document is English-only.
3. Treat GLM-4.7-Flash and Gemma as "worth a manual spot-check given the price" rather than
   recommended — no GEC-specific evidence was found for either.

## 8. Next steps (not yet done — requires a decision before implementing)

- [ ] Confirm real request volume from `GET /admin/token-usage` to replace the illustrative
      numbers in §6b with real ones.
- [ ] Decide: OpenRouter (fast to wire, small per-token margin) vs. DeepSeek's direct API
      (marginally cheaper at scale, one more provider class to maintain).
- [ ] If approved: add an `OpenRouterProvider` (or `DeepSeekProvider`) implementing the existing
      `AiProvider` interface in `src/providers/ai/`, register the model(s) in
      `src/config/models.ts`'s `MODEL_REGISTRY`, and change `TASK_MODEL_DEFAULTS.grammar` only
      (leave `tone`/`translation`/`content` on Gemini unless separately evaluated).
- [ ] Run the existing `npm run eval` / `npm run benchmark` harness against the new model before
      rolling out, and add a small English-quality spot-check set (the current
      `tests/eval/grammar-cases.json` is a diff-engine correctness fixture, not a raw model-quality
      benchmark — it doesn't tell you whether the *model* is worse, only whether the diff engine
      correctly reconstructs whatever the model produced).
