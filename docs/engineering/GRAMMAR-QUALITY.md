# English grammar check: better prompt, and a new Grammar + clarity mode

**Status:** backend done (this PR); clients get the Grammar / Grammar + clarity switch in a follow-up PR.
**Date:** 2026-11-25. **Applies to:** `POST /v1/grammar/check` and `/v1/grammar/check-v2`, English text.
**Decided by the owner:** two modes; **clarity is Premium only**, free users get the grammar fix; grammar
stays the default; clarity is English only for now; no model switch; the shortest prompt that scores best wins.
**Next:** the same work for the Tibetan grammar prompt (shorter, measured).

## 1. What changed

| | Before | Now |
|---|---|---|
| English grammar prompt | One shared Tibetan-first prompt; English got one line ("Check subject-verb agreement, spelling, and punctuation") | Its own short English prompt (`grammar.prompt.en.ts`): fix every error with the smallest edit, a list of error kinds, keep everything else |
| Clarity | Not offered | `mode: "clarity"` (Premium): fix errors, then make the text clearer with the lightest edits that work, never changing facts, hedges or voice |
| Tibetan and other languages | Shared prompt | Unchanged (clarity falls back to the grammar check) |
| English output | `fixed_text` + `honorific_register` | `fixed_text` only (the register is a Tibetan field; it defaults to `unknown`) |

API: optional `mode` (`grammar` default, `clarity`). Any body with a mode other than `grammar` gets 403
`PREMIUM_REQUIRED` for non-Premium users **before** validation (like `selection`). The response gains `mode`
(the mode that really ran) and, in clarity mode only, corrections with `error_type: "clarity"`
(`summary.byType.clarity`). Old clients send no mode and get exactly the grammar check. The LanguageTool
shortcut (off by default) is skipped in clarity mode. The cache key holds the mode and the prompt.

## 2. Research: how experts improve grammar correction with AI

- **LLMs over-correct.** Large models score well on fluency test sets (JFLEG) but poorly on minimal-edit ones
  (BEA-2019, CoNLL-2014), because they rewrite text nobody asked them to change
  ([Fang et al. 2023](https://arxiv.org/abs/2304.01746); [Davis et al. 2024](https://arxiv.org/abs/2401.07702)).
  Explicit minimal-edit instructions help (Loem et al. 2023; [Larger Context Window, Fewer Overcorrections, 2026](https://arxiv.org/abs/2609.10810)).
  → The grammar prompt says "smallest edit for each", "a correct style choice is not an error".
- **Grammar fixing and clarity editing are different tasks** with different test sets and scores (minimal edit
  vs. fluency). Task-specific instructions beat one general "improve this" instruction: Grammarly's CoEdIT
  trains "fix grammar", "make clearer" and "make coherent" separately
  ([Raheja et al., EMNLP 2023](https://arxiv.org/abs/2305.09857)). → Two prompts, one per mode.
- **Products split correctness from clarity.** Grammarly shows correctness (spelling, grammar, punctuation)
  apart from clarity (conciseness, wordiness, passive voice, hard-to-read sentences, full-sentence rewrites)
  ([Grammarly](https://www.grammarly.com/blog/product/better-writing-with-grammarly/)). → Clarity edits get
  their own type (`clarity`) so a user can tell a fix from a suggestion.
- **Plain-language guidance** (the clarity rules): cut filler ("in order to" → "to", "due to the fact that" →
  "because"), untangle long sentences, prefer active voice and plain, specific words, make unclear references
  clear; never add content.
- **Score with F0.5**, the field's standard: precision counts twice as much as recall, because a wrong edit
  annoys a writer more than a missed one. A single reference answer undercounts valid alternative fixes, so a
  blind judge decides where systems disagree ([Omelianchuk et al., BEA 2024](https://arxiv.org/abs/2404.14914)
  also used an LLM to rank edits).

## 3. Method

- **Grammar mode:** the existing 354-case English grammar set (`benchmark/data/grammar/en.jsonl`: 935 listed
  errors, 32 error-free texts), scored by code (F0.5, precision, strict and lenient recall, exact match, clean
  texts changed, minimal edit). Then a **blind judge** on the 105 cases where the three best prompts' answers
  differ on DeepSeek: errors fixed, wrong or needless edits, fully right.
- **Clarity mode:** a new set of **62 English texts** (`benchmark/data/grammar-clarity/en.jsonl`, written for
  this benchmark, no user text): wordy, tangled, passive, vague, errors, **10 clear texts that must stay as they
  are**, dense facts, casual chat, technical text with code, lists, mixed script. Blind judge per RUBRICS §1b:
  errors fixed, clarity, meaning kept, voice kept (average = quality), plus needless changes and facts changed.
- **Models:** the English chain's models: **Ling 3.0 Flash** (first) and **DeepSeek v4 Flash** (second). See §7
  for what answers production today. Temperature 0.1 as the app.
- **Judges:** Claude (Sonnet) agents with the rubric, answers under shuffled labels, model and prompt hidden.
  c2 was judged twice on fresh outputs by different judges: 93.9 / 94.8 (DeepSeek), 94.1 / 94.3 (Ling), so
  differences of about 1 point are noise.
- Script: `benchmark/scripts/grammar-quality.mjs`; candidate prompts: `benchmark/research/grammar-prompts/`;
  raw outputs, judgments and reports: `benchmark/results/grammar-quality-2026-11-25*`.

## 4. Results: grammar mode

Code scores on all 354 cases (each cell: DeepSeek v4 Flash / Ling 3.0 Flash).

| Prompt | Chars | F0.5 | Recall (lenient) | Exact | Clean texts changed | Input tokens | Output tokens |
|---|---|---|---|---|---|---|---|
| main (today) | 1,589 | 96.0 / 95.6 | 92.4 / 91.5 | 59.9 / 55.6 | 15.6% / 9.4% | 532 / 632 | 96 / 98 |
| g1 minimal | 647 | 94.9 / 94.7 | 85.0 / 85.9 | 59.6 / 54.3 | 12.5% / 6.3% | 227 / 253 | 83 / 83 |
| g2 + error kinds | 888 | 95.8 / 95.4 | 87.0 / 89.7 | 62.1 / 57.5 | 6.3% / 12.5% | 289 / 316 | 83 / 83 |
| g3 + examples | 1,145 | 95.2 / 95.4 | 84.9 / 91.2 | 60.6 / 57.8 | 6.3% / 12.5% | 351 / 382 | 83 / 84 |
| **g4 + run-ons (shipped)** | **921** | **96.0 / 95.7** | 88.5 / 90.8 | **62.4 / 56.8** | **9.4% / 9.4%** | **298 / 325** | **83 / 84** |
| g5 shortest | 504 | 95.7 / 95.3 | 87.6 / 89.8 | 61.5 / 55.6 | 3.1% / 6.3% | 188 / 209 | 83 / 83 |
| g6 + splice/pronoun rule | 1,108 | 96.0 / 95.2 | 90.6 / 91.8 | 64.0 / 56.8 | 12.5% / **21.9%** | 350 / 377 | 83 / 84 |

Blind judge, 105 cases where main, g4 and g5 differ (DeepSeek):

| Prompt | Errors fixed | Answers with a wrong or needless edit | Answers fully right |
|---|---|---|---|
| main (today) | **91.9** | 53.3% | 34.3% |
| **g4 (shipped)** | 84.3 | **9.5%** | **48.6%** |
| g5 | 82.6 | **9.5%** | **48.6%** |

**Reading:** on the 249 texts where all prompts agree nothing changes. Where they differ, today's prompt fixes
more but makes a wrong or needless edit in **half** its answers (an optional comma added, "two times" →
"twice", rewording); g4 is right more often (49% vs 34%) and changes correct text far less. That matches the
research: precision first. g4 beats g5 slightly on every measure (judge +1.7, F0.5, exact, lenient recall) for
~110 more input tokens, so g4 ships. **Cost:** input tokens −44% / −49%, output −14%; on Ling about
$0.009 vs $0.013 per 1,000 checks.

**What g4 still misses** (judge notes): some comma splices ("…this morning, everything is working now…"),
pronoun case ("Me and Dolma are…"). g6 targeted both: DeepSeek improved a little, but Ling then changed 22% of
the correct texts, so it was not shipped.

Examples (DeepSeek):

| Input | main (today) | g4 |
|---|---|---|
| Although the exam was difficult most students passed and the teacher was proud of them. | …difficult, most students passed**,** and the teacher… (needless comma) | …difficult, most students passed and the teacher… |
| I have been to Nepal two times, and every time I enjoyed very much. | …Nepal **twice**, and every time I enjoyed it… (style change) | …Nepal two times, and every time I enjoyed it… |

## 5. Results: Grammar + clarity mode

Blind judge, 62 clarity texts (DeepSeek / Ling). "Grammar only" is today's prompt on the same texts.

| Prompt | Chars | Quality | Errors fixed | Clarity | Meaning | Voice | Facts changed | Clear texts kept (clarity score) |
|---|---|---|---|---|---|---|---|---|
| grammar only (today) | 1,589 | 87.1 / 86.9 | 96.8 / 97.2 | 53.3 / 51.5 | 99.6 / 99.7 | 98.6 / 99.3 | 0% / 0% | 98.5 / 100 |
| c1 short | 972 | 95.2 / 92.8 | 99.8 / 99.4 | 86.9 / 88.1 | 96.6 / 89.5 | 97.6 / 94.3 | 3.2% / 14.5% | 93 / 93.5 |
| **c2 light (shipped)** | **1,072** | **93.9 / 94.1** | 99.8 / 99.5 | 79.6 / 89.2 | **97.7 / 92.2** | **98.4 / 95.6** | **1.6% / 11.3%** | **94 / 95** |
| c3 minimal | 428 | 93.9 / 92.2 | 99.7 / 99.5 | 87.7 / 86.5 | 93.9 / 90.2 | 94.4 / 92.6 | 9.7% / 9.7% | 86 / 93.5 |
| c2, second run | | 94.8 / 94.3 | 100 / 99.6 | 80.6 / 86.9 | 99.4 / 94.3 | 99.2 / 96.3 | 0% / 6.5% | 100 / 96.5 |
| c4 = c2 + keep hedges and who-does-what | 1,285 | 94.1 / 94.0 | 99.7 / 99.7 | 79.4 / 85.9 | 98.8 / 93.8 | 98.6 / 96.5 | 0% / 8.1% | 97 / 97 |

**Reading:** clarity mode lifts quality from about 87 to about 94, mostly from clarity (52 → 80-89), while
still fixing every error (c2 also removes 94-98% of the errors on the 354 grammar texts, lenient count). c2 is the safest:
fewest facts changed and the clear texts left alone. c1 is more decisive on DeepSeek but changes facts on Ling
(14.5%); c3 is shortest but changes facts on both and rewrites clear texts. c4's extra rules did not help.

**Honest limits:**
- **On Ling, about 1 clarity answer in 10 changes a detail** (6.5-11.3% over two runs): a dropped hedge
  ("should", "maybe", "in certain cases"), a dropped actor ("by the organizers"), once an invented "control
  group". On DeepSeek it is 0-1.6%. Once Ling answers again (§7), consider running clarity on DeepSeek.
- **Casual chat on Ling** scores lower (about 80): it formalises ("omg… sooo good" → "The concert last night
  was great"). DeepSeek keeps the voice (about 95).
- **DeepSeek is light-handed** on tangled sentences (clarity 64 vs Ling 88).
- The edit labels in clarity mode are a heuristic on the diff: a different wording or several cut words show as
  `clarity`; spelling, punctuation, capitals and single words keep their own type.

Examples:

| Input | Grammar only (today) | Grammar + clarity (c2, Ling) |
|---|---|---|
| I am writing this email in order to let you know that at this point in time we are not in a position to be able to process your refund request due to the fact that the item was returned after the 30-day period. | I am writing this email to let you know that at this time we are not able to process your refund request because… | We cannot process your refund because the item was returned after the 30-day period. |
| If you did not receive the code and you have checked your spam folder and it is still not there after ten minutes then you should click resend but only once because clicking more than once locks the account for an hour. | (commas added only) | If you did not receive the code and have checked your spam folder but it is still not there after ten minutes, click Resend once. Clicking more than once locks the account for an hour. |
| We moved the launch to April because the payment provider needs two more weeks of testing. Nothing else in the plan changes. | unchanged | unchanged |

## 6. What did not work

- **More words in the prompt.** Examples (g3) and extra rules (g6, c4) did not beat the plainer versions.
- **The shortest prompts** (g1, c3) lose recall or start changing facts and clear texts.
- **Trusting code scores alone.** Today's prompt and g4 tie on F0.5 (96.0); only the blind judge on the
  disagreements showed that today's prompt buys its recall with needless edits.

## 7. Found on the way: production English is not on these models right now

- **Ling's host is gone.** On 2026-11-25 OpenRouter no longer lists Novita for `inclusionai/ling-3.0-flash` (only
  `antdigital/fp8` and `deepinfra/fp4`), and the app pins Novita. Fix: PR #278 (pin Ant Digital fp8).
- **Every OpenRouter call has failed since 2026-11-05** with "401 not an OpenRouter API key": `@langchain/openai` 0.6
  ignores the `openAIApiKey` option the provider used. So English (and Tibetan) requests end on **Gemini**, the
  chain's last resort. Fix: PR #277.

Until both ship, production English answers come from Gemini, which this benchmark did not measure. The
benchmark calls OpenRouter directly, so its Ling and DeepSeek numbers are what the app gets once #277 and #278
are deployed.

## 8. Not measured

- Tibetan and other languages (unchanged prompt; clarity is English only). Tibetan prompt work is next.
- Human ratings: the judge is an LLM; the clarity set is AI-written and unreviewed.
- DeepSeek v4.1 Flash (the chain's last model) and the LanguageTool path (off by default).
- One or two runs per prompt: differences of about 1 point are noise.
