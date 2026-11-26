# Training a small Tibetan model: what Monlam does, what data exists, plan and cost (2026-11-25)

Research only. Nothing was trained. Sources are public pages; anything I could
not verify is marked.

## 1. Short answer

- **Yes, it is possible**, and published teams have done it for Tibetan on 3B–8B models.
- **Nobody has published a documented Tibetan model at phone size (0.8B–4B).** That is the gap we would fill.
- **The limit is data and licences, not money.** Clearly licensed human-written Tibetan text is only
  about 1.5–2.5 GB. Another 60–90 GB is downloadable but has no stated licence, most of it made by
  OpenPecha. Written permission for that is the biggest thing that can be unlocked.
- **Cost is small at realistic sizes:** about $15–65 of GPU time per pass for 1–2 GB, about $140–640
  for 10–20 GB (table in section 6). A real project costs 2–3 times that because of test runs.
- **The two video ideas do not help us today** (section 5).

## 2. How Monlam AI trains (public evidence only)

Monlam publishes **no training code, configs or hyperparameters**. Their GitHub org has 4,298 public
repos, almost all data (translation memories, OCR, speech) and app code. Most Hugging Face cards are
empty templates.

| What | What is public |
|---|---|
| Melong preview (2024) | A fine-tune of `buddhist-nlp/gemma2-mitra-base`: Gemma-2 **9B**, which others had already continued-pretrained on about 7B tokens of Buddhist text. Method and data not stated. |
| About 20 `tpo_*dpo*` runs (Dec 2024–Jan 2025) | Gemma-2 9B; the names suggest preference-tuning (DPO) runs. Cards are empty. |
| Melong v2 (the one we benchmarked as 2.5 / 2.8) | Weights and recipe not published; base model not verifiable. A press article says about 24 billion training tokens (unverified). |
| Translation | NLLB-600M fine-tune (2024). |
| Speech | wav2vec2 / MMS / Whisper-small fine-tunes (2023–2025). |
| Tibetan grammar or spelling correction | **Nothing found.** |

Personal GitHub of the engineer behind the Melong uploads (github.com/TenzinGayche, 26 public repos,
checked 2026-11-25): **no training code either.**
- A fork of `torchtune` (PyTorch's fine-tuning library, June 2025) with **no changes of his own**. It
  hints that torchtune was used, but the configs and scripts are not public.
- A fork of `vllm` (August 2025) with one change: a tool-calling parser for **Gemma 3** models. That
  is serving, not training. It hints that a Gemma 3 model was being served then; unconfirmed.
- `GEMBA-claude` (March 2025): scores translation quality using Claude as a judge (evaluation only).
- The rest are 2022–2024 data tools: text alignment, Prodigy annotation, a speech-to-text inference API.

What this means:
- Their approach is "fine-tune a large (9B+) Gemma on a lot of Tibetan text plus human Q/A". That is
  a normal, sound method, not an outdated one. I cannot say whether their current recipe is old or
  new, because it is not published.
- Their model is a **general Tibetan assistant**, served from a server. Nobody there has published a
  **small, on-device, correction-only** model. That is a different goal, and it is ours.
- In our own benchmark Melong was the best single model on Tibetan grammar (83–88), but it changed
  43% of correct texts, and DeepSeek plus our rules beat it (89.7% against 84%).

## 3. What Tibetan data exists

| Group | Examples | Size | Licence | Usable in a commercial product? |
|---|---|---|---|---|
| Clean and clearly licensed | `openpecha/BoCorpus` (classical, CC0, about 1.7 GB of text), Tibetan Wikipedia, newspaper set (CC BY) | **about 1.5–2.5 GB** | CC0 / CC BY | Yes |
| Real correction pairs | `BDRC/tibetan-spelling-correction-dataset` | 100,030 pairs | CC0 | Yes (transcription errors, not typing errors) |
| Downloadable, **no licence stated** | `openpecha/bo_pretraining_v1.0.0` (23 GB), `spsither/tibetan_monolingual_A` (48.6 GB) and `_gold` (14.5 GB), OpenPecha-Data on GitHub (16.3 GB, much of it OCR), Esukhia | **60–90 GB**, heavy overlap | None | **Only with written permission** |
| Machine-translated | CUTE (about 24 GB) | 24 GB | CC BY | Allowed, but risky to teach "correct Tibetan" from machine output |
| Not released | TIB-STC (Sun-Shine), the 41 GB private part of Banzhida | – | – | No |

Two facts to plan around:
- The clean text is **mostly classical Buddhist**. Modern everyday Tibetan with a clear licence is
  under 1 GB. A model trained only on classical text will "correct" modern writing toward classical style.
- **100 GB of unique, human-written Tibetan does not exist in the open.** After removing duplicates,
  the realistic ceiling is probably 20–50 GB (not measured).

## 4. The plan

**Step 0. Baseline (free, on a dev laptop, about a day).** Run Gemma 4 E2B/E4B and Qwen3.5 0.8B/2B/4B on
our existing Tibetan cases with the same harness as English. This tells us how far untrained small
models are from our rules alone (78%) and from AI plus rules (89.7%).

**Step 1. Pick the base model. Recommendation: Gemma 4, not Qwen.**
Measured on our 734 Tibetan texts:

| Tokenizer | Tokens per Tibetan character | Tokens in 1 GB of Tibetan |
|---|---|---|
| Gemma 4 | 0.68 | about 245 million |
| Qwen3.5 | 1.39 | about 505 million |

Qwen cuts Tibetan into twice as many pieces, so it is twice as slow and twice as costly on Tibetan,
both to train and on the phone. Qwen would need a Tibetan vocabulary added first (the Banzhida team
merged a 15,000-piece Tibetan vocabulary into Qwen2.5). Gemma 4 E2B is the phone candidate, E4B the
laptop candidate. Step 0 confirms or overturns this.

**Step 2. Teach it Tibetan (continued pre-training).** Train on plain Tibetan text, mixed with a
little English so it does not forget English. Latest evidence:
- A 2026 paper on Sardinian (Qwen2.5-3B, one 24 GB GPU, only 11.5 million tokens) found a
  high-rank LoRA beat full fine-tuning (28.5 against 21.0 BLEU). So start with high-rank LoRA; it is
  cheaper and safer.
- Qwen2.5-3B with 200,000 Tibetan texts cut perplexity from 2.98 to 1.54.
- Qwen2.5-7B with 72 GB reached Tibetan QA F1 63 against 53 for Llama3.1-8B.
Start with the 1.7 GB CC0 corpus. Add the larger sets only after permission.

**Step 3. Teach it to correct.** Training pairs "text with errors → corrected text", from three sources:
1. **Synthetic errors from our own rule engine**, run backwards: take correct text and break
   particles, shad, suffixes and spelling the way real writers do. Free and unlimited. A 2024 paper
   found synthetic errors add 0.8–6 points for low-resource grammar correction.
2. **BDRC's 100,030 real correction pairs** (CC0).
3. **Distillation:** corrections from our best pipeline (DeepSeek plus rules, 89.7%) on real modern
   Tibetan. About $22 per 100,000 examples at our measured price. We must first check the provider's
   terms allow training on its output.
The model outputs only the fixed text, as our app already expects.

**Step 4. Judge it.** Our 1,305 Tibetan cases, the same scorer, the length guard, and count of correct
texts changed. Then native-speaker review before anything ships (an earlier decision).

**Step 5. Ship it** as the Tibetan "private mode" in the apps and as the gate before the paid AI.
Keyboards stay on rules.

## 5. The two videos

| Idea | Verified? | Useful for us? |
|---|---|---|
| **AI edits a model's weights** (MIT, "Sparks of Weight-Space Programming") | Real. It changed 131,072 weights (0.016%) of Qwen3.5 0.8B; MATH-500 went from 7.9% to 48.1%. | **No, not for teaching Tibetan.** It removed a "thinking loop" that hid what the model already knew. The authors say it "could not add an ability the model lacked", and a small Gemma that rarely loops did not improve. The loop happens in thinking mode; we run with thinking off. |
| **Speed add-on** (real name DSpine, Tencent) | Real, 2–4× faster. | **Not today.** It exists only for Qwen3-8B and Qwen3.8-27B. Nothing for 0.8B–4B models. Worth watching. |

## 6. Cost to train, by data size

One pass over the data, full training, rented H100 at about $3 per hour (RunPod lists $2–4.40).

| Tibetan text | Gemma 4 E2B | Gemma 4 E4B | Qwen3.5 0.8B | Qwen3.5 2B | Qwen3.5 4B | Does this much data exist? |
|---|---|---|---|---|---|---|
| 1 GB | $14 | $32 | $12 | $28 | $66 | Yes, clean (CC0) |
| 5 GB | $70 | $160 | $60 | $140 | $330 | Needs permission |
| 10 GB | $140 | $320 | $120 | $280 | $660 | Needs permission |
| 20 GB | $280 | $640 | $240 | $560 | $1,320 | Needs permission; probably the unique ceiling |
| 50 GB | $700 | $1,600 | $600 | $1,400 | $3,300 | Only with duplicates or OCR noise |
| 100 GB | $1,400 | $3,200 | $1,200 | $2,800 | $6,600 | Not available as human-written text |

How to read it:
- **These are estimates, not quotes.** They rest on one published speed figure per GPU (about 18,400
  tokens per second for a 1.7B model and 6,400 for a 4B model, which I could not confirm in the
  paper's text) and on my measured token counts. The 0.8B figure is extrapolated. Treat every number
  as "could be half or double".
- **Multiply by 2–3 for a real project**: test runs, failed runs, evaluation.
- **Time:** 100 GB on Gemma 4 E4B is about 1,060 GPU-hours, 44 days on one GPU or about 6 days on eight.
- **Step 3 (correction training) is the cheap part:** 500,000 pairs for 3 passes is about $30–100 of
  GPU time, plus about $110 for teacher answers (section 6.3). The "$5–30" figure from earlier holds
  for a small LoRA run on about 50,000 pairs. It does not cover teaching the language.

### 6.1 How big 20 GB is

| Base model | Tokens in 20 GB of Tibetan (measured tokens per character) |
|---|---|
| Gemma 4 | about 4.9 billion |
| Qwen3.5 | about 10.1 billion, so twice the cost and time |

Everything below uses Gemma 4, the recommended base.

### 6.2 Cost and time per method, 20 GB, rented H100 at about $3 per hour

| Method | What it does | Gemma 4 E2B (phone) | Gemma 4 E4B (laptop) |
|---|---|---|---|
| **Full continued pre-training** | Updates every weight; learns the most Tibetan | about 94 GPU-hours, **$280**. About 4 days on 1 GPU, 12 hours on 8 | about 213 GPU-hours, **$640**. About 9 days on 1 GPU, about a day on 8 |
| **LoRA continued pre-training** (high rank) | Trains a small add-on; about 1.4× faster, less memory | about 67 h, **$200** | about 150 h, **$450** |
| **QLoRA** (4-bit LoRA) | Fits on small GPUs, slower per token | On rented RTX 4090/5090 ($0.35–0.70/h): similar money, 2–3× more days | Same |
| **Pre-training from scratch** | A brand-new model | **Not sensible:** a 1–2B model needs 20+ billion tokens; all open Tibetan is about 5 billion | Same |

- Two passes over the data (common) doubles these.
- Mixing in 10–20% English, so the model does not forget English, adds 10–20%.

### 6.3 Distillation: teaching it to correct

1. **Teacher answers:** our best pipeline (DeepSeek plus rules, 89.7%) corrects real Tibetan text.
   About $0.22 per 1,000, so **500,000 examples ≈ $110**, 1–3 days because of API rate limits.
   Check first that the provider's terms allow training on its output.
2. **Synthetic errors from our rule engine:** break correct text the way people do. Free, unlimited.
3. **BDRC's 100,030 real pairs** (CC0). Free.
4. **Training on the pairs:** 500,000 pairs × 3 passes ≈ 750 million tokens.

| | Gemma 4 E2B | Gemma 4 E4B |
|---|---|---|
| Training on the correction pairs (H100) | about 14 GPU-hours, **$30–45** | about 33 hours, **$70–100** |
| Teacher answers (500,000) | $110 | $110 |

A stronger form, **logit distillation** (a big open model teaches the small one word by word), costs
about 2–3 times more. Only worth it once we have a good big Tibetan teacher; later, not now.

### 6.4 The whole project at 20 GB

| | Gemma 4 E2B | Gemma 4 E4B |
|---|---|---|
| Continued pre-training (full) | $280 | $640 |
| Correction training + teacher answers | about $150 | about $210 |
| **One clean run** | **about $430** | **about $850** |
| **Realistic, with test runs and failed runs (×2–3)** | **$800–1,300** | **$1,700–2,600** |
| Calendar time | about 1–2 weeks | about 2–3 weeks |

Data work (removing duplicates, dropping bad OCR, holding back a test set) runs free on the laptop
in a day or two.

### 6.5 Training on the laptop (RTX 5070 Laptop, 8 GB GPU memory, 32 GB RAM, 90 GB free disk)

- **Full training does not fit.** It needs about 16 bytes per weight, about 80 GB of GPU memory for
  Gemma 4 E2B. Only QLoRA fits in 8 GB.
- **Estimated speed:** about 1,000–1,500 tokens per second for E2B with QLoRA. **Not measured;** a
  1-hour test run would replace this guess.

| Job on the laptop | Estimated time |
|---|---|
| 20 GB continued pre-training, E2B | about **40–55 days** non-stop |
| 20 GB continued pre-training, E4B | about **3–4 months**, if it fits in memory at all |
| Pilot: 100 MB of Tibetan, E2B | about **5–8 hours** |
| Correction training, 50,000 pairs | about **half a day** |
| Correction training, 500,000 pairs | about **5–8 days** |
| Baseline test of the small models on our Tibetan cases | about **1 day**, no training |
| Data cleaning and de-duplication of 20 GB | about **1–2 days** (CPU) |

- **Cost on the laptop:** no rental, only electricity. But weeks at full heat wear the laptop, and
  it cannot be used meanwhile.
- **Use the laptop for:** the baseline, the speed test, the 100 MB pilot, a first correction model
  on 50,000 pairs, and data cleaning.
- **Rent a GPU only for the big 20 GB run**, after the pilot shows Tibetan quality improves.

### 6.6 Order and budget

| Step | Where | Cost | Time |
|---|---|---|---|
| 1. Baseline of small models on our Tibetan cases | Laptop | $0 | 1 day |
| 2. 1-hour test training to measure real speed | Laptop | $0 | 1 hour |
| 3. Pilot: 100 MB + correction training on 50,000 pairs | Laptop | about $10 (teacher answers) | 1–2 days |
| 4. Full 20 GB run + correction training | Rented H100 | $430–850 per clean run; $800–2,600 realistic | 1–3 weeks |
| 5. Native review, then ship as private mode / gate | – | reviewer time | – |

### 6.7 Does more data help?

Yes, with diminishing returns. Published Tibetan work: 200,000 texts on Qwen2.5-3B cut perplexity
from 2.98 to 1.54; 72 GB on Qwen2.5-7B reached Tibetan QA F1 63 against 53 for Llama3.1-8B.
More than raw size, three things matter:
- **Kind of text:** modern Tibetan helps a modern-writing checker more than another 20 GB of classical.
- **Cleanliness:** OCR errors in training text teach the model those errors.
- **Duplicates:** the big sets overlap; 60–90 GB is probably 20–50 GB unique (not measured).

The biggest single technique for understanding a language is **continued pre-training** on plain
text in that language before any task training. The biggest for speed is the **tokenizer**: Gemma 4
needs half the tokens Qwen needs for Tibetan.

### 6.8 Hosting our own Tibetan model vs the API

| | English | Tibetan |
|---|---|---|
| Today's cost | about $12 per million checks (ling) | about $160–220 per million checks (DeepSeek chain) |
| Tokens per check | about 460 | about 1,580 (1,335 in, 241 out, measured) |
| Own GPUs (RTX 4090s, 50% load, unmeasured estimate) | about $19 per million checks | about $63 per million checks |

- English: do not host; the API is cheaper.
- Tibetan: hosting could cost about a third of today, but only above roughly 3–4 million Tibetan
  checks a month (two always-on GPUs cost about $642 a month whatever the traffic), and only once a
  trained model gets close to our current 89.7%.
- Order for Tibetan: train first, run on the device second, host only if volume passes a few
  million checks a month.
- **More data is not automatically better.** Useful gains were published with far under 1 GB. I would
  spend on 1–2 GB first, measure, then decide on 10–20 GB.

## 7. Risks

- Licences: most Tibetan data has none stated on the card. OpenPecha says its data is open; add a
  licence (CC0 or CC BY) to each card, and check sets built from BDRC, Esukhia or web sources.
- Classical bias: little clean modern Tibetan exists.
- Over-correction: weak models change correct text. Our rules change 0 correct texts; a model must
  stay close to that.
- Honest ceiling: our rules plus the hosted AI score 89.7%. A small model may not reach that. Its job
  is private/offline mode and the gate, not replacing the hosted AI.
- Teacher terms: check before distilling from any provider's output.

## 8. What is needed from OpenPecha and the team

1. A yes to run step 0 (the baseline, free, local).
2. From OpenPecha: written permission (or a licence) for `bo_pretraining_v1.0.0`, the `spsither`
   monolingual sets and OpenPecha-Data, and whether a clean modern-Tibetan set exists.
3. Whether `openpecha/gemma3-tibetan-base` (about 1B, no card) is yours to describe: how it was
   trained and on what.

## Sources

Monlam: github.com/MonlamAI, huggingface.co/MonlamAI, huggingface.co/TenzinGayche/Monlam_Melong_preview,
tibetexpress.net/?p=19901 ·
Data: huggingface.co/datasets/openpecha/BoCorpus, huggingface.co/datasets/BDRC/tibetan-spelling-correction-dataset,
huggingface.co/datasets/spsither/tibetan_monolingual_A, github.com/OpenPecha-Data ·
Tibetan training: arxiv.org/abs/2507.09205, arxiv.org/abs/2512.03976, arxiv.org/abs/2503.18288,
arxiv.org/abs/2503.12051 · Methods: arxiv.org/abs/2605.09015, arxiv.org/abs/2403.05493,
arxiv.org/abs/2406.11477 · Videos: rikiyat.github.io/blog/weight-space-programming,
github.com/Tencent/DSpine · Prices: runpod.io/gpu-cloud/pricing, lambda.com/pricing ·
Speed: arxiv.org/abs/2601.16018 (unconfirmed), docs.nvidia.com NeMo GPT performance page.
