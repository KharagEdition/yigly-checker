# English checks on the device: rules, small models and the hosted AI, for every platform

**Status:** research and proposal, no decision yet · **Date:** 2026-11-25 · **Applies to:** English
grammar on every client (web, extension, desktop, Android, iOS) and the backend. Tibetan keeps its
own rule engine for layer 1 (PR #256) and its own AI chain.

Follows [ENGLISH-OPEN-SOURCE-ENGINES.md](ENGLISH-OPEN-SOURCE-ENGINES.md), which measured rule engines
and the first small models. Scripts, raw answers and scores:
[`benchmark/research/english-oss/on-device/`](../../benchmark/research/english-oss/on-device/).

## 1. The answer in short

1. **One design for every platform, in three layers:**

   | Layer | What | When | Cost to us |
   |---|---|---|---|
   | 1. Instant alerts | Rules on the device: Harper (English), our Tibetan engine | While typing, about 0.5 s after a pause | Free, offline, no quota |
   | 2. Private / offline check (optional) | A small open model on the device, or the browser's or phone's built-in AI | When the user turns on "private mode", or when there is no network | Free per check |
   | 3. Full check | Our hosted AI (ling-3.0-flash today) | On "Check now", on clicking a fix, or after a 5 s pause | About $0.000012 per check |

   The hosted AI's answer always replaces layers 1 and 2. Layer 1 never decides on its own.
2. **A free local model can now match the hosted AI, but only on laptops.** Gemma 4 E4B
   (Apache-2.0; see the licence caveat in section 9) scored **86.1**, above ling's 83.4, with 0 of 32 false alarms. It needs about 5 GB of
   RAM and takes 1.0–1.8 s per text on this laptop. It is the candidate for a **Premium "100% private"
   mode on desktop**.
3. **On phones, the models that fit are good but not as good.** Qwen3.5 0.8B (a 0.5 GB download,
   0.9 GB of RAM) scores **68.9** with 3 false alarms; Qwen3.5 2B scores **71.4**. Both are as precise
   as the AI (79–82%) but find only about half of the errors. That is honest for a "private mode,
   basic quality" label, and the containing app can run them; **the keyboards cannot** (iOS gives a
   keyboard about 48 MB of memory).
4. **The rules (layer 1) belong on the device, not on our server.** On the device they answer in
   about 17 ms, offline, and nothing is sent. Run on the server, every typing pause would cost a
   network round trip and server time. The backend still gets the same rules (Harper in Node), but
   only as a fallback: for a client that cannot run them, and for "the AI is down".
5. **Money is not the main gain.** English costs about $12 per million checks today. A local
   "gate" (section 6) can cut 40–50% of AI calls if half of the checks are on text that is already
   correct, for a loss of 0.6–1 point of quality. The real gains are speed, privacy, offline use,
   no word quota on layer 1, and a private mode we can sell.

## 2. What was tested

All on 2026-11-25, on the benchmark's **354 English grammar cases** (935 marked errors, 32 texts that
need no change), scored exactly as in the earlier research.

How the models ran:
- **Runtime:** llama.cpp b12502 (MIT).
- **Quality runs:** on the laptop GPU (RTX 5070 Laptop, Vulkan), all 354 cases.
- **Speed sample:** CPU only (Core Ultra 9 275HX, 8 threads), the first 40 cases. That is what a PC
  without a usable GPU gets.
- **Prompt:** the strict "minimal edits" prompt ([`nano-minimal-prompt.txt`](../../benchmark/research/english-oss/nano-minimal-prompt.txt)),
  JSON output forced by a schema, thinking off.
- **Safety check:** an answer much shorter or longer than the input is refused, as every client
  would do ([`guard.mjs`](../../benchmark/research/english-oss/on-device/guard.mjs)). That refused
  2 of Gemma 4 E4B's answers and up to 60 of the weakest models'.

| Model | Licence | Download | Peak RAM (CPU) | Median per text, laptop GPU | Median per text, laptop CPU |
|---|---|---|---|---|---|
| Gemma 4 E4B (QAT Q4_0, Google) | Apache-2.0 (model cards say Apache 2.0, but Google's page also links separate terms of use: read them) | 4.9 GB | 5.1 GB | 0.97 s | 1.8 s (16.5 tokens/s) |
| Qwen3.5 4B (Q4_K_M) | Apache-2.0 | 2.6 GB | 4.4 GB | 0.82 s | 1.5 s (12.6 tokens/s) |
| Qwen3.5 2B (Q4_K_M) | Apache-2.0 | 1.2 GB | 2.0 GB | 0.41 s | 0.69 s (26.7 tokens/s) |
| Qwen3.5 0.8B (Q4_K_M) | Apache-2.0 | 0.5 GB | 0.9 GB | 0.28 s | 0.36 s (54.2 tokens/s) |
| Gemma 4 E2B (QAT Q4_0) | Apache-2.0 (same caveat) | 3.2 GB | 2.6 GB | 0.56 s | 0.93 s (27.1 tokens/s) |
| Granite 4.0 micro 3B / H 1B / H 350M (IBM) | Apache-2.0 | 2.0 / 0.9 / 0.2 GB | 3.7 GB / – / – | 0.57 / 0.43 / 0.20 s | 1.0 / 0.66 / 0.19 s |
| Phi-4-mini 3.8B (Microsoft) | MIT | 2.4 GB | – | 0.63 s | 1.1 s |
| SmolLM3 3B (Hugging Face) | Apache-2.0 | 1.9 GB | – | 0.50 s | 0.96 s |
| Qwen3 0.6B / 1.7B | Apache-2.0 | 0.6 / 1.8 GB | – | 0.25 / 0.46 s | 0.37 / 0.85 s |
| T5-efficient mini / tiny grammar models (`visheratin/*`, ONNX) | MIT, trained on C4_200M (CC BY 4.0) | 56–224 MB | – | – | 0.11–0.30 s (onnxruntime, 4 threads) |

Peak RAM is for llama.cpp on the CPU, with a 2,048-token context. Phone runtimes (LiteRT-LM, MLX)
report less; Google lists Gemma 4 E2B at 0.6–1.7 GB peak memory on phones (section 8).

## 3. Results

| System | Score (F0.5) | Precision | Errors fixed | False alarms (of 32) |
|---|---|---|---|---|
| deepseek-v4.1-flash, hosted (best) | 88.5 | 89% | 86% | 1 |
| **Gemma 4 E4B, local, strict prompt** | **86.1** | **90%** | 75% | **0** |
| **ling-3.0-flash, hosted (in use)** | **83.4** | 84% | 83% | 3 |
| Qwen3.5 4B, local | 77.8 | 82% | 66% | 4 |
| Chrome Proofreader API (Gemini Nano), final full stop put back | 76.1 | 84% | 56% | 2 |
| Phi-4-mini, local | 73.8 | 81% | 56% | 6 |
| Qwen3.5 2B, local | 71.4 | 82% | 48% | 3 |
| Granite 4.0 micro, local | 71.2 | 75% | 60% | 1 |
| Chrome Prompt API (Gemini Nano), strict prompt | 71.0 | 70% | 76% | 8 |
| **Qwen3.5 0.8B, local** | **68.9** | 79% | 46% | 3 |
| Qwen3 1.7B, local | 65.9 | 85% | 35% | 0 |
| LanguageTool + Harper, safe rules (layer 1 today) | 60.8 | 84% | 29% | 1 |
| SmolLM3 3B / Granite H 1B / Qwen3 0.6B, local | 62 / 60 / 53 | 57–65% | 41–58% | 6–10 |
| Gemma 4 E2B, strict prompt | 46.3 | 43% | 63% | 19 |
| T5 grammar models (tiny / mini) | 41–47 | 37–45% | 59–63% | 22–25 |

What each finding means:

- **Gemma 4 E4B is the surprise.** It fixes 83% of grammar errors, 93% of spelling, 44% of
  punctuation and 69% of word-choice errors (ling: 89%, 98%, 56%, 83%). It finds fewer errors than
  ling but is right more often, which F0.5 rewards. Caveats:
  - The strict prompt was written after seeing Gemini Nano's mistakes on these same cases.
  - Ling was not re-run with the strict prompt.

  So "beats ling" needs confirming on fresh, reviewed cases.
- **The strict prompt helps most models and hurts some.** Gemma 4 E2B read "do not add optional
  commas" as "remove commas" and dropped from 66.5 (production prompt) to 46.3. Each model needs its
  own prompt check before shipping.
- **The ready-made T5 grammar models are not usable on our text.** They are the only small
  grammar models that are clean for commercial use. But they were trained on single web sentences and
  rewrite correct text: 22–25 false alarms out of 32. Every other published grammar model with a
  score was trained on non-commercial data (BEA-2019, Lang-8, cLang-8, JFLEG) or carries a
  non-commercial licence (CoEdIT), so we may not ship it.
- **The models that fit a phone are careful but miss half of the errors.** Qwen3.5 0.8B and 2B are
  about as precise as ling (79–82%) and have the same 3 false alarms. That makes them safe to show,
  but weaker.

## 4. How others do it

| Company | While typing (on the device) | On request |
|---|---|---|
| **Grammarly** | A T5 grammar model cut from about 4 GB to under 300 MB, shipped through a Rust SDK on Mac, Windows and the Chrome extension. A 1B model, 4-bit, is in testing. | Rewrites stay in the cloud. |
| **Gboard** (Google keyboard) | A 20 MB model, under 22 ms on a Pixel 6, distilled from Google's cloud model. | "Proofread" via Gemini Nano on the device, or the cloud. |
| **Microsoft Editor** | A client model under 50 MB of RAM, target under 100 ms, ONNX Runtime. | A larger server model. |
| **Apple** | Since September 2026, automatic proofreading as you type, on-device models with Private Cloud Compute. | Writing Tools → Proofread. |
| **LanguageTool** | Rules, locally or on its server. | AI features need the cloud. |
| **Harper** | Rules only, in-process, no model. | – |

Sources: Grammarly engineering blog (on-device models at scale; efficient on-device writing
assistance); Google Research blog "Grammar correction as you type on Pixel 6"; Gboard help;
Microsoft Research's EdgeFormer paper; Apple newsroom, September 2026; LanguageTool
help pages. Full links are in the research notes behind this page, which are not committed, so
the rows for Grammarly, Gboard, Microsoft Editor and Apple are (unverified; source notes not in the repo).

**The common pattern:** a small dedicated model or rules on the device for instant alerts, and a
large model for the explicit "Proofread" or "Check" tap. Nobody runs a general 1–2B model on every
keystroke. Our three layers follow the same split.

## 5. Per platform: what each layer uses

| Client | Layer 1 (rules) | Layer 2 (private / offline) | Layer 3 |
|---|---|---|---|
| **Browser extension** | Harper WASM in the worker (**live**, PR #247); Tibetan engine (PR #256) | Chrome Prompt API (Gemini Nano), free, desktop Chrome with enough hardware. Proofreader API when Chrome ships it. Or WebLLM with Qwen3.5 0.8B/2B on WebGPU. | Hosted AI |
| **Web app** | harper.js in a Web Worker (same code as the extension) | Chrome Prompt API on web pages (status varies by version); WebLLM / wllama with Qwen3.5 0.8B | Hosted AI |
| **Desktop (Tauri, Windows first)** | `harper-core` Rust crate, linked directly | **Gemma 4 E4B** (8 GB+ RAM machines) or Qwen3.5 2B through llama.cpp, downloaded on demand. Best quality of any private option (86.1). | Hosted AI |
| **Android app** | `harper-core` through a small Rust bridge (JNI/uniffi; none exists yet) | Qwen3.5 0.8B/2B via LiteRT-LM or llama.cpp; ML Kit GenAI Proofreading on supported flagships (beta, under 256 tokens, foreground only) | Hosted AI |
| **Android keyboard** | `harper-core`, same bridge, in the keyboard process | A model only in a separate process (the system kills big keyboards). Start with rules only. | Hosted AI |
| **iOS app** | `harper-core` as an xcframework | Qwen3.5 0.8B/2B via MLX or llama.cpp (Metal); Apple Foundation Models (iOS 26+, Apple Intelligence devices) | Hosted AI |
| **iOS keyboard** | `harper-core`, if it fits about 48 MB of memory (to measure) | **Not possible:** no model fits. Whether the keyboard may call Foundation Models is unknown. | Hosted AI (needs Full Access) |
| **Backend (Node)** | harper.js `LocalLinter` (17 ms per text) | – | Hosted AI chain |

**The backend's layer 1 is a fallback, not the main path.** A new `/v1/grammar/quick` endpoint
running Harper would serve:
- a client that cannot run the rules yet (the mobile apps until the Rust bridge exists);
- "the AI is down": the hosted chain fails, and the server answers with the rule fixes labelled
  "basic check" instead of an error.

It costs no AI call, but every call is still a network round trip and sends the text to our server,
so the device is the better home.

**Timing, as asked:** layer 1 about 0.5 s after typing stops; layer 3 when the user clicks
"Check now" or a fix, or after **5 s** without typing. At the time of writing the extension's auto-check
waits 3 s (`Extension/src/core/session.ts`) and the web editor's 1.5 s (`useReview.ts`).

## 6. Cost: how many AI calls a free local check can remove

Idea: the free local check (layer 1 or 2) runs first. If it finds nothing, we show "no issues" and
do not call the AI. If it finds something, the AI checks the text as today. Simulated on the 354
cases ([`sim.py`](../../benchmark/research/english-oss/on-device/sim.py)):

| Local check that decides | Final score | AI called on texts with errors | AI called on correct texts |
|---|---|---|---|
| None (today: AI on every check) | 83.4 | 100% | 100% |
| Gemma 4 E4B (desktop) | 83.6 | 99% | **3%** |
| Qwen3.5 4B | 83.5 | 98% | 12% |
| Chrome Proofreader (full stop put back) | 82.8 | 92% | 6% |
| Qwen3.5 2B | 82.2 | 89% | 25% |
| Qwen3.5 0.8B | 82.3 | 88% | 28% |
| LanguageTool + Harper safe rules | 79.4 | 65% | 3% |
| Harper safe rules alone | 70.2 | 40% | 3% |

How to read it:
- **The saving depends on how much checked text is already correct.** We do not know that share.
  With "check while I type", it is probably high.

  | If this share of checks is on correct text | Gemma 4 E4B gate saves | Qwen3.5 0.8B gate saves |
  |---|---|---|
  | 50% | about 49% of AI calls | about 42% |
  | 80% | about 78% | about 60% |

- **The rules alone are not a safe gate.** They miss most errors, so the AI would never see 60% of
  the texts that need it (score 70.2).
- **In dollars this is small:** at $12 per million checks, halving the calls saves about $6 per
  million. It matters more for the word quota (layer 1 never counts) and for speed (no network wait
  on correct text).

**Self-hosting a model on our server is still the dearest option.** Heroku has no GPU, and the
earlier research priced it at 15–40 times today's cost per check.

## 7. A "100% private" mode (Premium idea)

What we can honestly promise, per device, with today's measurements:

| Device | Private engine | Quality | Needs |
|---|---|---|---|
| Windows / Mac laptop, 16 GB RAM | Gemma 4 E4B | **86.1**, like the hosted AI | 4.9 GB download, about 5 GB RAM, 1–2 s per check; confirm Gemma's terms first (section 9) |
| Laptop, 8 GB RAM | Qwen3.5 2B | 71.4 | 1.2 GB download, 2 GB RAM, under 1 s |
| Chrome on a capable PC | Gemini Nano (Prompt API) | 71.0 | Chrome downloads it (about 4 GB); free |
| Recent Android / iPhone (app, not keyboard) | Qwen3.5 0.8B, or 2B on 8 GB phones | 68.9 / 71.4 | 0.5 / 1.2 GB download |
| iPhone with Apple Intelligence | Apple Foundation Models | **not measured** | iOS 26+ |
| Keyboards (Android, iOS) | Rules only | 60.8 (rules) | Nothing extra |

Rules for the mode:
- Nothing leaves the device: no hosted AI, no server rules, no feedback upload.
- Say plainly that quality is lower on phones.
- Download the model only when the user turns the mode on, never in the base install.
- Show the model's name and size in the setting.

## 8. Limits and what is not verified

- **Phone speed and memory were not measured here.** Published figures:
  - LiteRT-LM lists Gemma 4 E2B at 47–56 tokens/s on a Galaxy S26 Ultra and an iPhone 17 Pro.
  - One single-author benchmark has 2B models at 28–61 tokens/s on an iPhone 17 Pro.

  A check here takes 20–60 output tokens, so about 1 s on a flagship phone. Mid-range Android:
  no reliable numbers.
- **The strict prompt was tuned on these cases.** Gemma 4 E4B beating ling must be confirmed on a
  fresh, human-reviewed set. Ling with the strict prompt was not tried.
- **Laptop GPU vs CPU.** Quality ran on the GPU; answers on the CPU can differ slightly.
- **The keyboards:** the iOS keyboard memory limit (about 48 MB) is not official. harper-core's
  native size and memory on Android/iOS are published nowhere and must be measured.
- **Built-in AI is unmeasured on phones** (ML Kit GenAI Proofreading, Apple Foundation Models), and
  whether keyboards may call them is unknown.
- **Windows and Edge text APIs** put an invisible watermark into their output, so they must not
  write into the user's text (Edge's Prompt API skips it for JSON output). (unverified; source notes not in the repo)
- **The 354 cases are AI-written and unreviewed;** results on published test sets would differ.

## 9. Licences

| Item | Licence | We may |
|---|---|---|
| Harper | Apache-2.0 | Ship in every app, keep its notice |
| Gemma 4 (E2B, E4B) | Apache-2.0 (model cards say Apache 2.0, but Google's page also links separate terms of use: read them) | Ship or download; keep the notice, after confirming those terms |
| Qwen3.5, Qwen3, Granite 4.0, SmolLM3 | Apache-2.0 | Same |
| Phi-4-mini | MIT | Same |
| llama.cpp, onnxruntime | MIT | Same |
| T5 grammar models (`visheratin/*`) | MIT, C4_200M data (CC BY 4.0) | Allowed, but not good enough |
| LFM2.5 (Liquid) | Free only under $10M yearly revenue | Avoid |
| Gemma 3, Llama 3.2 | Custom terms | Avoid |
| GECToR weights, CoEdIT, most Hugging Face grammar models | Non-commercial data or licence | **No** |

## 10. Recommendation and order of work

1. **Layer 1 everywhere.** It is the same Harper engine on every client.
   1. Extension: live.
   2. Web app: reuse the extension's Harper WASM (small PR).
   3. Desktop: the `harper-core` crate in Tauri.
   4. Backend: harper.js for `/v1/grammar/quick` and the "AI is down" fallback.
   5. Android and iOS apps: a shared Rust bridge.
   6. Keyboards last, after measuring memory.
2. **Change the auto-check pause to 5 s** where layer 1 now covers the waiting time.
3. **Confirm Gemma 4 E4B on fresh cases.** Write and review about 300 new English cases (not seen
   by any prompt), then re-run Gemma 4 E4B, Qwen3.5 0.8B/2B/4B and ling, ling also with the strict
   prompt.
4. **Desktop private mode first** (Gemma 4 E4B, downloaded on request), because a laptop is where a
   local model reaches hosted quality. Before shipping, confirm the model's terms: Gemma 4's model
   cards say Apache 2.0, but Google's page also links separate terms of use; read them and record
   the result in section 9.
5. **Then the phone apps' private mode** with Qwen3.5 0.8B/2B, after measuring speed and memory on
   a mid-range Android phone and an iPhone.
6. **Measure the built-in phone AI** (ML Kit Proofreading, Apple Foundation Models) on real
   devices; if they score well, use them instead of shipping our own model there.
7. **Later, if needed: train our own tiny model.** Distil ling's corrections of C4_200M sentences
   into a T5-small or Qwen3.5 0.8B (published recipes cost about $5–30 to train) for an instant,
   keyboard-sized model. Before relying on that, check that ling's terms allow distillation.
