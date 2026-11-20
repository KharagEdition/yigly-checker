# Rewrite tones: quality findings and the new prompt

Date: 2026-11-20. Scope: `POST /v1/tone/adjust` (tones `formal`, `simple`, `standard`, `longer`, `shorter`, `academic`, `funny`; the apps ask for 3 variations). Prompt: `backend/src/modules/tone/tone.prompt.ts`.

## 1. The problem

The old system prompt gave each tone one line ("formal — Professional and polished") and only `longer` had a rule against invented facts. Nothing told the model to keep facts, keep the writer's voice, match the kind of text, avoid AI-cliché words, or make the three variations differ. On a casual Slack message this produced what the user saw (section 6 has the full example):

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
- **LLM judges** follow a written rubric criterion by criterion ([G-Eval](https://arxiv.org/abs/2303.16634)). G-Eval also warns that LLM judges may favour LLM-written text: our judge is a Claude model and the rewrites come from other models, but the bias cannot be ruled out (section 7).
- **Formality is relative to genre.** Formality judgments vary by genre, and a classifier trained on one genre correlates poorly with human ratings on another ([Pavlick & Tetreault 2016](https://aclanthology.org/Q16-1005/); GYAFC). So "formal" for a chat message must be judged as a formal chat message, not a letter. The new prompt says this directly ("KEEP THE KIND OF TEXT", "IN PROPORTION").
- **AI-cliché vocabulary is measurable.** After ChatGPT, words such as "delves" (28× expected), "underscores", "showcasing", "crucial" and "potential" rose sharply in scientific abstracts ([Kobak et al. 2024](https://arxiv.org/abs/2406.07016)). The prompt names plain replacements; the benchmark counts listed cliché words a rewrite adds.
- **Prompting.** Vendor guides recommend a few relevant, varied examples and saying what to do rather than only what not to do ([Anthropic](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices), [Google](https://aistudio.google.com/docs/prompting-strategies), [OpenAI](https://developers.openai.com/api/docs/guides/prompt-engineering)). Asking for several clearly different candidates in one call raises diversity ([Verbalized Sampling](https://arxiv.org/abs/2510.01171)); Google notes newer Gemini models ignore temperature, so variety has to come from the prompt.

## 3. Recommendation on the tone list (not changed in this PR)

The API and every client depend on the seven tone ids, so this PR does not change them. Recommendation for a later, coordinated change:

1. **Add `friendly`** (warm, casual, still clear). It is the most common tone we are missing: Gmail, Docs, Gboard, Apple, Notion, Wordtune ("casual") and Copilot ("casual") all have it, and it is what people reach for in chat. Today users who want "less stiff" have only `standard` or `funny`.
2. **Keep `academic`, but rename the label to "Academic" with the hint "for essays and reports".** It is rare elsewhere, but Yigly's users include students and scholars, and in Tibetan it maps to a real literary register. It needs the guard-rails in the new prompt more than any other tone (it was the worst baseline tone).
3. **Keep `funny` for now, behind "More" or as the last chip.** No competitor offers it, it is the hardest to do well, and with the new prompt the app's primary model still often writes it without a joke (section 5). It is fun and distinctive; if a slot is needed for `friendly`, `funny` is the one to drop.
4. **Consider `confident`** (Grammarly, Notion) later: direct, no hedging. It conflicts with "keep the writer's certainty", so it would need its own rule.
5. **`standard` could be labelled "Clear" or "Improve"** in the UI, which says what it does; the API id can stay.

## 4. Method

- **Test set** (`benchmark/data/tone-quality/`, written for this PR, no user text): 42 English inputs × 2 tones = 84 cases (12 tone each, 17 formal): chat messages, emails, short essays, lists, notices, a review, a support message and texts full of names, numbers, times, URLs and email addresses. 15 Tibetan cases (2–3 per tone). Each case's `criteria` names the kind of text and lists every fact that must stay. The Tibetan cases were written by an AI and are unreviewed.
- **Runner**: `benchmark/scripts/tone-quality.mjs`, built on the harness's providers, prompt loading and parsing. It asks for **3 variations**, as the apps do, and calls the models the app routes to, on the hosts the app pins: English `inclusionai/ling-3.0-flash` (first in the English chain) and `deepseek/deepseek-v4.1-flash` (final fallback); Tibetan `deepseek/deepseek-v4.1-flash-1017`. `gemini-3.8-flash` ran the new prompt only, as a stronger reference model; Claude Sonnet was planned but the Anthropic key had no credit.
- **Prompt versions**: `baseline` = the prompt on `origin/main`; `new` = this PR.
- **Judging**: blind (labels shuffled per case, prompt and model hidden), one Claude judge agent per chunk of 7 cases, following `RUBRICS.md` §3b. Scores 0–100: **meaning kept**, **tone fit** (proportionate to the kind of text), **naturalness**, **variety** of the 3 rewrites; plus how many of the 3 rewrites add, drop or change a fact. **Quality** = average of the four. Code also measures facts kept verbatim (`must_preserve`), language lock, length ratio and the word-level difference between the variations.
- **Development inputs** (the Slack message and two others) were used while writing the prompt and are not in the test set; the prompt's examples are not test sentences (a unit test checks this).
- Two judged rounds: round 1 with the first version of the new prompt, round 2 (final) after fixing what round 1 showed (section 5.3). Baseline outputs are the same in both rounds.

RESULTS_PLACEHOLDER
