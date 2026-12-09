# Tibetan speech (voice typing and read-aloud): plan

Status: planned and not started. Speech is one of the **last** features to build, after the grammar checker, tone, and keyboard are done.
Research date: 2026-11-01. The test scripts and full reports were kept outside the repo. The main numbers are copied here.

> **Update 2026-12-07:** licences were re-checked in [VOICE-TYPING.md](VOICE-TYPING.md). OpenPecha `op-wav2vec2-ft-v17` is a fine-tune of Meta `mms-300m`, which is **CC-BY-NC-4.0**, so it cannot ship in Yigly even with OpenPecha's OK. The STT choice below is replaced by the plan in VOICE-TYPING.md §4. The TTS part of this plan still stands.

## 1. What we are building

| Feature | What it does | Where it appears |
|---|---|---|
| **Speech-to-text (STT)** | The user speaks Tibetan and the text is typed out. | Android editor and floating bubble, iOS main app, Web editor |
| **Text-to-speech (TTS)** | The text is read aloud in Tibetan. | Same places (iOS keyboard: see section 6) |

Voice features are **free**, and only the grammar checker is paid. OpenPecha, Monlam and Tenzin Gayche say their models are free for us to use. **Get that in writing first** (an email is enough), because the model cards themselves state no license.

## 2. Which models (results of our tests)

### Speech-to-text: 18 systems tested
We used three test sets:
- NICT news: 100 clips.
- OpenPecha/Monlam benchmark: 120 clips across 8 domains.
- Amdo dialect: 50 clips.

The score is CER, the share of characters wrong. Lower is better.

| Model | News | Real-life | Amdo | Params | Speed (laptop GPU) | License |
|---|---|---|---|---|---|---|
| **OpenPecha `op-wav2vec2-ft-v17`** (best, but not usable: see update) | **3.4%** | **9.7%** | **25.2%** | 315M | 0.06 s per clip | none stated; base `mms-300m` is CC-BY-NC-4.0 |
| tenzin `whisper-small-tibetan` | 12% | 17% | 43% | 242M | 3.3 s per clip | CC BY-NC-SA |
| billingsmoore wav2vec2-base (backup, clean license) | 7.8% | 50% | 45% | 94M | 0.015 s per clip | Apache-2.0 |
| Meta MMS-1b-all | 25% | 45% | 45% | 965M | 0.15 s per clip | CC BY-NC |
| Meta Omnilingual CTC-1B | 41% | 72–75% | 40–44% | 975M | 1.7 s per clip (CPU) | Apache-2.0 |
| OpenAI / Google APIs (best one) | 58% | 62% | 58% | – | 1.7–4 s per clip | paid API |
| Whisper large-v3 / turbo | 88–122% | – | – | 809M–1.5B | – | MIT |

**Choice (2026-11-01, withdrawn 2026-12-07):** OpenPecha `op-wav2vec2-ft-v17`. It is small, fast, accurate, and it cannot "make up" text the way Whisper can. Its base model is non-commercial, so see [VOICE-TYPING.md](VOICE-TYPING.md) for the current STT path.

### Text-to-speech: 9 systems tested
The method: speak 20 sentences, then let the best STT model transcribe the audio. The score is the CER of that transcript. Real human speech scores 6.9% on this test.

| Model | CER | Size | Speed (CPU) | Input | License |
|---|---|---|---|---|---|
| **Tenzin Gayche `speecht5-tibetan-tts`** (choice) | **38%** | 599 MB (144M + 13M vocoder) | 1.3 s per sentence | Wylie | none stated (SpeechT5 base is MIT) |
| Meta MMS-TTS bod (VITS) | 39% | 139 MB (36M) | 0.56 s per sentence | Tibetan script | CC BY-NC |
| Gemini 3.8 Flash TTS | 59% | API | 4.5 s per sentence | Tibetan script | paid API |
| OpenPecha MMS / SpeechT5 fine-tunes | 59–87% | 145–599 MB | 0.5–1.5 s | script / phonetic | none stated |
| OpenAI gpt-4o-mini-tts | 92% | API | – | – | does not speak Tibetan |

**Choice:** Tenzin Gayche SpeechT5 now, if a native speaker agrees after listening. It ties with MMS on the numbers, so a Tibetan listener must break the tie.

**Long-term:** train our own small VITS voice (MMS-sized, about 36M parameters) on licensed data. It would be about 4× smaller and faster than SpeechT5.

## 3. What failed or is still open

| # | Issue | Impact | What to do |
|---|---|---|---|
| 1 | Meta Omnilingual's reported ~2.6% CER did not hold: we got 41–75%. Its **v2 tokenizer has no ི ེ ཻ ྀ vowel signs**, so it cannot write i or e. | Big-company STT ruled out | Don't use the v2 models. v1 is also weak. |
| 2 | Omnilingual LLM models with `bod_Tibt` / `adx_Tibt` were **not tested**: the Docker build failed on a slow network, and the checkpoints are 6.5–9 GB. | Small gap | Optional re-run on a fast network. The Docker setup is ready. |
| 3 | Whisper large-v3 writes romanized text, and turbo repeats one syllable. | Whisper (not fine-tuned) ruled out | – |
| 4 | Gemini 3.8 **blocked 51% of news clips**. Gemini 3.5-transcribe and 3.1-pro ran out of daily quota. OpenAI whisper-1 rejects `bo`. | API STT ruled out | – |
| 5 | **Test-data contamination:** 63 of 100 NICT test sentences, and all OpenPecha benchmark recordings, overlap with OpenPecha's training data. | OpenPecha scores look better than they are. It still ranked first on the clean Amdo set. | **Build our own clean test set** (phase 0). |
| 6 | **All open TTS models silently drop Tibetan digits** (༡༢༣). | Numbers disappear from speech | Add a digit-to-words step before TTS. |
| 7 | Tenzin Gayche's TTS needs **Wylie input** and a voice embedding (we tested with a generic English voice). | Some setup work. The voice may get better with the right embedding. | Reuse our Wylie converter (iOS keyboard / pyewts). Ask Tenzin which embedding he trained with. |
| 8 | **Monlam TTS was not tested** (the page showed "Under Maintenance"), and Monlam has no public API. | Unknown, and could be the best | Ask Monlam directly. |
| 9 | **Licenses are not written down** for the OpenPecha and Tenzin models. MMS-based models inherit Meta's non-commercial license. | Risk with app stores and investors | Get written OKs. |
| 10 | Test samples were small (3.7–11.6 min per set), and the 5 sentences the test agent wrote itself need checking by a native speaker. | Results are directional | The phase 0 test set fixes this. |
| 11 | **iOS keyboards cannot use the microphone** (Apple rule) and are limited to ~50–60 MB of memory. | No voice typing inside the iOS keyboard | Mic button opens the main app (see section 6). |
| 12 | Heroku has **no GPUs**, and the models are too big for a normal dyno. | Speech can't run on the current backend | Separate speech service (section 4). |

## 4. Architecture

```
Phone / Web ──► Heroku Node backend (auth, quota, rate limit)
                   │  POST /v1/speech/stt   (audio, max 60 s)
                   │  POST /v1/speech/tts   (text, max ~500 chars)
                   ▼
             Speech service (Python, FastAPI, Docker, GPU or CPU)
               ├─ STT: op-wav2vec2-v17 (ONNX, fp16 GPU / int8 CPU)
               └─ TTS: digits→words → Tibetan→Wylie → SpeechT5 + HiFi-GAN
```

- The **Node backend stays the front door**. It reuses the existing JWT check, blocklist and rate limit. Speech gets its own free daily limit (for example, minutes per day) so one user can't run up the GPU bill.
- The Node backend calls the speech service over HTTPS with a shared secret. The speech service is never public.
- **Audio is not stored.** It is processed in memory and dropped. Log only durations and error codes.
- **TTS cache:** hash the text and keep the audio in object storage for repeat phrases. That is cheap and cuts GPU time.
- **Export to ONNX** so the same model files work on the server *and* later on phones (sherpa-onnx / ONNX Runtime). Treat downloaded models as untrusted: convert from safetensors and never use `trust_remote_code`.

## 5. Server cost and load

### Load per request (measured on our laptop, RTX 5070 8 GB; server numbers are estimates)

| Task | Our laptop GPU | Est. NVIDIA T4 / L4 | Est. 8-core CPU | GPU memory |
|---|---|---|---|---|
| STT, 10-second clip | 0.09 s | ~0.2–0.3 s | ~1–2 s | ~0.8 GB |
| TTS, one sentence (~5 s of audio) | – | ~0.3–0.5 s | 1.3 s (measured) | ~1–1.5 GB |

So **one T4 or L4** (16–24 GB) easily holds both models in memory. It can serve roughly **10–20 concurrent users talking or listening** before people wait noticeably. STT is very light; TTS (SpeechT5 generates step by step) is the heavier part.

### GPU prices (late 2026, check before buying)
- Modal (serverless, pay per second, scales to zero): **T4 ≈ $0.59/h, L4 ≈ $0.80/h, A10G ≈ $1.10/h** ([Modal pricing](https://modal.com/pricing)).
- Google Cloud Run with L4 (serverless, scales to zero): **≈ $0.67/h** for the GPU, plus CPU and memory, with a minimum of 4 CPUs and 16 GiB.
- An L4 running 24/7 costs about $490–585 per month. A T4 running 24/7 costs about $430 per month.
- Heroku: no GPUs.

### Monthly cost estimates

These assume each active user does ~2 min of STT plus ~2 min of TTS per day. TTS is the main cost.

| Stage | Daily users | Audio per month | Best setup | Est. cost per month |
|---|---|---|---|---|
| **Beta / testing** | ≤100 | ≤200 h | **One CPU server** (8 vCPU, 16 GB), always on, OR serverless GPU scaling to zero | **$40–100** (CPU) or **$10–50** (serverless; first request waits 10–30 s while it starts) |
| **Launch** | ~1,000 | ~2,000 h | Serverless L4/T4, 1 instance kept warm during Tibetan daytime hours (~12 h/day) | **$150–400** |
| **Growth** | ~10,000 | ~20,000 h | 1–2 dedicated L4s, 24/7, with autoscaling | **$600–1,200** |

How the numbers work: GPU time ≈ audio hours × speed factor. STT on a GPU is ~0.03× real time, and TTS is ~0.1× real time. At launch that is about 30 GPU-h for STT and about 100 GPU-h for TTS. The real bill is mostly **keeping a GPU warm** so users don't wait, not the computing itself. The TTS cache, and later our own small VITS voice (~3× cheaper than SpeechT5), cut this further.

**Ways to keep it cheap:**
1. Start on CPU. It is fine for beta.
2. Cache TTS output.
3. Set a free daily minutes limit.
4. Later, run on the phone (phase 5) so heavy users cost nothing.

## 6. Per-platform notes

- **Android:** a mic button in the editor and in the floating bubble. Record 16 kHz mono, upload, and insert the returned text. A speaker button reads the selection aloud.
- **iOS:**
  - The **keyboard extension cannot record audio** (Apple rule). The mic key opens the main Yigly app to record, then hands the text back through the App Group (Gboard works the same way).
  - Read-aloud from the keyboard is also limited by memory, so it streams audio from the server. The ~50–60 MB memory limit means models never run inside the keyboard.
- **Web:** use MediaRecorder for the mic and an audio element for playback.

## 7. Build phases (last part of the roadmap)

**Phase 0: before writing code (no cost)**
1. Get written permission from OpenPecha, Monlam and Tenzin Gayche (model plus training data). Ask Monlam whether they have an API, or newer STT/TTS models we could use.
2. A native speaker rates the voices on the listening page (Tenzin vs MMS vs Gemini).
3. Make a **clean test set**: 1–2 h of consented recordings (Lhasa, Amdo, Kham; phone mics; everyday sentences) that no model was trained on. We'll judge every future model on this.

**Phase 1: speech service (about 1–2 weeks)**
- FastAPI + Docker. Export STT and TTS to ONNX.
- Write a digits-to-words and loanword normalizer, with tests.
- Reuse the Wylie converter.
- Re-run the benchmark against the service to confirm the scores match.

**Phase 2: backend and hosting (about 1 week)**
- Add `/v1/speech/stt` and `/v1/speech/tts` to the Node backend: auth, minutes quota, size limits, Swagger docs, tests.
- Deploy the speech service: CPU or serverless GPU for beta.
- Add monitoring: latency, errors, GPU minutes.

**Phase 3: apps (about 2–3 weeks)**
- Android: mic button and read-aloud.
- Web: same.
- iOS: main-app recorder plus the keyboard hand-off.

**Phase 4: improve quality (ongoing)**
- Fine-tune our own STT on licensed data (start from OpenPecha v17 if permitted, or Whisper-small / wav2vec2 with Apache/MIT licenses).
- Train our own VITS voice, preferably with a native voice actor.

**Phase 5: offline voice pack (optional)**
- An int8 ONNX download inside the main app: STT ~320 MB, TTS ~150 MB (or ~35–70 MB with our own VITS voice).
- Runs with sherpa-onnx with no server cost. Not inside the iOS keyboard.
