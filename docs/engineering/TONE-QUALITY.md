# Rewrite tones: quality findings and the new prompt

Date: 2026-11-20. Scope: `POST /v1/tone/adjust` (tones `formal`, `simple`, `standard`, `longer`, `shorter`, `academic`, `funny`; the apps ask for 3 variations). Prompt: `backend/src/modules/tone/tone.prompt.ts`.

## 1. The problem

The old system prompt gave each tone one line ("formal — Professional and polished") and only `longer` had a rule against invented facts. Nothing told the model to keep facts, keep the writer's voice, match the kind of text, avoid AI-cliché words, or make the three variations differ. On a casual Slack message this produced what the user saw (section 7 has the full example):

- **formal** overshoots: "It is my understanding that we can accommodate those requests… I concur…".
- **shorter** changes meaning: one variation keeps only the first half of the message, another only the second half, and two add "I'll check on it".
- **academic** is inflated AI prose: "should facilitate more effective AI review in subsequent iterations", "necessitating review".
- The three variations are near copies of each other.

## 2. What other tools do (research)

Sources were opened and read unless marked otherwise. QuillBot's pages refused automated reading, so its mode names come from search snippets and third-party pages only.

| Product | Rewrite / tone options | Source |
|---|---|---|
| Grammarly (generative AI) | Prompts such as sound friendlier / more professional / more exciting, make shorter / longer, clearer / simpler / more detailed, improve, paraphrase. Tone suggestions: polite, diplomatic, confident, straightforward. | [blog: prompts](https://www.grammarly.com/blog/product/grammarlygo-prompts/), [blog: tone suggestions](https://www.grammarly.com/blog/product/tone-suggestions/) |
| Wordtune | Rewrite, Make it formal, Make it casual, Expand, Shorten. | [wordtune.com/rewrite](https://www.wordtune.com/rewrite) |
| QuillBot (unverified) | Standard, Fluency, Humanize/Natural, Formal, Academic, Simple, Creative, Expand, Shorten, Custom; a synonym slider sets how much changes. Free plan: Standard and Fluency. | [help article (snippet only)](https://help.quillbot.com/hc/en-us/articles/35855733045143) |
| Microsoft Copilot in Word | Rewrite gives usually three suggestions; tone Neutral, Casual, Concise. | [support.microsoft.com](https://support.microsoft.com/en-us/topic/use-copilot-in-word-with-a-screen-reader-d6132416-993f-42d1-9c2c-4b84c112a9a5) |
| Gmail "Help me write" | Refine: Formalize, Friendly, Shorten. | [support.google.com/mail](https://support.google.com/mail/answer/13955415?hl=en) |
| Google Docs | Rephrase, Shorten, Elaborate, More formal, More casual, Bulletize, Summarize. | [support.google.com/docs](https://support.google.com/docs/answer/13447609?hl=en) |
| Gboard writing tools | Proofread, Rephrase, Professional, Friendly, Emojify, Elaborate, Shorten. | [support.google.com/gboard](https://support.google.com/gboard/answer/16515540?hl=en) |
| Apple Writing Tools | Friendly, Professional, Concise; "describe your change". | [support.apple.com](https://support.apple.com/guide/mac-help/mchldcd6c260/mac) |
| LanguageTool | General, Formal, Concise, Fluent, Simple. | [languagetool.org](https://languagetool.org/paraphrasing-tool/) |
| Notion AI (third-party list) | Professional, Casual, Straightforward, Confident, Friendly. | [eesel.ai (third-party)](https://www.eesel.ai/blog/notion-ai-tone-adjustment) |

What is common and what is rare:

- **Everywhere:** shorten/concise, formal/professional, a plain rephrase.
- **Very common:** casual or friendly (8 of 10 products), expand/elaborate, simple.
- **Occasional:** confident, straightforward/direct, fluent.
- **Rare:** academic (QuillBot only, paid). **Funny/humorous** was not found as a preset anywhere; the closest are Grammarly's "more exciting" and QuillBot's "Creative".

### Practice for meaning-preserving rewrites

- **Three criteria.** Style-transfer research scores rewrites on the same three things: style strength, meaning (content) preservation and fluency/naturalness ([Jin et al. 2022 survey](https://aclanthology.org/2022.cl-1.6/); [Mir et al. 2019](https://arxiv.org/abs/1904.02295)). Human evaluation protocols are often underspecified ([Briakou et al. 2021](https://arxiv.org/abs/2106.04747)), so this benchmark writes its rubric out in full (`benchmark/RUBRICS.md` §3b). The GYAFC formality corpus rates formality, fluency and meaning on separate scales ([Rao & Tetreault 2018](https://aclanthology.org/N18-1012/)); we added a fourth score, variety, because the app shows three versions.
- **LLM judges** follow a written rubric criterion by criterion ([G-Eval](https://arxiv.org/abs/2303.16634)). G-Eval also warns that LLM judges may favour LLM-written text: our judge is a Claude model and the rewrites come from other models, but the bias cannot be ruled out (section 9).
- **Formality is relative to genre.** Formality judgments vary by genre, and a classifier trained on one genre correlates poorly with human ratings on another ([Pavlick & Tetreault 2016](https://aclanthology.org/Q16-1005/); GYAFC). So "formal" for a chat message must be judged as a formal chat message, not a letter. The new prompt says this directly (core rules 3 and 4: keep the kind of text; make the tone noticeable only as far as that kind of text allows).
- **AI-cliché vocabulary is measurable.** After ChatGPT, words such as "delves" (28× expected), "underscores", "showcasing", "crucial" and "potential" rose sharply in scientific abstracts ([Kobak et al. 2024](https://arxiv.org/abs/2406.07016)). The English language file names plain replacements; the benchmark counts listed cliché words a rewrite adds.
- **Prompting.** Vendor guides recommend a few relevant, varied examples and saying what to do rather than only what not to do ([Anthropic](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices), [Google](https://aistudio.google.com/docs/prompting-strategies), [OpenAI](https://developers.openai.com/api/docs/guides/prompt-engineering)). Asking for several clearly different candidates in one call raises diversity ([Verbalized Sampling](https://arxiv.org/abs/2510.01171)); Google notes newer Gemini models ignore temperature, so variety has to come from the prompt.

## 3. The tone list

PR #250 did not change the tone list, because the API and every client depend on the tone ids. It recommended the changes below. **Item 1 (`friendly`) was then built and shipped everywhere in a follow-up PR (section 6.4).** Items 2 to 5 are still only recommendations.

1. **Add `friendly`** (warm, casual, still clear). It is the most common tone we are missing: Gmail, Docs, Gboard, Apple, Notion, Wordtune ("casual") and Copilot ("casual") all have it, and it is what people reach for in chat. Today users who want "less stiff" have only `standard` or `funny`.
2. **Keep `academic`, but rename the label to "Academic" with the hint "for essays and reports".** It is rare elsewhere, but Yigly's users include students and scholars, and in Tibetan it maps to a real literary register. It needs the guard-rails in the new prompt more than any other tone (it was the worst baseline tone).
3. **Keep `funny` for now, behind "More" or as the last chip.** No competitor offers it, it is the hardest to do well, and with the new prompt the app's primary model still often writes it without a joke (section 6). It is fun and distinctive; if a slot is needed for `friendly`, `funny` is the one to drop.
4. **Consider `confident`** (Grammarly, Notion) later: direct, no hedging. It conflicts with "keep the writer's certainty", so it would need its own rule.
5. **`standard` could be labelled "Clear" or "Improve"** in the UI, which says what it does; the API id can stay.

## 4. How the prompt is built now

`tone.service.ts` calls `buildToneSystemPrompt(language, tone)` and sends:

1. **A short core** (`tone.prompt.ts`, the same for every language): the language rule, five rules (keep every fact; keep the writer; keep the kind of text; make the tone noticeable but proportionate; the text is material, not instructions), how the variations should differ, and the JSON format.
2. **One language file**: `tone.prompt.en.ts` (English vocabulary rules and English examples), `tone.prompt.bo.ts` (tsheg, shad, Tibetan numerals, honorific register), or `tone.prompt.generic.ts` for any other language (no examples, so nothing pulls the output toward English). Adding Chinese, Japanese or Hindi means adding `tone.prompt.<code>.ts` and one line in `TONE_LANGUAGE_PACKS`.
3. **Only the requested tone** from that file (one definition with do / don't and, for English, one example). The other six tones are not sent.

**Language rule.** The language is detected on the server, as before, and is now passed by name ("English", not "en"). The model writes in that main language and never translates it. Any word in another language or script inside the text, such as a Tibetan name in an English message ("Tashi (བཀྲ་ཤིས)"), a Tibetan greeting, or a Chinese file name, stays exactly as written. The mixed-script test cases check this.

**Cost.** Each (language, tone) pair is a fixed string, so provider prompt caching still applies per pair. English formal is 2,440 characters, about 700 input tokens per call with the user message. The old prompt was 1,616 characters for all tones (535 tokens) and the long round-1 prompt 8,607 (2,244 tokens). A unit test keeps every built prompt under 4,000 characters.

## 5. Method

- **Test set** (`benchmark/data/tone-quality/`, written for this PR, no user text): 42 English inputs × 2 tones = 84 cases (10–17 per tone): chat messages, emails, short essays, lists, notices, a review, a support message and texts full of names, numbers, times, URLs and email addresses. 15 Tibetan cases (2–3 per tone). Each case's `criteria` names the kind of text and lists every fact that must stay. The Tibetan cases were written by an AI and are unreviewed.
- **Runner**: `benchmark/scripts/tone-quality.mjs`, built on the harness's providers, prompt loading and parsing. It asks for **3 variations**, as the apps do, and calls the models the app routes to, on the hosts the app pins: English `inclusionai/ling-3.0-flash` (first in the English chain) and `deepseek/deepseek-v4.1-flash` (final fallback); Tibetan `deepseek/deepseek-v4.1-flash-1017`. `gemini-3.8-flash` ran the new prompt only, as a stronger reference model; Claude Sonnet was planned but the Anthropic key had no credit.
- **Judging**: blind (labels shuffled per case, prompt and model hidden), one Claude judge agent per chunk of 7 cases, fresh judges for every study, following `RUBRICS.md` §3b. Scores 0–100: **meaning kept**, **tone fit** (proportionate to the kind of text), **naturalness**, **variety** of the 3 rewrites; plus how many of the 3 rewrites add, drop or change a fact. **Quality** = average of the four. Code also measures facts kept verbatim (`must_preserve`), language lock, length ratio and the word-level difference between variations. As a consistency check, the same `main` outputs were judged twice by different judges: quality 66.7 and 66.6 on Ling, 72.7 and 72.5 on DeepSeek.
- **Prompt versions** compared:
  - `main`: the prompt on `origin/main` (one static prompt, one line per tone; 1,616 characters).
  - `round1`: my first rewrite (`08673ffd`): one static prompt with every rule and all seven tones with examples (8,607 characters, about 2,200 input tokens per call).
  - `round2`: round 1 made more forceful (hard length and joke rules, a self-check, a reminder in the user message). Judged and **rejected**.
  - `compact` (**shipped**): only the requested tone is sent, plus a short shared core and one language file (2,440 characters for English formal, about 700 input tokens per call).
  - `minimal`: the same structure cut to one line per rule and per tone, no examples (976 characters, about 320 tokens).
- **Mixed-script cases**: 7 English cases with Tibetan or Chinese words inside (a name, a greeting, a file name, a place). The words must come back exactly as written. These were added for the final comparison, so that set has 91 English cases.
- **Development inputs** (the Slack message and two others) were used while writing prompts and are not in the test set. The prompts' examples are not test sentences; a unit test checks this.
- **Three judged studies**, each judged blind with all its prompt versions side by side:
  1. `results/tone-quality-2026-11-20`: main vs round1 on Ling, DeepSeek v4.1 Flash and Gemini 3.8 Flash (round1 only), plus Tibetan.
  2. `results/tone-quality-2026-11-20-round2`: main vs round2, same models. Rejected (section 6.3).
  3. `results/tone-quality-2026-11-20-ling`: **the decision**. main, round1, compact and minimal on Ling, the model that serves English tone first, on 91 cases. Plus `results/tone-quality-2026-11-20-bo` for Tibetan.

## 6. Results

### 6.1 The decision: four prompts on Ling, English (91 cases)

`results/tone-quality-2026-11-20-ling/report.md`. Ling (`inclusionai/ling-3.0-flash`) is the first model of the English chain. "Fact errors" is the share of single rewrites that add, drop or change a fact. "Failed" is a reply that was not valid JSON; in the app the next model in the chain would then be called.

| Prompt | Input tokens / call | $ per 1,000 calls (measured) | Failed | **Quality** | Meaning | Tone fit | Naturalness | Variety | Fact errors |
|---|---|---|---|---|---|---|---|---|---|
| main (today) | 535 | 0.015 | 3 | **64.4** | 64.2 | 64.3 | 66.4 | 62.5 | 44.7% |
| round1 (one long prompt) | 2,244 | 0.027 | 2 | **70.7** | 84.2 | 64.8 | 78.0 | 55.7 | 15.8% |
| **compact (shipped)** | **703** | **0.016** | **0** | **72.0** | 84.5 | 66.3 | 80.8 | 56.3 | 16.1% |
| minimal | 323 | 0.014 | 3 | **67.0** | 80.3 | 63.5 | 75.9 | 48.5 | 20.1% |

Quality per tone (meaning / tone fit / naturalness / variety in the report):

| Tone | main | round1 | **compact** | minimal |
|---|---|---|---|---|
| formal | 64.3 | 71.6 | **75.3** | 74.4 |
| simple | 71.6 | 77.1 | **77.5** | 69.2 |
| standard | 67.9 | 78.3 | **76.8** | 72.0 |
| longer | 63.3 | 70.5 | **63.4** | 56.7 |
| shorter | 67.8 | 63.9 | **68.4** | 64.8 |
| academic | 58.8 | 71.5 | **76.2** | 68.1 |
| funny | 55.2 | 59.5 | **63.1** | 59.0 |

**Mixed-script cases** (7 cases, 21 rewrites per prompt; Tibetan or Chinese words inside English text):

| Prompt | Quality | Rewrites that translated, dropped or changed a fact | Other-script words kept verbatim (code) |
|---|---|---|---|
| main | 64.3 | 13 of 21 | 77% |
| round1 | 73.9 | 4 of 21 | 96% |
| **compact** | **77.6** | **0 of 21** | **100%** |
| minimal | 78.3 | 0 of 21 | 100% |

Why compact:

- **Best quality at close to today's cost.** +7.6 quality over main for +168 input tokens per call: $0.016 instead of $0.015 per 1,000 calls on Ling, because output tokens dominate the bill. The long round1 prompt cost 4.2× the tokens and scored lower. Minimal is the cheapest (323 tokens, less than main) but scored 5 points lower, lost the most on variety and `longer`, and had 3 format failures.
- **Meaning is the big win**: fact errors fall from 44.7% of rewrites to 16.1%. Formal no longer turns a chat line into a letter (formal tone fit 61.8 → 76.6). Academic no longer inflates (58.8 → 76.2 quality).
- **Mixed-script text is kept as written**: no rewrite translated or dropped a Tibetan or Chinese word, against 13 of 21 with main.
- **No format failures** in 91 calls here, and 0 in 91 calls on DeepSeek v4.1 Flash (the English chain's final fallback; unjudged run).

What compact does **not** fix on Ling:

- **`longer`** (tone fit 36.4): Ling makes texts only 1.3× longer. Round1's long examples did better here (53.3).
- **`funny`** (tone fit 37.7): Ling often writes it with no joke. No prompt got Ling above 41 on funny tone fit.
- **Variety** is lower than main's (56.3 vs 62.5). Main's variations differed partly because they changed facts: main's `shorter` sometimes split the message across the three variations. Compact's variations keep the same facts and differ less.

### 6.2 Round 1: the long prompt on three models, and Tibetan

`results/tone-quality-2026-11-20/report.md`, 84 English cases.

| Model | main quality | round1 quality | main fact errors | round1 fact errors |
|---|---|---|---|---|
| Ling 3.0 Flash (English first) | 66.7 | 72.2 | 44.8% | 17.9% |
| DeepSeek v4.1 Flash (English final fallback) | 72.7 | 79.6 | 39.7% | 5.2% |
| Gemini 3.8 Flash (reference, not in the app) | – | 80.8 | – | 19.0% |

**Tibetan (provisional, 15 cases, DeepSeek v4.1 Flash 1017, the first model of the Tibetan chain).** Judged twice in separate studies; the cases and the judging are not checked by a native speaker (section 9).

| Study | Prompt | Quality | Meaning | Tone fit | Variety | Fact errors | Input tokens |
|---|---|---|---|---|---|---|---|
| 1 (`tone-quality-2026-11-20`) | main | 63.7 | 70.5 | 66.7 | 51.7 | 48.9% | 582 |
| 1 | round1 | 67.8 | 87.1 | 63.0 | 53.7 | 20.0% | 2,251 |
| 3 (`tone-quality-2026-11-20-bo`) | main | 64.0 | 73.0 | 66.0 | 49.7 | 37.8% | 582 |
| 3 | round1 | 60.9 | 78.0 | 59.7 | 43.3 | 24.4% | 2,251 |
| 3 | **compact** | **63.7** | **89.3** | 59.3 | 38.0 | **4.4%** | 705 |

On Tibetan, compact is **level with main on overall quality**. It keeps the facts far better (fact errors 37.8% → 4.4% of rewrites) but moves the tone less (tone fit 66 → 59) and its three variations are closer together. The two garbled Tibetan answers in study 3 both came from round1, none from compact. Round1 scored 67.8 in study 1 and 60.9 in study 3: on 15 cases, run-to-run noise is several points, so no Tibetan difference here is firm. The Tibetan tone definitions now say what each tone means in Tibetan (honorifics for formal, literary register for academic) but have no Tibetan examples; adding reviewed examples is the obvious next step for Tibetan tone fit.

### 6.3 What did not work (kept for the record)

- **Round 2: making the tone "more obvious"** (hard length targets, "a variation with no joke is a failure", a self-check, a reminder line in the user message) **made every model worse**: Ling 72.2 → 69.4, DeepSeek 79.6 → 75.6, Tibetan 67.8 → 56.4 (one Tibetan answer came back garbled). Rejected; its prompt is kept in `results/tone-quality-2026-11-20-round2/prompt-round2.txt`.
- **A reminder placed after the user's text** broke Ling's JSON (a missing `]`) in 2–5% of replies. Placed before the text it did not.
- **Saying "write exactly 3 variations" again** did not stop Ling from sometimes returning one; it did bring format failures back. Ling returns fewer than 3 variations in about 1% of calls with any prompt (main included). The app accepts 1–3 (`toneOutputSchema`), so the user sees fewer options rather than an error.
- **One long prompt for all tones** (round1) cost 4× the tokens of compact for lower quality on Ling. Sending only the requested tone is both cheaper and better.

### 6.4 The `friendly` tone (added after PR #250)

PR #250 recommended adding `friendly`; it is now in the API and in every client: backend (schema, types, saved default Rewrite style, Swagger, English, Tibetan and generic prompt files), web, browser extension, desktop (TypeScript and Rust), Android and iOS. Android and iOS show Improve plus 8 tones as a 3 × 3 grid. The Tibetan label is མཛའ་མཐུན། and has not been reviewed by a native speaker.

**Measured** on 14 new English inputs (chat, email, notice, essay, list, mixed-script), each rewritten as `friendly` and, as a yardstick, as `standard`, with the shipped prompt, blind-judged like everything above (`results/tone-quality-2026-11-23-friendly` for Ling, `…-friendly-deepseek` for DeepSeek v4.1 Flash):

| Model · tone | Quality | Meaning | Tone fit | Naturalness | Variety | Rewrites with a fact error |
|---|---|---|---|---|---|---|
| Ling · friendly | 73.5 | 93.2 | 57.9 | 82.9 | 60.0 | 5 of 42 |
| Ling · standard | 82.2 | 94.8 | 89.7 | 89.2 | 55.0 | 2 of 42 |
| DeepSeek · friendly | 69.8 | 78.7 | 58.6 | 81.8 | 60.0 | 11 of 42 |
| DeepSeek · standard | 82.7 | 98.6 | 88.0 | 91.7 | 52.5 | 1 of 42 |

How to read it: friendly **keeps the meaning on Ling (93.2) and reads naturally (82.9)**, but the warmth is **mild**: tone fit is about 58 on both models, in the same range as `longer` and `funny` on Ling (section 6.1) and below formal, simple, academic and standard. The judge's most common note is "barely warmer than neutral". DeepSeek also **loosens requirements more**: "need" becomes "could use", a requirement turns into "try to", and some rewrites add an invitation or advice the writer did not give (11 of 42 rewrites).

**One tuning attempt did not help.** A stronger definition (warm even in the lightest version, never soften a requirement) was judged blind side by side with the shipped one on the same 14 inputs (`results/tone-quality-2026-11-23-friendly-v2`): quality 74.8 vs 74.6, tone fit 62.3 vs 61.8, fact errors 5 vs 4 of 42. That is noise, so the shorter original wording ships. Because two models and a stronger prompt all land near 58, the limit looks like the small models rather than the wording; a stronger model for tone (section 8) is the next thing to try.

**Not measured:** Tibetan and other languages for `friendly` (the Tibetan definition has no examples, as for the other tones); human ratings; only 14 inputs per tone, so differences of a few points are noise.

## 7. The Slack message, before and after (Ling, first variation)

Input: "Hmm, I think yeah, we can have those. It's just AI has to sort this, and if any becomes a serious blocker, a human can check the terms and conditions and legal docs. So yeah, I will see. As of now, we have 90+ unreviewed cases, but all these are reviewed by AI(claude + gemini) but didn't get any decent result. All the reasoning tabs/keys have proper explanation, so it is anyway easier for the AI to check next time."

| Tone | main (today) | compact (this PR) |
|---|---|---|
| formal | "It is my understanding that we can accommodate those requests. The AI shall manage the classification process, and if any matter escalates to a serious obstruction, a human specialist can review… Rest assured, all reasoning tabs and keys are accompanied by thorough explanations, thereby rendering subsequent AI reviews more straightforward." (variation 2) | "I believe we can proceed with those. The AI will handle the sorting, and if any case becomes a serious blocker, a human can review the terms and conditions and legal documents. I will look into it. Currently, we have over 90 unreviewed cases. All of these were reviewed by AI (Claude and Gemini), but the results were not satisfactory. The reasoning tabs and keys include proper explanations, which should make it easier for the AI to review them next time." |
| shorter | Three variations that each keep only part of the message: "We can proceed. AI handles the sorting, and humans step in if anything becomes a serious blocker. I'll check on it." / "We have 90+ unreviewed cases. AI reviewed them all without useful results…" | "We can have those. AI handles the sorting, and a human reviews terms and legal docs if anything becomes a blocker. We have 90+ unreviewed cases. AI (Claude + Gemini) reviewed them but got no decent results. The reasoning tabs and keys have proper explanations, which should make it easier for AI to check next time." |
| academic | "Preliminary assessment indicates that these items can be accommodated. The sorting process is delegated to AI, with human oversight reserved for instances where a case becomes a serious blocker… should streamline future AI analysis." | "I think we can have those. The sorting is handled by AI, and if any case becomes a serious blocker, a human can examine the terms and conditions and legal documents. I will see to it. Currently, we have 90 or more unreviewed cases…" (measured, keeps "I"; arguably closer to formal than academic) |
| funny | "So basically, AI is the bouncer at the door… we've got 90+ cases that AI already looked at and just shrugged at." (lively, but drops the "I think", the Claude + Gemini detail and "I will see") | "So, I think we can go ahead with those. AI handles the sorting, and if anything turns into a real headache, a human can step in… The good news is that all the reasoning tabs and keys have proper explanations…" (keeps every fact; only mildly funny, see 6.1) |

All outputs are in `results/*/outputs/` and every judged answer with its reason is in `results/*/judge-work/raw/`.

## 8. Is the model the bottleneck?

Partly, yes. With the same round1 prompt (section 6.2), DeepSeek v4.1 Flash scored 79.6 and Gemini 3.8 Flash 80.8, against Ling's 72.2. The gap is concentrated in exactly the tones the prompt could not fix on Ling: `longer` tone fit 37.7 (Ling), 56.8 (DeepSeek) and 83.7 (Gemini); `funny` 30.2, 62.7 and 80.8.

Cost per 1,000 tone calls, measured with the round1 prompt: Ling about $0.025, DeepSeek v4.1 Flash about $0.10, Gemini 3.8 Flash about $2.50. DeepSeek is already in the chain (final fallback). Trying it first for tone only would likely lift `longer` and `funny` for about $0.08 more per 1,000 calls. That needs the compact prompt judged on DeepSeek first. **The model is not switched in this PR.**

## 9. What was not measured, and limits

- **Tibetan is provisional.** The 15 Tibetan cases were written by an AI and not checked by a native speaker, and the judge is not a native reader (it marks its uncertain calls "unsure"). Per the earlier decision, no Tibetan quality claim stands until a native reviewer checks the cases and a sample of judgments. The Tibetan tone definitions have no Tibetan examples yet for the same reason.
- **The judge is an LLM (Claude), not people.** Judge-to-judge consistency on the same outputs was within 0.2 points, but an LLM judge may share blind spots with LLM writers ([G-Eval](https://arxiv.org/abs/2303.16634)). No human rating was done.
- **Compact was judged on Ling only.** On DeepSeek it was checked only for format (0 failures in 91 calls), not judged.
- **Other languages** (Chinese, Hindi and so on) use the generic language file and were not measured.
- **One run per prompt.** Model sampling varies between runs (temperature 0.1); differences of 1–2 quality points are within noise. The decision rests on larger gaps (compact vs main +7.6; compact vs minimal +5.0).
- **The list of tones**: only `friendly` was added (section 6.4); the other recommendations in section 3 are open.
