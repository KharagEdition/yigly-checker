# English without a hosted AI: rule engines and small open models

**Status:** research. One decision taken since: the Harper "basic check" (section 8, item 3) was
adopted and shipped in the extension in PR #247; the rest is still research, no decision yet · **Date:** 2026-11-18 · **Applies to:** English grammar only
(Tibetan has no open rule engine or small model; it stays on its own AI chain)

Tashi asked whether open-source rule engines (LanguageTool and others) or small models that run on
a laptop or phone could fix English instead of paying for hosted AI through OpenRouter. This page
answers with measurements on our own test cases, not only with what the projects claim.

Scripts, raw outputs and scores: [`benchmark/research/english-oss/`](../../benchmark/research/english-oss/).

**Update 2026-11-25:** [ON-DEVICE-GRAMMAR.md](ON-DEVICE-GRAMMAR.md) tests 12 more small models
with a strict prompt and proposes one three-layer design for every platform. Gemma 4 E4B, run
locally, scored 86.1 there, above ling's 83.4.

## 1. The answer in short

1. **They cannot replace the hosted AI.** On our 354 English cases:
   - the best rule engine (LanguageTool) fixes about **one error in three**;
   - the best small local model either fixes one in three (Qwen3-1.7B) or fixes most but also
     changes correct text half the time (Gemma 4 E2B);
   - today's model, ling-3.0-flash, fixes **83%** with few wrong edits.
2. **There is almost no money to save.** English grammar costs about **$0.012 per 1,000 checks**
   today ([ENGLISH-MODEL-ROUTING.md](ENGLISH-MODEL-ROUTING.md)): one million checks a month cost
   $12. Running LanguageTool or a small model ourselves costs more than that in server time.
3. **They are still worth using, for other reasons.** A small set of rules is as precise as the AI,
   free, instant and offline. That buys:
   - underlines **while typing**, without sending text anywhere;
   - "basic check" with **no word quota** for free users;
   - **offline mode** in the keyboards, desktop and extension;
   - checks that **keep working** when OpenRouter is down.
4. **Do not switch on the backend's LanguageTool prototype** (`LANGUAGETOOL_ENABLED`). It returns
   LanguageTool's answer instead of the AI's whenever LanguageTool finds anything, which drops
   quality from 83 to 73–49 (section 3). Its default server is the **public**
   `api.languagetool.org`, so turning it on would also send users' text to a third party.
5. **Recommended engine: Harper** (Apache-2.0, by Automattic). It runs in-process in every one of
   our apps (Node, browser and extension, Rust desktop, and Android/iOS through Rust). Licence and
   fit decide it, more than its score.
6. **Chrome's built-in AI (Gemini Nano) is the closest free option, but not good enough to replace
   the server either** (section 6). Measured in an extension on this laptop:
   - with our production prompt it fixes 79% of errors but changes correct text: F0.5 **54**;
   - with a stricter "minimal edits" prompt: F0.5 **71**, 9 of 32 false alarms;
   - Chrome's Proofreader API is as precise as ling (84%, 2 false alarms) but fixes only 56%:
     F0.5 **76**. It is not switched on in stable Chrome yet.

   Android's ML Kit GenAI Proofreading and iOS 26's Apple Foundation Models are still unmeasured.

## 2. What was tested

All on 2026-11-18, on this Windows laptop, over the benchmark's **354 English grammar cases**
(`benchmark/data/grammar/en.jsonl`):
- 935 marked errors across grammar, spelling, punctuation and word choice;
- 32 cases that need no change;
- many Tibetan and Himalayan names.

The 16 hosted models' answers come from the 2026-10-23 benchmark run, scored the same way.

| Engine | Licence | How it ran | Speed here |
|---|---|---|---|
| **LanguageTool 6.6** | LGPL-2.1 | Local server (Java 17), its free rules only, no n-gram data | 34 ms per text |
| **Harper 3.2.0** (`harper.js`) | Apache-2.0 | In-process WASM in Node | 17 ms per text, 0.9 s to load |
| **Qwen3-1.7B** (Q8 GGUF) | Apache-2.0 | llama.cpp, CPU only, 8 threads, production grammar prompt | median 3.2 s, 24 tokens/s |
| **Gemma 4 E2B** (official QAT Q4 GGUF, 3.3 GB) | Apache-2.0 (model cards say Apache 2.0, but Google's page also links separate terms of use: read them) | same | median 3.1 s, 27 tokens/s |
| **Gemini Nano, Prompt API** (Chrome 157) | Google's terms, on the user's device | Extension page in a separate Chrome profile; production prompt, then a "minimal edits" prompt; JSON schema output | median 2.6 s / 2.4 s |
| **Gemini Nano, Proofreader API** (Chrome 157) | same | same, with the `AIProofreadingAPI` feature switched on | median 1.4 s |

**Scoring:** text is split into word and punctuation tokens.
- **An edit is right** only when it is exactly one of the changes between the input and the
  expected text, an ERRANT-style edit match. A different but equally good correction counts as
  wrong, for every system alike.
- **F0.5** weighs precision twice as much as recall, as grammar-correction research does, because a
  wrong underline hurts more than a missed one.
- **False alarms:** how many of the 32 correct texts were changed.

Details and limits are in the folder's [README](../../benchmark/research/english-oss/README.md).

## 3. Results

| System | Right edits (precision) | Errors fixed (recall) | F0.5 | Exactly as expected | False alarms |
|---|---|---|---|---|---|
| deepseek-v4.1-flash (best hosted) | 89% | 86% | **88.5** | 68% | 1 of 32 |
| **ling-3.0-flash (in use)** | 84% | 83% | **83.4** | 59% | 3 of 32 |
| gemini-2.5-flash-lite (old default) | 73% | 85% | 75.4 | 55% | 5 of 32 |
| Gemini Nano Proofreader API, final full stop put back | 84% | 56% | 76.1 | 37% | 2 of 32 |
| Prototype: LanguageTool first, AI only when LT finds nothing (safe rules) | 81% | 54% | 73.5 | 40% | 4 of 32 |
| Gemini Nano Prompt API, "minimal edits" prompt | 70% | 76% | 70.8 | 48% | 9 of 32 |
| Gemma 4 E2B, local | 64% | 80% | 66.5 | 42% | **15 of 32** |
| Gemini Nano Proofreader API, as returned | 70% | 56% | 66.3 | 28% | 21 of 32 |
| Gemini Nano Prompt API, production prompt | 50% | 79% | 54.0 | 41% | 11 of 32 |
| Qwen3-1.7B, local | **91%** | 29% | 63.5 | 21% | 0 of 32 |
| LanguageTool + Harper, safe rules only | 84% | 29% | 60.8 | 20% | 1 of 32 |
| LanguageTool, all rules (British English, names not flagged) | 60% | 34% | 52.3 | 20% | 7 of 32 |
| Harper, all rules (British English, names not flagged) | 54% | 23% | 42.5 | 14% | 8 of 32 |
| LanguageTool, all rules, US English (out of the box); measured, raw results not committed | 46% | 35% | 43.2 | 18% | 14 of 32 |
| Prototype as built today (LanguageTool US, all rules, else AI); measured, raw results not committed | 51% | 43% | 48.8 | 28% | 17 of 32 |

The two "all rules, British English" rows come from `results/final-scores-all-rules.txt`
(`score.py` over `rule-results.json`). `results/final-scores.txt` and `scores.json` are the
safe-rules run (`score.py` over `safe-results.json`), so their `harper` and `languagetool` rows are
the safe rule groups only.

**What each finding means:**

- **Out of the box, both rule engines flag half of the correct texts.** Almost all of those false
  alarms come from the spelling dictionary. It flags:
  - names and food words our users write: Tenzin, Losar, Dharamsala, momos, tsampa, thukpa;
  - British spellings when set to US English: neighbour, colour, programme.

  Two generic fixes halve the false alarms:
  - choose British English;
  - don't call a capitalised word in mid-sentence a typo.

  A word list of Tibetan names and terms would cut them further.
- **Some rule groups are as precise as the AI.** Measured one match at a time:

  | Rule group | Right |
  |---|---|
  | LanguageTool GRAMMAR | 82% of 166 |
  | LanguageTool CONFUSED_WORDS | 100% of 31 |
  | LanguageTool MISC | 91% of 23 |
  | LanguageTool COLLOCATIONS | 92% of 13 |
  | LanguageTool non-dictionary TYPOS | 82% of 39 |
  | Harper Grammar | 85% of 80 |
  | Harper Miscellaneous | 93% of 44 |
  | Harper Redundancy | 97% of 29 |
  | Harper Usage | 75% of 16 |

  Spelling suggestions (33–46%) and LanguageTool's punctuation rules (14%) are not. Keeping only
  the precise groups gives **84% precision with 1 false alarm**, matching ling, but only 29% recall.
  These groups were chosen on the same cases, so the numbers are optimistic.
- **What the rules catch, and what they miss.** They are good at:

  | Error type | Rules fix (best of the two) | ling fixes |
  |---|---|---|
  | comparative / superlative ("more better") | 83–89% | 100% |
  | capitalisation | 85% | 92% |
  | irregular verbs | 69% | 100% |
  | plain spelling | 84% | 100% |
  | homophones | 61% | 97% |

  They nearly never fix:

  | Error type | Rules fix | ling fixes |
  |---|---|---|
  | word order | 0–11% | 71% |
  | run-on sentences | 0% | 27% |
  | prepositions | 15% | 82% |
  | subject–verb agreement | 8–23% | 97% |
  | missing words | 10–22% | 78% |

  The second group is most of what learners write wrong.
- **"Rules first, AI only when the rules find nothing" loses quality.** Even with the safe rules,
  F0.5 drops from 83.4 to 73.5. A text the rules touch usually has more errors the rules can't see,
  and those are never sent to the AI.
- **The small local models fail in opposite ways:**
  - **Qwen3-1.7B** is careful: 91% precision, zero false alarms. But it leaves 71% of errors in
    place.
  - **Gemma 4 E2B** finds 80% of errors, close to the hosted models (grammar 86%, spelling 90%).
    But it also rewrites correct text: it changed 15 of the 32 correct cases.
  - Both take about 3 s per text on a laptop CPU, against about 1 s for the hosted model. Gemma is
    a 3.3 GB download.
  - Neither is fit to replace the AI today. Gemma is the better starting point if we ever train or
    prompt-tune a local model (section 7).

## 4. Cost: why replacing the AI does not save money

*The per-rule-group precision table (the "safe rules") is in section 3, under "Some rule groups
are as precise as the AI".*

- **Today:** about $0.012 per 1,000 English grammar checks on ling-3.0-flash, measured on the
  pinned host (ENGLISH-MODEL-ROUTING.md §2).
  - One million checks a month = **$12**; ten million = $120.
- **Self-hosted LanguageTool:**
  - Hosting: it needs its own Java process. That means at least one more Heroku dyno (Standard-2X
    or larger), roughly $25–50 a month; we have not measured its memory under load. Its n-gram
    data, which improves it, is about 8 GB and recommends an SSD.
  - Break-even: about 2–4 million English checks a month, and only if it replaced the AI, which
    section 3 shows it should not.
- **Self-hosted small model on a CPU:**
  - Speed: about 3 s per check and 0.3–1 checks a second per dyno, since Heroku has no GPU.
  - Cost: a $250–500 a month dyno serves at most about 1–2.5 million checks. That is 15–40 times
    today's price per check, and slower.
- **On the user's device:** free for us, but the user downloads the engine:

  | Engine | Size |
  |---|---|
  | Harper | about 20 MB of WASM |
  | LanguageTool | about 390 MB with Java (not shippable in our apps; see licence below) |
  | Gemma 4 E2B | 3.3 GB |
  | Qwen3-1.7B (Q8) | 1.8 GB |

So the money argument is weak. The real gains are speed, privacy, offline use and quota (section 5).

## 5. Where open source does help us

| Use | Engine | Why |
|---|---|---|
| **Instant underlines while typing**, before or instead of the AI call | Harper, safe rule groups only | About 17 ms, on the device, nothing sent. The AI still runs on the pill click or after the typing pause (3 s at the time of writing) and replaces these underlines with its own. |
| **Free "basic check" with no word quota** | Same | Free users get the precise rule fixes without spending words. The AI check still counts. |
| **Offline mode** (keyboards, desktop, extension) | Same | Better than nothing when there is no network. Label it "basic check". |
| **When OpenRouter is down** | Same, on the server | Today the chain falls back to Gemini, then fails. Harper in Node could answer with a "basic check" instead of an error. |
| **Fewer AI calls with auto-check on** | Same | Only call the AI when the text has changed enough, or on the pill. The rules cover the pauses. |
| **Spelling list for our users** | Our own word list of Tibetan and Himalayan names, places and foods | Stops the most common false alarm in both engines. Also useful for the keyboards' own suggestions. |

**The pattern:** rules show the obvious errors at once and for free, and the AI stays the real
check. The rules **never decide alone** whether the AI is called for a check the user asked for.

## 6. The AI already built into browsers and phones (free per request)

These run a real language model on the user's device at no cost to us. Only Chrome's could be
measured on this laptop:

| Platform | API | State in Nov 2026 | Fit |
|---|---|---|---|
| Chrome extension | **Prompt API** (Gemini Nano) | Stable for extensions | Run our current grammar prompt on the device when the model is available, and use the server otherwise. |
| Chrome / Edge | Proofreader API | Origin trial (Chrome), developer preview (Edge, Phi-4-mini) | Returns corrections with positions; not stable yet. |
| Android app | ML Kit GenAI Proofreading | Beta; Pixel 9+, Galaxy S25+ and a few more | Foreground app only, so probably not the keyboard. |
| iPhone | Apple Foundation Models (iOS 26+) | Shipping on Apple Intelligence devices | Whether a keyboard extension may call it is unconfirmed; it must be tried on a device. |
| Windows | Phi Silica, being replaced by Aion Instruct | Copilot+ PCs; token-free Aion in 2027 | Later. |

Requirements: Chrome's on-device model needs a GPU with more than 4 GB of memory, or 16 GB RAM and
4 cores, plus 22 GB of free disk. So it will be on some users' computers, not all. Sources are in
the research notes behind this page: Chrome's built-in AI docs, ML Kit GenAI docs, Apple developer
forums, Microsoft Learn.

### Gemini Nano, measured (2026-11-18)

How it ran:
- **Machine:** this laptop, with an RTX 5070 Laptop GPU (4 GB), 32 GB RAM and Chrome 157 stable.
  Chrome picks the GPU or CPU backend itself.
- **Isolation:** a separate Chrome profile with a blank test extension, driven over DevTools. Your
  own Chrome profile was not used.
- **Download:** Chrome fetched the models itself on the first `create()`. The Prompt API model took
  about 35 minutes; the profile grew to 4.4 GB.
- **Data:** the benchmark's own cases only. Everything ran on the device.

| Way of calling it | F0.5 | Precision | Recall | False alarms | Median time |
|---|---|---|---|---|---|
| Prompt API, our production grammar prompt | 54.0 | 50% | 79% | 11 of 32 | 2.6 s |
| Prompt API, "minimal edits" prompt ([`nano-minimal-prompt.txt`](../../benchmark/research/english-oss/nano-minimal-prompt.txt)) | 70.8 | 70% | 76% | 9 of 32 | 2.4 s |
| Proofreader API, as returned | 66.3 | 70% | 56% | 21 of 32 | 1.4 s |
| Proofreader API, final full stop put back | **76.1** | **84%** | 56% | **2 of 32** | 1.4 s |
| *ling-3.0-flash (server, today)* | *83.4* | *84%* | *83%* | *3 of 32* | *about 1 s* |

What this means:
- **Nano finds errors almost as well as the hosted model.** With either prompt it fixes 80–82% of
  grammar errors and 94–96% of spelling errors (ling: 89% and 98%).
- **But it also changes text that was right.** With our production prompt it:
  - turns "4 June" into "June 4th";
  - adds Oxford commas and commas after short opening phrases;
  - swaps commas for semicolons.

  A prompt that forbids this (keep the writer's spelling, dates and optional commas) lifts F0.5
  from 54 to 71. That prompt was written after looking at these same cases, so 71 is optimistic.
- **The Proofreader API is the precise one.** It edits only what is wrong, matching ling's
  precision, but misses 44% of errors: word choice 43%, grammar 58% (ling 83% and 89%).
- **The Proofreader has a quirk.** In Chrome 157 it drops the final `.`, `?` or `!` from its
  corrected text on 132 of 354 answers. That alone made 19 of its 21 false alarms. Putting the mark
  back is one line of client code ([`nano-endfix.mjs`](../../benchmark/research/english-oss/nano-endfix.mjs)).
- **Availability.** On stock Chrome 157 the Prompt API is present in extension pages. The
  Proofreader API is **not**: it appeared only with the `AIProofreadingAPI` feature switched on.
- **Speed.** 1.4–2.6 s per text here, so it is not faster than the server (about 1 s). Time grew
  with text length, to 5–9 s on the longest cases.

**So:** no way of calling Nano reaches ling's 83 F0.5. Nano is not a drop-in replacement for the
server check. It is a candidate for a precise **"basic check" on capable machines**, alongside or
instead of Harper's rules:
- the Proofreader once it ships;
- or the Prompt API with a strict prompt, if the false alarms can be brought down further.

That needs a fresh, reviewed set of cases first, because the minimal-edits prompt was tuned on this one.

## 7. Licences: what we may ship (Yigly is closed source)

| Project | Licence | We may |
|---|---|---|
| **Harper** | Apache-2.0 | Ship it in every app. Keep its notice. |
| **LanguageTool** (code and rule files) | LGPL-2.1 | Run an **unmodified** copy as a separate server behind our API. Don't bundle it in the apps: the LGPL lets users swap the library, which we cannot offer in an App Store build or a static Rust/WASM build. Publish any changes we make to it. |
| LanguageTool's fastText language model | CC BY-SA 3.0 | Ship it unmodified, with attribution (optional anyway). |
| nlprule (Rust port of LanguageTool rules) | Code MIT/Apache, rule data LGPL | No: dormant since 2021, and the data is LGPL. |
| Hunspell | MPL option of a tri-licence | Use it; publish changes to its own files. |
| nspell, SymSpell, retext, write-good | MIT | Use them. |
| SCOWL English dictionaries | Permissive, with notices | Use them, with attribution. |
| After the Deadline | GPL-2.0 | **No.** |
| Qwen3, Gemma 4, Phi-4-mini, SmolLM3 weights | Apache-2.0 / MIT (Gemma 4: model cards say Apache 2.0, but Google's page also links separate terms of use: read them) | Use them. |
| Gemma 3 / 3n, Llama 3.2 | Custom terms with use restrictions and naming rules | Avoid. |
| Ready-made grammar models: CoEdIT, vennify T5, GECToR weights, most Hugging Face GEC models | CC-BY-NC, or trained on BEA-2019 / Lang-8 / NUCLE / JFLEG data, which is non-commercial | **No.** Even an "Apache" model card does not clean non-commercial training data. |
| Google C4_200M synthetic edits | CC BY 4.0 | The only large clean dataset if we ever train our own small model. |

## 8. Recommendation

1. **Keep the hosted AI as the English check.** Nothing open matches it, and it costs $12 per
   million checks.
2. **Remove or rewrite the LanguageTool prototype** in `grammar.service.ts`. At minimum, change its
   default URL away from the public `api.languagetool.org`. As built, enabling it lowers quality and
   sends text to a third party. A small backend PR.
3. **Add Harper as an instant "basic check" layer, starting with the browser extension.**
   - Safe rule groups only; British/Indian English; a Tibetan-names word list; and the "capitalised
     word in mid-sentence is a name" rule.
   - Underlines appear while typing, and the AI replaces them on the pill click.
   - Then the desktop app (Rust crate), then Node on the server for "AI is down".
   - Keyboards last: they need a small Rust library for Android/iOS and a check of the iOS
     keyboard's memory limit.
   - Measure precision on fresh cases first, because the safe groups were picked on this set.
4. **Do not move the extension's real check to Gemini Nano.** Measured, it reaches F0.5 54–71
   through the Prompt API and 76 through the not-yet-shipped Proofreader API, against 83 for ling.
   Revisit it as a free "basic check" on capable machines:
   - when Chrome ships the Proofreader API;
   - or after testing a strict Prompt API prompt on fresh, reviewed cases.

   Measure ML Kit GenAI Proofreading and Apple Foundation Models on a device before planning
   anything on the phones.
5. **Do not self-host LanguageTool or a small model on Heroku** for cost reasons. Revisit only if
   English volume passes tens of millions of checks a month, or if a privacy promise requires that
   no text leaves our servers to a model provider.

## 9. Not verified

- How much memory the LanguageTool server needs under load (only the idle process was seen).
- Apple Foundation Models and ML Kit quality on our cases. Gemini Nano was measured on one laptop
  only. Results on weaker machines, on the CPU-only backend, or after a Chrome model update may
  differ, and Chrome 157 reports no sampling settings, so reruns can differ slightly.
- The "minimal edits" prompt for Nano on fresh cases (it was written after seeing these).
- Whether an iOS keyboard extension may call Apple Foundation Models.
- How an Android IME behaves with a 1–3 GB model in memory.
- Harper's quality on a published test set (none exists); our cases are AI-written and unreviewed.
- When Chrome's Proofreader API is switched on by default: still off in stable Chrome 157.
