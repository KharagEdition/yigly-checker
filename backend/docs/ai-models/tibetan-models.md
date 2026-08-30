# Tibetan Models — Benchmarking Plan (Phase 2, Not Started)

Status: **planning only — no benchmark has been run yet.** This is intentional: we do not have a
real, labeled Tibetan grammar-correction dataset in this repo yet, and benchmarking model quality
without one would just be a guess dressed up as a number. This document exists so the plan is
written down before Phase 2 starts, not to report results that don't exist yet.

## 1. Why Tibetan needs its own document (not just reuse `english-models-benchmark.md`)

Tibetan is this product's **primary** language (per `PROJECT_SPEC.md`: *"YiglyChecker is a
Grammarly-style mobile writing assistant with a primary focus on the Tibetan language"*), but it
is also an extremely low-resource language for every mainstream LLM — open or closed. This is not
a guess; it's a direct research finding:

> The **TLUE benchmark** (Ti-MMLU: 11,528 Tibetan-language questions across 67 subjects) evaluated
> GPT-4o, GPT-3.5-Turbo, Claude-3.5-Sonnet, Gemini-1.5-Flash, O1-Mini, LLaMA-3.1-405B/8B,
> Qwen-2.5-72B, DeepSeek-V3, and DeepSeek-R1 on Tibetan-language understanding. The whole reason
> the paper's authors built a dedicated Tibetan model afterward (Sun-Shine 2.0, below) is that
> **none of the above — proprietary or open, large or small — were good at Tibetan out of the box.**
> Source: "TFD: A Comprehensive Structured Tibetan Foundation Dataset for Low-Resource Language
> Processing and Large-Scale Modeling," arXiv:2503.18288.

**Conclusion carried over from `english-models-benchmark.md`:** the DeepSeek/Llama/Qwen
recommendations in that document are English-only findings. There is currently **no published
evidence that any of them are better than Gemini at Tibetan** — they might be equally weak, or
worse. This must be tested separately, with real Tibetan data, before any model swap is applied
to Tibetan traffic.

## 2. What a real benchmark needs that we don't have yet

The existing `backend/tests/eval/grammar-cases.json` (12 Tibetan cases) is **not sufficient** for
this purpose — it's a fixture for testing `computeCorrections()` (the server-side diff engine),
i.e. it validates "does our code correctly turn (original, model's fixed_text) into a
corrections list," not "is the model's fixed_text actually correct Tibetan." Those are different
questions. A real model-quality benchmark needs:

1. A labeled dataset of (erroneous Tibetan text → correct Tibetan text) pairs, at meaningful
   scale (dozens of hand-picked examples isn't enough to trust a precision/recall number — the
   English GEC literature typically benchmarks on thousands of sentence pairs, e.g. BEA-2019).
2. Native-speaker-verified corrections, ideally spanning the same error categories this app
   already classifies (`spelling`, `grammar`, `punctuation`, `honorific`, `word_choice`) so we can
   report per-category accuracy, not just an aggregate score.
3. Coverage of honorific register shifts specifically — this is a Tibetan-specific error category
   this app cares about (see `HONORIFIC_SYLLABLES` in `src/utils/grammar-diff.ts`) that has no
   equivalent in English GEC benchmarks, so it can't be borrowed from existing English datasets.

## 3. Real datasets identified so far (candidates to source for Phase 2)

These are actual academic resources found during research — not hypothetical:

| Dataset | Size | What it contains | Fit for this benchmark |
|---|---|---|---|
| **TFD (Tibetan Foundation Dataset)** | 11B+ tokens | Structured Tibetan corpus: classical literature, religious texts, modern news, conversational data, safety-alignment prompts, human preference annotations | Good source for pretraining-style validation; would need to extract/construct an error-correction subset — not itself a ready-made GEC pair set |
| **CUTE parallel corpus** | 934K aligned Tibetan-Chinese-English triplets + 990K Tibetan-only texts | Cross-lingual aligned text, used to fine-tune Qwen2.5-3B for Tibetan in a public project | Useful for translation-quality checks; would need error-injection or a second erroneous-text pass to become a GEC pair set |
| **TLUE / Ti-MMLU benchmark** | 11,528 questions, 67 subjects | Zero-shot Tibetan understanding benchmark (used to test GPT-4o/Claude/Gemini/Llama/Qwen/DeepSeek) | Best fit for a general "does this model understand Tibetan at all" score, but it's a knowledge/comprehension benchmark, not a grammar-correction benchmark specifically |

None of these are downloaded or integrated into this repo yet — sourcing and licensing them is
the first concrete task of Phase 2.

## 4. Models that actually test well on Tibetan (found in research) — and why they don't fit today's architecture

| Model | What it is | Why it's not a drop-in replacement today |
|---|---|---|
| **Sun-Shine 2.0** | Built on Qwen-3 (8B params), fine-tuned on the TFD dataset (11B+ Tibetan tokens incl. classical/religious texts, chain-of-thought data). Paper claims it **outperforms 671B-parameter general models** on Tibetan-specific tasks. | Research release (GitHub/Hugging Face) — **no hosted pay-per-token API**. Using it means self-hosting: GPU rental (hourly compute cost, not per-token), deployment/serving setup (e.g. vLLM/TGI), and ongoing ops — a fundamentally different cost model than the rest of this app's AI stack. |
| **TiLamb-7B** | LLaMA2-7B with vocabulary extended for Tibetan script (32K → 61,221 tokens), incrementally pretrained on 26GB of Tibetan text. | **Base model only** — not instruction-tuned. Can't currently follow a "fix the grammar in this text" instruction; would need further fine-tuning before it could serve this app's grammar-check endpoint. |

## 5. Proposed benchmark methodology (mirrors the existing English harness)

Once a real dataset is sourced, reuse the existing eval infrastructure rather than building new
tooling from scratch:

1. Extend `backend/tests/eval/grammar-cases.json`'s schema (or add a parallel
   `tibetan-benchmark-cases.json`) with the sourced, native-speaker-verified pairs.
2. Reuse `backend/tests/eval/score.ts` (`scoreCase` / `aggregate`) — it already reports
   precision/recall/F1/type-accuracy and is language-aware (`isTibetan` branch in
   `grammar-diff.ts`'s tokenizer already handles Tibetan grapheme clusters correctly, per the
   100% score on the current 12-case fixture).
3. Add a second dimension the current harness doesn't have: **compare candidate models against
   each other**, not just validate our own diff engine. This means calling each candidate model
   (Gemini 2.5 Flash-Lite as baseline, plus whatever came out of Sun-Shine/self-hosting
   feasibility research) with the same Tibetan input and scoring `fixed_text` against the
   gold-standard correction — the current harness only tests the diff engine given a
   *known-correct* `fixed_text`, it does not evaluate whether the model produced a good
   `fixed_text` in the first place.
4. Report per-category accuracy (spelling / grammar / punctuation / **honorific** / word_choice)
   since honorific register is a Tibetan-specific concern with no English equivalent.

## 6. Open questions for a team decision before Phase 2 starts

- [ ] Which dataset(s) from §3 can actually be licensed/sourced, and by whom (native-speaker
      review capacity needed for verification)?
- [ ] Is self-hosting a specialized model (Sun-Shine 2.0) on the table at all, given it's a
      different cost model (GPU rental) than the rest of the AI stack? If not, Phase 2 may
      conclude "no better option than Gemini exists today for Tibetan," which is itself a useful,
      honest result — not a failure.
- [ ] Minimum dataset size to trust a reported precision/recall number (suggest: at least 100–200
      labeled pairs across all 5 error categories, scaled up from the current 12-case fixture,
      before publishing any comparative claim).

## 7. Status

**Not started.** This document is the plan. Do not treat any number in
`english-models-benchmark.md` as applicable to Tibetan traffic — that document is explicitly
English-only, and this one has no results yet to compare against it.
