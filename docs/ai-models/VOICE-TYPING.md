# Voice typing (English and Tibetan): decision doc

Status: research done 2026-12-07. Nothing is built yet apart from the English mic key the keyboard work is adding.
Related: [TIBETAN-SPEECH-PLAN.md](TIBETAN-SPEECH-PLAN.md) (the 2026-11-01 benchmark and TTS plan; its STT choice is replaced by this doc).

## 1. Short answer

| Question | Answer |
|---|---|
| Is there a good Tibetan speech-to-text model we may ship today? | **No.** The good models are non-commercial or carry no licence. The clean ones are either weak on everyday speech or untested by us. |
| Can we use OpenPecha `op-wav2vec2-ft-v17` if OpenPecha says yes? | **No, not on its own.** It is a fine-tune of Meta `mms-300m`, which is **CC-BY-NC-4.0**. OpenPecha cannot grant more than Meta gave them. |
| What is the clean way to Tibetan voice typing? | Fine-tune **Meta Omnilingual ASR CTC-300M (v1)**, Apache-2.0, which already covers Central Tibetan, Amdo and Kham, on licence-clean data. Ask OpenPecha and Monlam for their data and test sets. |
| English? | **Hand off to the phone's own voice keyboard** (Android) and keep the **system mic** visible (iOS). Free, no audio reaches us. |
| Server cost for Tibetan | About **$0.02–0.05 of compute per hour of audio**. The real bill is keeping a server warm: about **$0–30/month in beta** (serverless, scales to zero) and **~$100–150/month at ~1,000 daily users**. |

## 2. Tibetan speech-to-text: what exists (checked 2026-12-07)

All licences were read from the Hugging Face API (`cardData.license`), the model card and the repo file list on 2026-12-07.

| Model | Licence | Base model (licence) | Training data (licence) | Dialects | Quality evidence | Size / where it runs | Last changed |
|---|---|---|---|---|---|---|---|
| `openpecha/op-wav2vec2-ft-v17` | **none stated** (card says "More Information Needed", no LICENSE file) | `mms-300m` (**CC-BY-NC-4.0**); `config.json` `_name_or_path` is `.../wav2vec2-mms-300m-v3.0.1/checkpoint-151000` | `openpecha/stt-training-data`, 1,577 h (**no licence**) | Central, many domains | Our test: 3.4 / 9.7 / 25.2% CER (news / real-life / Amdo); news and real-life sets overlap its training data | 315M; server or phone (CTC) | 2025-06-10 |
| Other OpenPecha ASR (`op-wav2vec2-ft-v1…v16`, `op-whisper_small-ft-v1/v2`, `general_stt_base_model`, teacher-specific models) | none stated | mostly `mms-300m` (NC) or whisper-small (MIT) | OpenPecha (none) | Central | – | 242–315M | ≤ 2025-07-25 |
| **Meta Omnilingual ASR** `omniASR-CTC-300M` / `-1B` (v1) | **Apache-2.0** (README and HF tags) | own | omnilingual corpus **CC-BY-4.0** + Meta data | `bod_Tibt`, `adx_Tibt` (Amdo), `khg_Tibt` (Kham) | Meta reports 2.6 / 2.6 / 3.5% CER for its **7B LLM** model. Our test of CTC-1B: 41 / 72 / 44% (weak) | 325M (1.3 GB) or 975M; CTC, phone possible for 300M | 2025-11 |
| Omnilingual `_v2` models (Dec 2025) | Apache-2.0 | own | as above | as above | **Cannot write i or e.** We opened `omniASR_tokenizer_written_v2.model`: it has no ི (U+0F72), ེ (U+0F7A), ཻ (U+0F7B) or ྀ (U+0F80). v1 tokenizer has them. | – | 2025-12-22 |
| Omnilingual `omniASR-LLM-7B` (v1) | Apache-2.0 | own | as above | bod, adx, khg | Meta's 2.6% claim; **not tested by us** (7B, 6.5–9 GB, GPU only) | 7B; server GPU only | 2025-11 |
| `billingsmoore/tibetan-asr-nict-tib1-wav2vec2-base` | **Apache-2.0** | wav2vec2-base (Apache-2.0) | NICT-Tib1 (**CC-BY-4.0**) | Lhasa, read news | **Our CPU test today: 7.3% CER** (§5). Our Nov test on real-life speech: 50% | 94M (378 MB fp32, ~95 MB int8); phone OK | 2026-07-27 |
| `billingsmoore/...-whisper-{tiny,base,small}`, `-hubert-base` (14 variants) | Apache-2.0 | Whisper (MIT), HuBERT (Apache) | NICT-Tib1 (CC-BY-4.0) | Lhasa news | Paper: Moore, Li & Lauren, IEEE Access 2026 | 39–244M | 2026-07-27 |
| `TenzinGayche/tibetan-whisper-small` | Apache-2.0 | whisper-small (MIT) | `MonlamAI/stt-test-v1.0.0` (private, licence unknown) | Central | card: 38.5% CER | 242M | 2026-04-24 |
| `tenzin/whisper-small-tibetan` | **CC BY-NC-SA 4.0** | whisper-small | NICT, XBMU, OpenPecha, TIBMD | Lhasa | Our test: 12 / 17 / 43% | 242M | 2026-09-30 |
| `facebook/mms-1b-all` | **CC-BY-NC-4.0** | – | – | bod | Our test: 25 / 45 / 45% | 965M | 2023 |
| `andrewcarterhughes/tibetan-stt-engine` (only new model since Oct 2026) | "personal, non-commercial study use" | an unlicensed OpenPecha-derived model | – | – | – | CoreML | 2026-11-24 |
| Monlam AI STT (monlam.ai) | no public model or API; [policy](https://monlam.ai/policy) §5 bans redistribution without written permission | – | – | – | Not tested (no API) | server | – |

**Hosted APIs:** Azure, AWS Transcribe, ElevenLabs Scribe, Deepgram: no Tibetan. Google Cloud STT: Tibetan not found in its language list. AssemblyAI (Universal-2) and Gladia list Tibetan, but these are Whisper-class models; our Nov test put every general API at ≥ 58% CER. OpenAI rejects `bo`.

**New since November 2026:** nothing usable. One CoreML repackaging (non-commercial) and a 2026 survey ([arXiv 2610.13398](https://arxiv.org/abs/2610.13398)) noting that only 29% of Tibetan NLP papers release data, code or models. [Ti-Audio](https://arxiv.org/abs/2604.11110) covers three dialects but released no weights.

### Clean data we could train or test on

| Dataset | Licence | Size | Notes |
|---|---|---|---|
| NICT-Tib1 ([OpenSLR 158](https://www.openslr.org/158/), HF `billingsmoore/nict-tib1`) | **CC-BY-4.0** | 33.5 h, 20 speakers; test split 1,547 clips from 3 held-out speakers | Read news, Lhasa. Credit NICT. |
| Omnilingual corpus (`facebook/omnilingual-asr-corpus`) | **CC-BY-4.0** | bod / adx / khg parts | Check which Tibetan hours are in the public part. |
| TIBMD@MUC ([OpenSLR 124](https://openslr.org/124/)) | **CC BY-SA 4.0** ("free to academic users" also on the page) | 84 h: Ü-Tsang 53, Amdo 26, Kham 6 | Only open multi-dialect set. Fine for internal testing. Training a closed model on share-alike data needs a legal read first. |
| `openpecha/stt-training-data` | **none** | 1,577 h | Ask OpenPecha (§3). |
| `MonlamAI/Bo-voice-v1.0.0` | **none** | 8,367 checked test pairs, 8 domains | Ask Monlam (§3). |
| Mozilla Common Voice `bo` | CC0 | **0 clips** (placeholder only) | – |
| FLEURS | CC-BY-4.0 | no Tibetan | – |

## 3. Permission emails (drafts; Tashi sends, nothing has been sent)

Licence permission is still worth asking for, but for **data and test sets**, not for the v17 weights. OpenPecha lists **no public email**: post on the model's Hugging Face Community tab ([discussions](https://huggingface.co/openpecha/op-wav2vec2-ft-v17/discussions)) or open an issue / contact form at [github.com/OpenPecha](https://github.com/OpenPecha) and ask for an email address. Monlam's public contact is `contact@monlam.ai` (policy §18).

### To OpenPecha

> Subject: Permission to use OpenPecha Tibetan speech data in Yigly
>
> Dear OpenPecha team,
>
> I build Yigly, a Tibetan and English writing app (keyboard for Android and iOS, web and desktop) published by Kharag Edition. We want to add free Tibetan voice typing, and your speech work is the best we have tested: `op-wav2vec2-ft-v17` scored best on all three of our test sets, including an Amdo set it was not trained on.
>
> Yigly is a commercial, closed-source app; voice typing would be a free feature in it. I'd like to ask three things in writing:
>
> 1. **Model licence.** The model cards for `op-wav2vec2-ft-v17` and your other ASR models do not state a licence. Its `config.json` shows it was fine-tuned from Meta's `mms-300m`, which is CC-BY-NC-4.0. Do you read it the same way, and do you have (or plan) a version trained from an Apache-2.0 or MIT base such as Meta Omnilingual ASR or XLS-R?
> 2. **Training data.** May we use `openpecha/stt-training-data` (transcripts and audio) to fine-tune our own model on an Apache-2.0 base, and ship that model inside a commercial app? Which licence applies to the data, and are there parts (for example teachings by named teachers) we must leave out?
> 3. **Credit.** How would you like OpenPecha to be credited in the app and on our website?
>
> We will not resell the data, and recordings sent to our server are not stored. We are happy to share our test results and a clean multi-dialect test set when it is ready.
>
> Thank you for your work for the Tibetan language.
>
> [Your name], Yigly / Kharag Edition

### To Monlam AI

> Subject: Monlam speech-to-text: API or licence for Yigly
>
> Dear Monlam AI team,
>
> I build Yigly, a Tibetan and English writing app (Android and iOS keyboard, web and desktop) by Kharag Edition. We want to offer free Tibetan voice typing and read-aloud to our users.
>
> Yigly is a commercial, closed-source app; the voice features would be free inside it. Could you tell us:
>
> 1. Whether Monlam offers its speech-to-text (and text-to-speech) as an **API or licensed model** for apps like ours, and on what terms and price.
> 2. Whether we may use the **Bo-voice** test set (`MonlamAI/Bo-voice-v1.0.0`) to measure models internally, and whether `MonlamAI/stt-test-v1.0.0` (used to train `TenzinGayche/tibetan-whisper-small`) may be used for training.
> 3. How you would like Monlam to be credited.
>
> Your policy (§5) asks for written permission before redistribution, so we want to get this right before building anything.
>
> Thank you,
> [Your name], Yigly / Kharag Edition

Before sending: check the sender name and company, and that "free feature" matches the pricing we publish.

## 4. Recommendation

### English: hand off to the phone's own voice input (build now)

| Option | Licence | Audio leaves the phone? | Cost to us | Quality | Verdict |
|---|---|---|---|---|---|
| **Android: switch to the system voice keyboard** (`switchInputMethod` to the enabled IME subtype with mode `"voice"`, come back with `switchToPreviousInputMethod()`) | n/a (system) | Goes to Google or the phone maker, **never to us**; Gboard can run offline on many phones | $0 | Best available (Google) | **Use.** FlorisBoard does it this way. Fallback: `RECOGNIZE_SPEECH` intent; hide the key if neither exists (Huawei without Google). Do not hard-code the Google component name. |
| **iOS: system dictation mic** | n/a | Apple (on-device on most recent iPhones) | $0 | Good | **Use.** A custom keyboard cannot use the mic and cannot start dictation. Keep `hasDictationKey = false` so iOS shows its own mic; test on real devices (reports differ by model). |
| Android `SpeechRecognizer` in our IME | n/a | May stream to Google; `createOnDeviceSpeechRecognizer` (API 31+) stays local | $0 | Good | Later, if we want our own mic UI. Needs `RECORD_AUDIO` granted through an activity; marked deprecated in the preview SDK, so wait. |
| iOS main app: `SpeechAnalyzer` / `SpeechTranscriber` (iOS 26), `SFSpeechRecognizer` on older | n/a | No (on-device) | $0 | Good | **Use in the main app's editor** when we add a mic there. |
| Moonshine streaming (MIT) | MIT for English models | No | $0 | Open ASR avg WER 6.65 (Medium, 245M) | **Web and Windows desktop**, on device. |
| Whisper / whisper.cpp / distil-whisper (MIT), Parakeet (CC-BY-4.0), Vosk (Apache-2.0), sherpa-onnx (Apache-2.0) | clean (avoid AGPL Vosk `daanzu` models) | Depends where run | Server $0.5–0.8/h GPU | Parakeet best (LS 1.69 / 3.19) | Only if we ever need a server path. |
| Cloud APIs (OpenAI mini-transcribe $0.18/h, AssemblyAI $0.21/h, ElevenLabs $0.20/h, Deepgram $0.26/h) | commercial | **Yes, to us and the vendor** | per hour | Good | Not needed for English. |

### Tibetan: what to build first

1. **Now (no cost):** send the two emails above. Build a small **clean test set** (1–2 h, consented, Lhasa / Amdo / Kham, phone microphones, everyday sentences), as phase 0 of the speech plan already says.
2. **Test the clean candidates on one rented GPU for an afternoon (~$5):** Omnilingual **LLM-7B v1** (Meta claims 2.6% CER), **CTC-300M v1** and **CTC-1B v1**, plus billingsmoore wav2vec2-base, on the NICT test split, TIBMD Amdo/Kham clips and our clean set. Omnilingual needs `fairseq2`, which runs on Linux only (Docker or a cloud box). Use only v1 checkpoints (v2 cannot write i/e).
3. **Fine-tune our own model** from **Omnilingual CTC-300M v1** (Apache-2.0, already knows Tibetan, its tokenizer has every vowel sign) on NICT-Tib1 (CC-BY) + the Omnilingual corpus Tibetan parts (CC-BY) + OpenPecha / Monlam data **only if they say yes in writing**. Estimate: one A10G/L4 for 10–30 h, about **$10–40** per run. Fall back to XLS-R-300M (Apache-2.0) as the base if Omnilingual does not train well.
4. **Ship a beta** behind a "Tibetan voice (beta)" switch once our model beats the clean billingsmoore model on our clean set. Do not ship billingsmoore alone for voice typing: 7% on read news, 50% on everyday speech.
5. **Later:** int8 ONNX on the phone (300M → ~320 MB, too big for the iOS keyboard; fine in the Android IME process or main apps) so heavy users cost nothing.

If 7B LLM is the only model that reaches good quality, it is server-GPU only and costs roughly 5–10× more per hour of audio than the CTC model. Prefer distilling it into our CTC model (use its transcripts of licence-clean audio as training labels) over serving it.

### Architecture (unchanged from the speech plan)

Phone / web → Heroku Node backend (`POST /v1/speech/stt`, auth, minutes quota, max 60 s) → private speech service (FastAPI + ONNX Runtime, Docker) over HTTPS with a shared secret. iOS: the keyboard's mic key opens the main app, which records and hands the text back through the App Group.

## 5. Local test run today (CPU, licence-clean)

- **Data:** NICT-Tib1 test split (`billingsmoore/nict-tib1`, CC-BY-4.0), 60 clips spread evenly over the split, 7.1 minutes, speakers 019 / 070 / 074 (held out from training).
- **Model:** `billingsmoore/tibetan-asr-nict-tib1-wav2vec2-base` (Apache-2.0), PyTorch on the laptop CPU, 8 threads, greedy CTC decoding.
- **Result:** **7.26% CER** with tsheg (spaces removed), 8.36% with tsheg and shad removed. Speed: **0.037× real time** (1 hour of audio in ~2.2 CPU-minutes).
- Matches the paper's 7.45%. This is in-domain (same corpus, other speakers), so it is a best case. Our November run on everyday speech gave this model 50%.
- Typical errors: dropped prefix letters (`རྒྱལ` → `གལ`), vowel swaps (`ཉིན` → `ཉེན`), and a stray tsheg at the start of every line.
- Nothing was added to the repo. Data and model sat in a temporary scratch folder; no non-commercial model was downloaded. The script is short and can be re-created from this description; it is not kept.

## 6. Server cost for the Tibetan model

Heroku has no GPUs. A ~300M CTC model does not need one: on CPU it runs at roughly 0.1–0.15× real time (3× the 94M model measured above), on a T4/L4 at ~0.02–0.03×.

| Host | Price (Dec 2026) | Compute per hour of audio | Notes |
|---|---|---|---|
| **Modal CPU** (4 cores = 8 vCPU, 8 GiB) | $0.047 per core-hour + $0.0079 per GiB-hour ≈ $0.25/h | **≈ $0.03–0.04** | Scales to zero; $30/month free credit covers the beta. Cold start ~10–30 s with model load. |
| Modal T4 / L4 | $0.54 / $0.74 per hour | ≈ $0.015–0.02 | Only worth it for the 7B model or heavy load. |
| Google Cloud Run L4 | $0.67/h GPU + min 4 vCPU / 16 GiB ≈ $1.05/h | ≈ $0.02–0.03 | Scales to zero. |
| RunPod serverless 16 GB / 24 GB | $0.58 / $0.75 per hour | ≈ $0.015–0.02 | Model load time is billed. |
| HF Inference Endpoints CPU x8 / T4 | $0.27 / $0.50 per hour | ≈ $0.03 / $0.015 | Billed per minute while running. |
| **Hetzner CCX33** (8 dedicated vCPU, 32 GB) | €118–139/month, always on | ≈ €0.03 at full use | No cold start; fixed cost. |
| Fly.io GPUs | discontinued July 2026 | – | – |

Monthly, with ~2 minutes of voice typing per active user per day:

| Stage | Daily users | Audio / month | Setup | Cost / month |
|---|---|---|---|---|
| Beta | ≤ 100 | ≤ 100 h | Modal CPU, scale to zero | **$0–10** (inside free credit) |
| Launch | ~1,000 | ~1,000 h | Modal CPU, one container warm 12 h/day | **~$100–150** |
| Growth | ~10,000 | ~10,000 h | Hetzner CCX33 ×2, or GPU serverless | **~$250–400** |

Keep it cheap: free daily minutes limit per user, 60 s clip limit, and later on-device running.

## 7. Privacy statement needed

| Path | What happens to audio | What we must say |
|---|---|---|
| English, Android system voice keyboard / iOS system dictation | Yigly never receives audio. Google or Apple processes it under their own terms. | "Voice typing uses your phone's own voice input. Yigly does not receive your voice." |
| Tibetan, our server | Audio is uploaded over HTTPS to our speech service (and its host, e.g. Modal or Hetzner, as processor), transcribed **in memory**, then **deleted**. Not stored, not logged, not used for training. We log only duration, language and error codes. | Privacy policy + store data-safety forms: "Audio (voice recordings): collected, processed ephemerally, not shared, not stored, used only to provide voice typing." The transcript becomes typed text and follows our existing text rules. iOS needs `NSMicrophoneUsageDescription` in the main app. |
| Later, training on user audio | Not planned. Would need explicit opt-in consent and a separate PR stating it. | – |

Any PR that sends audio to our server must state it in its **Security & privacy** section (AGENTS.md).

## 8. Phases

| Phase | What | Who / cost |
|---|---|---|
| 0 (now) | English mic key → system voice input (Android handoff, iOS system mic). Send emails §3. Record a clean Tibetan test set. | Keyboard work in progress; $0 |
| 1 | One-afternoon GPU test of Omnilingual v1 (LLM-7B, CTC-300M, CTC-1B) on clean sets. | ~$5 |
| 2 | Fine-tune Omnilingual CTC-300M v1 on clean data (+ OpenPecha / Monlam data if granted). Export to ONNX int8. | $10–40 per run |
| 3 | Speech service (FastAPI + ONNX) on Modal CPU; backend `/v1/speech/stt` with quota; privacy policy and store forms updated. | ~1–2 weeks |
| 4 | Apps: Android IME mic for Tibetan (our server), iOS main-app recorder + keyboard handoff, web MediaRecorder. | ~2–3 weeks |
| 5 | On-device Tibetan pack (main apps / Android IME), Moonshine for English on web and desktop. | optional |

## 9. Sources

Hugging Face API and model cards for every model above (read 2026-12-07); [omnilingual-asr repo](https://github.com/facebookresearch/omnilingual-asr) and its per-language results CSV; [OpenSLR 158](https://www.openslr.org/158/), [OpenSLR 124](https://openslr.org/124/); [Monlam policy](https://monlam.ai/policy); [InputMethodService](https://developer.android.com/reference/android/inputmethodservice/InputMethodService), [FlorisBoard voice switch](https://github.com/florisboard/florisboard/blob/main/app/src/main/kotlin/dev/patrickgold/florisboard/FlorisImeService.kt), [SpeechRecognizer](https://developer.android.com/reference/android/speech/SpeechRecognizer); [Apple custom keyboard guide](https://developer.apple.com/library/archive/documentation/General/Conceptual/ExtensibilityPG/CustomKeyboard.html), [SpeechTranscriber](https://developer.apple.com/documentation/speech/speechtranscriber); [Moonshine licence](https://moonshine-voice.readthedocs.io/en/latest/license/); [Modal](https://modal.com/pricing), [RunPod](https://www.runpod.io/serverless/gpu-pricing), [Cloud Run](https://cloud.google.com/run/pricing), [HF Endpoints](https://huggingface.co/docs/inference-endpoints/pricing), [Hetzner](https://www.hetzner.com/cloud/general-purpose); language lists of [Azure](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/language-support?tabs=stt), [AWS](https://docs.aws.amazon.com/transcribe/latest/dg/supported-languages.html), [Google](https://docs.cloud.google.com/speech-to-text/docs/speech-to-text-supported-languages), [AssemblyAI](https://www.assemblyai.com/docs/getting-started/supported-languages).
