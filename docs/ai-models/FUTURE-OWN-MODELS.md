# Future improvement: our own small models (Tibetan and English)

Status: research only, nothing built. Written 2026-11-02 from the research and discussion that followed the
Tibetan and English benchmarks. Read this before starting any self-hosting or fine-tuning work.

Related docs: [TIBETAN-GRAMMAR-ENGINE.md](TIBETAN-GRAMMAR-ENGINE.md), [ENGLISH-MODEL-ROUTING.md](ENGLISH-MODEL-ROUTING.md).

## 1. Summary

| Question | Answer |
|---|---|
| Should we self-host now? | **No.** Hosted APIs are cheaper at every volume we looked at (10B to 100B tokens a month, input plus output). |
| Should we train our own small model? | **Maybe, after a cheap pilot (under $500).** The reason would be cost, speed, ownership and independence from a vendor. It is not obviously better accuracy. |
| What is the bar to beat? | Tibetan: DeepSeek v4.1-flash-1017 plus the rules engine. In our measurement it fixed 86% of errors and got 56% of whole texts exactly right at about $0.22 per 1,000 requests, on only 66 cases, so a few points are noise. English: Ling 3.0 Flash at about $0.0116 per 1,000 requests. |
| Is the 100 GB of "clean" Tibetan text enough to train on? | **Not as it is.** Its sources, licences, error rate and writing style are unknown, and book Tibetan is not what users type. Audit it first. |
| Should user thumbs up/down be the main training data? | **No.** Use it first as behavior metrics, later as a refinement layer. |

## 2. Self-hosting economics

### 2.1 English (benchmark of 2026-10-23, 758 requests per model)

- A typical request is about 740 tokens (about 655 in, about 81 out), of which about 450 tokens are the same instruction text every time.
- 10B tokens a month is about 13.5M requests (about 5 per second on average). 100B is about 51 per second.
- API cost per month, as measured in the benchmark with cached input at the cached rate:

| Model | 10B | 20B | 50B | 100B |
|---|---|---|---|---|
| Ling 3.0 Flash (current English model) | $141 | $282 | $706 | $1,411 |
| DeepSeek v4-flash | $605 | $1,211 | $3,027 | $6,054 |
| DeepSeek v4.1-flash | $713 | $1,427 | $3,567 | $7,133 |
| Gemma 4 31B | $1,128 | $2,256 | $5,640 | $11,280 |
| Gemma 4 26B-A4B | $1,708 | $3,417 | $8,542 | $17,084 |
| Qwen3.6 35B-A3B | $1,906 | $3,811 | $9,529 | $19,057 |

- Renting GPUs (reserved H100 about $2.75/hour, H200 about $3.75/hour; on-demand about 45% more). GPU rent only, optimistic to cautious capacity:

| Model and setup | 10B | 20B | 50B | 100B |
|---|---|---|---|---|
| Gemma 26B or Qwen3.6 35B (1 H100 per copy) | $4.0k | $4.0-6.0k | $6.0-14.1k | $10.0-28.1k |
| Gemma 4 31B (1 H100 per copy) | $4.0-6.0k | $4.0-10.0k | $10.0-22.1k | $18.1-44.2k |
| Ling 3.0 Flash (4 H100 per copy) | $16.1k | $16.1k | $16.1-40.2k | $32.1-80.3k |
| DeepSeek v4-flash (4 H200 per copy) | $21.9k | $21.9k | $21.9-43.8k | $43.8-87.6k |
| DeepSeek v4.1-flash (8 H200 per copy) | $43.8k | $43.8k | $65.7-87.6k | $109.5-175.2k |

- Add about **$12,000-25,000 a month for engineering** (my estimate: half to one full-time engineer for on-call, upgrades and setup). The Tibetan estimate of $8-15k given earlier should also be raised to this.
- Sizing rule used: copies = max(2, ceil(average tokens per second x 2 / 0.7 / capacity per copy)). That means planning for twice the average traffic, never going above 70% load, and keeping at least two copies for safety.
- **Conclusion:** the API wins for every model we would use. The small mixture-of-experts models could beat their own API price at 50-100B tokens on GPU rent alone with optimistic capacity, but not Ling's API ($1.4k at 100B) and not after the engineering cost.
- **Weak point:** capacity per GPU is an unmeasured, derived estimate that could be 3-4 times higher or lower. No source measured our request shape. The best data point is a Qwen3.5-35B-A3B test on one H200: 9,632 tokens per second overloaded, 4,735 at a steady 8 requests per second.
- Not included: a spare copy for testing and failures (20-50% more GPUs), multiple regions, slow startup of 300-500 GB weights.

### 2.2 Tibetan (benchmark tib-2026-10-27, 44 models)

- Same conclusion: stay on the API. Self-hosting only makes sense for small models.
- Qwen3.6 35B-A3B breaks even against the Tibetan API price at roughly 15B tokens a month, before engineering cost.
- Fine-tuning Qwen3.6 35B-A3B on DeepSeek 1017's answers was estimated at about $1,500-4,000 in cash plus 3-5 engineer-weeks, using LoRA, with a $300 pilot first.

### 2.3 Licences (verify before committing)

- Allowed for commercial self-hosting: Ling 3.0 Flash, DeepSeek v4-flash and v4.1-flash (MIT), Qwen3.6 (Apache 2.0), Gemma 4 (model cards say Apache 2.0, but Google's page also links separate terms of use: read them), Nemotron (OpenMDW 1.1).
- Not recommended: Llama 4 Maverick (naming rule, user-count threshold, 8 or more GPUs).
- Grammarly's CoEdIT weights are CC-BY-NC-4.0 (non-commercial) and cannot ship in our product.
- Unverified: whether DeepSeek v4.1 outputs may be used to train another model. Read their API terms before any distillation spend.

## 3. Why the GPU choice matters (plain-language model)

Think of a restaurant: the model is the recipe book and ingredients (they must sit in GPU memory), the GPU is the kitchen, each request is one order on a notepad, memory speed is how fast the cook walks to the pantry, and batching is one trip serving many orders.

- **H100 is not a hard minimum.** It gives 80 GB of memory, 3.35 TB/s of memory speed and FP8 support. We priced H100 because the throughput data we found was measured on H100 and H200.
- Small models fit on cheaper cards: Gemma 4 26B (about 26 GB in FP8), Gemma 4 31B (about 31 GB), Qwen3.6 35B (about 36 GB). An L40S has 48 GB and about a quarter of H100 speed at about a third of the price (roughly $0.8-1.2/hour, from memory, not checked). A 24 GB card fits Gemma 26B only in 4-bit, with some quality loss. The A100 has no FP8.
- Cost per word ends up similar for L40S and H100. A two-copy floor on L40S would be about $1,300-1,800 a month (my estimate). **Not yet priced in the tables above: add an L40S column if self-hosting is revisited.**
- **More GPUs, two ways:**
  1. *Copies* (each GPU holds the full model): twice the GPUs gives twice the requests per second, the same speed per request, and redundancy. This is right for models that fit on one GPU.
  2. *Splitting* one model over several GPUs: only for models too big for one, and it costs communication overhead. Do not split Gemma or Qwen3.6, make copies.
- Two copies is the minimum for **safety**, not speed.
- **Different models, same size, different speed:** speed depends on how much is read per word. A dense 31B model reads all 31 GB for each word. A 26B mixture-of-experts model uses only about 4 GB of it, so one GPU serves it to many more customers.
- **Handling load:** a load balancer sends each request to **one** copy, using least-busy routing, with health checks to drop a dead copy. Sending one request to both copies (hedging) wastes capacity and is only for rare high-priority cases. Never mix different models in one pool: keep one pool per model, each sized for its own traffic, and let the app pick the pool by task.
- The real problem is the **queue**: if orders arrive faster than a copy finishes them (for example 70 per minute against 60), waiting time grows without limit. Fix it with another copy or by using the API as overflow.

## 4. Training our own model: options

| | A. Break clean text with a script | B. Distil a teacher LLM (20-50k passages) | C. Human-checked data | D. User thumbs up/down |
|---|---|---|---|---|
| Good at | Cheap volume, control per error type (our 11 types), proven for low-resource spelling (TiSpell: about 50k corrupted sentences) | Realistic whole passages including tone and rewrite, about $10-60 of teacher calls per 50k passages (estimate) | Honest evaluation and the best fine-tuning signal (UA-GEC, Ukrainian: 20-35k human-corrected sentences) | Real user writing and real mistakes, tuning strictness |
| Can go wrong | Errors may not match real ones; no register; source may have OCR noise; may over-correct clean text | Inherits the teacher's Tibetan errors; a student is usually capped near its teacher (plausible for correction, untested for Tibetan) | Slow, costs native reviewer time (no sourced price), reviewers disagree | Noisy, biased, most users never click, privacy rules |
| Time | Days to weeks | Days to weeks plus review | Weeks to months | Months |

Key evidence:

- Stahlberg and Kumar (2021): synthetic errors matched to the target error mix came close to real data (reported 48.0 vs 50.4 F0.5 on BEA-dev; **these two numbers could not be re-verified**), while untagged synthetic errors were worse.
- Low-resource negative result (arXiv 1910.00353): adding synthetic data overfit quickly and hurt Czech, German and Russian. arXiv 2406.17456 says common synthetic methods diverge from real error distributions, which is why they are used mostly for pretraining.
- Luhtaru et al. 2024: model-generated errors added about 2-2.4 F0.5 over gold-only training. Probabilistic noise added only 0.6-1.5.
- Kiyono et al. 2019: back-translation beat simple direct noise for pretraining. Mixing synthetic and real data at one level gave no gain, so train in stages.
- Imitation paper (Gudibande et al.): copying a strong model mostly copies style, but narrow-task imitation works. GPT-4 few-shot dropped to 40.1 F0.5 on Ukrainian, a warning for weakly supported languages like Tibetan. A 2026 EACL Findings paper (arXiv 2601.16278) found small synthetic sets let small models beat the large generator in low-resource languages, but for classification, not correction.
- Over-correction: ChatGPT scored 53.2 F0.5 on CoNLL-14 against 66.3 for GECToR because it over-edits. GECToR's last stage (including error-free sentences) added +2.8 to +5.9.

## 5. The 100 GB Tibetan corpus: what we know

- The largest published Tibetan corpus is 72 GB (TJUNLP, about 8.5B tokens, includes non-Tibetan synthetic data). TIB-STC is 18 GB. BoCorpus (clean, declared MIT) is about 1,039 records and 603M characters, all Buddhist canon.
- TJUNLP is mostly web text (64.8 GB web, 7.5 GB books). "Books are 90% correct" is not measured.
- Nothing in our repo describes our 100 GB: sources, licences, error rate, writing style.
- Publicly accessible does not mean licensed for commercial training. The legal status of premodern Tibetan texts for ML training was not found.
- Select by quality and register, not size. A few hundred million tokens of modern text is enough for continued pretraining.

## 6. Recommended pipeline

**Month 1: measure first**

1. Audit the corpus: sample about 500 passages, tag by register (classical, religious, news, modern, web), run the rules engine for the real error rate, check language ID, OCR noise and duplicates, and write a table of licence and rights holder per source. No unlicensed source enters training.
2. Build a human-checked set: two native reviewers plus an adjudicator, 1,000-2,000 user-style passages with 30-50% already correct, growing toward 3-10k pairs. Measure reviewer agreement first. Fallback if reviewers are hard to find: a 500-case set. First resolve the docs conflict about whether the 734 cases were natively reviewed (the data says reviewed, the engine doc says no Tibetan speaker has reviewed them yet).
3. Measure tokens per character of Tibetan on the DeepSeek, Qwen and Gemma tokenizers. It is free. Tibetan costs 0.7 to 2+ tokens per character, and IndicGenBench reports fertility of 19.9 on OpenAI's tokenizer.
4. Run the pilot (section 7).

**Month 2: scale what the pilot supports**

- Stage 1: 100k-1M clean modern passages with synthetic errors in the real proportions. Gold-error mix today: particle agreement about 57%, tsheg and shad about 18%, honorific about 11%, missing ergative about 9.5%, spelling about 4%.
- Stage 2: filtered teacher answers. Stage 3: human-checked pairs plus many already-correct passages. Train the stages in order, do not pool them.

**Month 3: ship carefully**

- Evaluate (section 8), quantize and measure, shadow-deploy behind the rules engine with the API as fallback, and turn on consented feedback collection.

**Model and method (Tibetan)**

- No strong open Tibetan base model found. Pilot a 4B and an 8-9B permissively licensed instruct model. TiLamb, Sun-Shine and TJUNLP models have unclear or no stated licences. The "Sun-Shine 2.0 beats 671B models" claim in our older docs is not supported by the paper abstract: do not plan around it.
- LoRA or QLoRA first. In one Hindi comparison (Airavata), LoRA kept English better than full fine-tuning, but the evidence is thin, so treat it as a hypothesis.
- Tokenizer extension: in Hindi, about 10K added tokens with mean-of-subwords initialization scored 25.24 vs 17.82 for random. A Polish study found extension sometimes worse. Test with and without.
- Continued pretraining is the expensive step. Hindi needed about 200M tokens. Sailor2 used 500B tokens for 13 languages and showed it is necessary when base support is near zero (Khmer 0.11 to 0.43). A 3B Tibetan study improved perplexity but Chinese-to-Tibetan translation stayed unusable (chrF 6.6). Do it only if the pilot shows the base cannot handle Tibetan, and use an English and Chinese replay mix.
- Cost (my estimates, no source reports them): LoRA on 4-9B over 50-100k examples is tens of GPU hours (low hundreds of dollars). Continued pretraining on about 1B tokens of an 8B model is likely thousands, low confidence.
- Spelling-level checks only: a small encoder like TiSpell's RoBERTa (F1 about 92 on 1,000 real sentences, baselines within 1.3 points) is a light option.
- Quantization: studies (Marchisio 2024, Marie and Fujita 2025) say low-resource and non-Latin languages degrade more, especially under 10B. Use 8-bit for Tibetan until a sweep with Tibetan calibration text and native review shows 4-bit is safe.

## 7. Cheap pilot (under $500, my estimate, excluding reviewer time)

0. Free: re-run the DeepSeek pipeline on all 734 cases with a prompt that lists the allowed error types and batches texts (a 2026 paper by Karpo and Chernodub reports less over-editing). Measure tokenizer fertility. Run the corpus audit.
1. Have a native speaker grade 300 DeepSeek outputs on realistic passages to learn the teacher's error rate.
2. Train four arms on 5-10k examples each, on a 4B and an 8-9B base:
   - A: broken clean text (rules plus model-generated errors).
   - B: filtered distillation.
   - C: mix of A and B.
   - D: the mix plus 2k human pairs.
   - Also run a learning curve at 2k, 5k, 10k and 25k. Estimated $150-300 GPU time plus $20-60 teacher calls.
3. Score on the real-error dev set, the clean-text set and per-type recall. Run the 734 benchmark once at the end.

Decision rules (proposed; fix numeric thresholds before running):

- If A matches B within noise **on the real-error dev set and on the clean-text false-positive set** (not only the aggregate score), choose the corpus route.
- If B clearly beats A, the corruption mix is wrong: recalibrate from real samples.
- If D far exceeds C, human data is the bottleneck: spend on reviewers.
- If no arm beats DeepSeek plus rules, keep the hosted pipeline and invest in prompts and rules.

## 8. Evaluation setup

- Keep the 734 benchmark untouched until the final run. Tune on a separate real-error dev set (synthetic-only tuning does not predict real-user results).
- The benchmark is hard (373 hard cases) and only 9.1% already correct (67 clean controls), so it is a poor false-positive check. Build 1,000+ native-verified correct passages as a separate clean set.
- Do not let the teacher judge students trained on its output. If an LLM judge is used, state which model and show its agreement with natives on a sample.
- Leakage hashing: NFC-normalize, strip tsheg, shad and whitespace variants, hash full texts and every shad-delimited sentence of all Tibetan benchmark files (inputs, expected texts, references across grammar, tone, humanize, translation), add MinHash or n-gram near-duplicate checks (classical texts reuse formulas), and drop matches. We already found 14 sentences shared between grammar and the other files.
- Metrics: exact whole-text match; error recall and precision overall and for each of the 11 subtypes; false-positive and edit rate on clean text, reported separately from F0.5; edit minimality; bootstrap confidence intervals (66 cases is too small). Our ground-truth harness (734 of 734 pass on gold answers) can score a model as a drop-in answerer.
- Report results separately by register (colloquial, modern formal, news, religious or classical, honorific vs plain) and include correct-but-unusual passages so the model does not "fix" valid classical or dialect forms.
- The honorific list and classifier were learned from the benchmark, so scores on it are partly in-sample. Keep the benchmark private and add a fresh hidden set each release.
- Run a regression suite on every checkpoint: English grammar benchmark (354 cases), translation sanity, instruction following. Suggested pass line: no more than 2 points lost on English.
- Tibetan specifics: fix one canonical Unicode form (stacked-glyph order, variant tsheg) for corpus, benchmark and tokenizer. Filter OCR noise and Wylie-mixed text. Ask native reviewers to state a spelling norm (China vs diaspora, Central/Amdo/Kham) before labelling.

## 9. What others did and what we copy

**Grammarly (GECToR, CoEdIT, mEdIT)**

- GECToR: three stages, about 9M synthetic pairs, then about 500K real learner sentences, then about 34K sentences including some error-free. BEA-2019 F0.5 72.4 single, 73.6 ensemble, up to 10 times faster than seq2seq. A later ensemble-plus-distillation round reached 76.05 ensemble and 73.21 single.
- CoEdIT: instruction-tuned FLAN-T5 (770M, 3B, 11B) on about 82K pairs, beat much larger models in a small human evaluation (64% vs 10% on 50 inputs). The public dataset is Apache-2.0 but a reduced 70,783-row release, and its upstream sources have their own licences.
- mEdIT: about 10K examples per language and task. Grammarly says more data did not noticeably help (numbers unpublished). Hindi GEC scored 32.61 ERRANT vs 49.4 for the previous system, and mEdIT is not in Grammarly's product.
- Production stack: neural rewriter plus tagger plus linguist-written rules, with precision and recall tuned from accept, dismiss and revert behavior.
- Copy: the three-stage order, small curated sets, task instruction templates mapped to our error types, the rules engine beside the model, behavior-based threshold tuning, ensemble-to-student distillation.

**Indic and other low-resource projects**

- OpenHathi and Airavata: Llama-2 vocabulary extension plus LoRA, translation-first, then instruction tuning on filtered translated data. Hindi trailed English by 5-15 points.
- Sarvam-1 (2B) built an Indic tokenizer (fertility 1.4-2.1 vs 4-8), beat Llama 3.1 8B on Indic tasks but scored much worse on English MMLU (47.64 vs 61.19), and used about 120K GPU hours.
- Sailor2: continued pretraining with replay, then SFT, then DPO.
- Hi-GEC (Hindi): about 8,137 human-edited sentences plus round-trip translation for synthetic errors.
- Copy: measure tokenizer cost first, mean-init extension if it tests well, LoRA, a few thousand human-edited sentences as the anchor, native test sets (translated tests hide gaps), a language-consistency check on outputs.
- Skip: from-scratch pretraining and machine-translated Tibetan instruction data (TJUNLP reported Google-Translate Tibetan instructions were low quality).

## 10. English: a light model with big-model accuracy

- Narrow grammar: small specialised models can match large prompted ones.
  - GECToR-style taggers (about 125-355M parameters) reach 71.5-72.4 BEA-2019 F0.5.
  - Fine-tuned Gemma 2 reached 77.41 (9B) and 78.70 (27B), with the training schedule matched to the error rate the main driver.
  - A prompt-only Gemini 3.1-Pro reaches 78.32.
  - A T5-large post-corrector (PoCO) turns an over-correcting LLM into 75.7, and T5-base is about 1 point lower.
  - Zero-shot GPT-4 scored 58.2 on CoNLL-14.
  - Tiny decoders under 2B did poorly (Gemma 2B about 16 F0.5), but that used old bases and a naive setup.
- Open-ended rewrite and humanize: no comparison found. "Same accuracy at small size" is proven only for narrow grammar.
- Plan: pilot a 1.5B, 4B and 8-9B ladder on our English benchmark (354 cases). Use about 50-100k mixed examples (about 10k per task, as in mEdIT) with many already-correct inputs and teacher labels from taxonomy-bounded prompts. Ground the teacher's output rather than copying it blindly (as PoCO does).
- Estimated cost: $100-400 for labelling (ChatLang-8's roughly 1M kept pairs cost about $1.1K; a Ukrainian paper reported $172 per 100k sentences with GPT-3.5) plus a few hundred dollars for training. All estimates.
- Public GEC corpora (BEA, cLang-8, Lang-8, NUCLE): several are research-only, so verify licences. Do not assume CoEdIT data is safe.
- No GEC-specific quantization study found: measure over-correction and F0.5 at FP16, Q8 and Q4 ourselves.
- English is the easier proof of the method because public data exists. Run it as a parallel pilot.

## 11. User feedback

- When researched, the backend accepted suggestion_shown, accepted and rejected events (to BigQuery, never the text), but no web, Android or iOS client sent them and there was no thumbs UI. Feedback-tracking PRs have been opened since, so check the current state. A feedback table is planned only in docs.
- Use order:
  1. Now, as behavior metrics (accept rate per error type, reverts of accepted suggestions) to tune thresholds and find weak rules.
  2. After about 3-6 months, as a source of hard cases, new rules and benchmark additions.
  3. Only after thousands of unique reviewed examples, as training data. KTO (binary labels, no pairs) fits thumbs-style data, but its noise robustness is a theoretical argument tested on chat, not grammar or Tibetan, and no minimum size was found.
- Gating: a thumbs-down alone is unreliable. Require a second signal (accepted and not reverted), have native reviewers audit a sample for the flip rate, deduplicate, keep a golden set never trained on, and route reports to rule fixes first (LanguageTool reports open reports overwhelm maintainers).
- Privacy: our design stores no text. For training use: explicit opt-in, PII scrubbing, minimal storage. The EDPB (Opinion 28/2024) says legitimate interest is not a default basis for AI training but does not require opt-in, so opt-in is our design choice. Models can memorize text, so do not claim a trained model is anonymous. Get legal review (EU and diaspora users) and update the privacy policy first.

## 12. Open questions and risks

- No Tibetan grammar-level correction work found, only spelling-level TiSpell (1,000-sentence test). Every transfer of English and European numbers to Tibetan is an assumption.
- No controlled comparison of corruption vs distillation vs gold data in any low-resource language, and no published saturation curve.
- Corpus unknowns: error rate, register, licence, overlap with the benchmark.
- Unverified: UA-GEC agreement percentages, Stahlberg and Kumar 48.0 vs 50.4, Sun-Shine 2.0 claims, TiLamb vocabulary figure (61,221), CoEdIT JFLEG baselines beyond CoEdIT-xl (60.7), a Qwen3-8B 68.84 snippet, weights and licences of Tibetan LLM releases, DeepSeek output-training terms. Several Tibetan papers were read as abstracts only and several 2025-2026 items were seen as listings only.
- All GPU-hour, dollar and latency figures are estimates.
- Hosting after training: compare total cost of ownership with the API (GPU rent or purchase, utilisation, tokens per Tibetan character, volume, latency target, on-device vs server) and find the break-even volume. Include retraining when rules change, monitoring, rollback and model versioning (seeds, data hashes, configs).
- Scope: say whether the small model also does tone, humanize and translation or only grammar. If only grammar, route the rest to the hosted model. Speech (STT and TTS) is a separate workstream.
- Alternatives not yet weighed: a Tibetan-capable multilingual encoder (XLM-R or CINO class) as a spelling tagger, a cascade (small model first, escalate to DeepSeek on low confidence), better prompts and rules, and retrieval or few-shot examples from the rules engine in the teacher prompt. Prompt and rules work is the default fallback and needs an owner.
- Embedding-based quality filters (LaBSE-style) may not cover Tibetan (a Kokborok study found them unreliable for an unseen language). Prefer rules-engine agreement and native review.
- Governance: reviewer fatigue, pay and sourcing for native Tibetan speakers, a rule that people who wrote the rules do not grade them, and an output filter and policy for rewrite and humanize.

## 13. Sources

- CoEdIT: https://arxiv.org/abs/2305.09857 and https://huggingface.co/grammarly/coedit-large
- Grammarly engineering: https://www.grammarly.com/blog/engineering/gec-tag-not-rewrite/ , https://www.grammarly.com/blog/engineering/experimenting-with-gector/ , https://www.grammarly.com/blog/engineering/accepting-multiple-suggestions/ , https://www.grammarly.com/blog/engineering/advancing-intelligent-writing
- GECToR: https://arxiv.org/pdf/2005.12592 ; mEdIT: https://arxiv.org/html/2402.16472v2
- Synthetic GEC data: Kiyono https://ar5iv.arxiv.org/html/1909.00502 ; Stahlberg and Kumar 2021 https://arxiv.org/abs/2105.13318 ; 2024 https://aclanthology.org/2024.bea-1.2/ ; Luhtaru https://arxiv.org/html/2403.05493v2 ; Lichtarge https://ar5iv.arxiv.org/html/1904.05780 ; Karpo and Chernodub https://arxiv.org/abs/2609.10810 ; distilled taggers https://arxiv.org/abs/2203.13064 ; low-resource GEC https://arxiv.org/pdf/1910.00353 ; https://www.arxiv.org/pdf/2406.17456 ; https://arxiv.org/pdf/2601.16278
- English models and over-correction: https://arxiv.org/abs/2506.13148 ; PoCO https://arxiv.org/html/2509.20811v1 ; small decoders https://arxiv.org/html/2601.03874v1 ; ChatLang-8 https://arxiv.org/html/2406.03202v1
- Tibetan: TJUNLP https://arxiv.org/html/2507.09205v3 ; TIB-STC https://arxiv.org/html/2503.18288v4 ; survey https://arxiv.org/html/2510.19144v1 ; TiSpell https://arxiv.org/html/2505.08037v1 ; BoCorpus https://huggingface.co/datasets/openpecha/BoCorpus ; MADLAD-400 https://huggingface.co/datasets/allenai/MADLAD-400 ; Qwen2.5-3B Tibetan https://arxiv.org/abs/2512.03976
- Related languages: Tejaswi https://arxiv.org/html/2406.14670v2 ; Airavata https://arxiv.org/html/2401.15006v2 ; OpenHathi https://www.sarvam.ai/blog/announcing-openhathi-series ; Sarvam-1 https://sarvam.ai/blogs/sarvam-1 ; Sailor2 https://arxiv.org/html/2502.12982v1 ; Hi-GEC https://aclanthology.org/2025.coling-main.406/
- Distillation and curation: LIMA https://arxiv.org/abs/2305.11206 ; imitation https://arxiv.org/abs/2305.15717 ; weak-to-strong https://arxiv.org/abs/2312.09390 ; ALMA https://arxiv.org/abs/2309.11674 ; model collapse https://arxiv.org/html/2404.01413v2
- Feedback and privacy: KTO https://arxiv.org/abs/2402.01306 ; Dr. DPO https://arxiv.org/html/2407.07880 ; EDPB Opinion 28/2024 https://www.edpb.europa.eu/news/edpb-opinion-on-ai-models-gdpr-principles-support-responsible-ai_en
- Quantization and forgetting: https://arxiv.org/pdf/2407.03211 ; https://arxiv.org/html/2508.20893v1 ; https://arxiv.org/html/2601.18306v1 ; https://arxiv.org/html/2509.11414v1
- Self-hosting: RunPod https://www.runpod.io/pricing ; Lambda https://lambda.ai/pricing ; Together https://www.together.ai/pricing ; Nebius https://nebius.com/prices ; Hyperstack https://www.hyperstack.cloud/gpu-pricing ; NVIDIA TensorRT-LLM https://nvidia.github.io/TensorRT-LLM/latest/developer-guide/perf-overview.html ; model sizes and licences from Hugging Face model cards
- Internal: docs/ai-models/TIBETAN-GRAMMAR-ENGINE.md, docs/architecture/DATA-MODEL.md, benchmark/README.md
