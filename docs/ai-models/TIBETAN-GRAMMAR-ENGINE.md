# Tibetan grammar: how corrections are found, described and repaired

**Status:** built and tested on branch `feat/tibetan-word-diff`; **not yet reviewed by a Tibetan speaker** (see section 8). Measured 2026-10-26.
**Audience:** engineers and AI tools (Claude Code, Codex, Gemini) working on the Tibetan grammar path.

> **Cost update (2026-12-09):** measured prices, prompt-cache rates, rules-first and gate pipelines and a shorter
> Tibetan prompt are in [`TIBETAN-COST-ACCURACY.md`](TIBETAN-COST-ACCURACY.md).

## 1. Summary

| Question | Answer |
|---|---|
| Does the model return error positions and explanations? | **No, and it never did on the grammar path.** The model returns only `fixed_text` (and `honorific_register`). Positions, error types and reasons are computed by our code (`backend/src/utils/grammar-diff.ts`, now `backend/src/utils/tibetan/` for Tibetan). The benchmark uses the app's real prompt, so it measured exactly this. |
| What was actually weak? | (1) The Tibetan diff cut words into fragments: **36.5% of the corrections it reported were fragments** (even with a perfect model answer) and every reason was generic ("Removed unnecessary word."). (2) The models miss many Tibetan errors: the best model alone fixed **61 to 68%** of them. |
| What changed? | A Tibetan engine in code: **word-level diff, rule-based reasons**, a **rule safety net** on the model's text, and a **Tibetan-only prompt checklist**. No extra model call, no extra tokens of output. |
| Result (66 reviewed cases, 7 models) | Share of errors fixed went up by **8 to 51 points** and exactly-right answers by **9 to 24 points**. A very cheap model plus the engine beats an expensive model alone (section 4.5). |
| Is asking the model for a list of edits instead of the whole text cheaper? | It saves 60 to 70% of output tokens on most models but **loses 10 to 25 points of accuracy**. Not adopted (section 6). |
| Do we need botok? | **No.** A dictionary segmenter in pure JavaScript agrees with botok at word-span F1 0.995, loads in 10 ms and needs no Python. But word-level highlighting does not need it: the syllable diff is enough. Not shipped (section 7). |
| Rollback | `TIBETAN_RULES_ENABLED=false` and/or `TIBETAN_PROMPT_HINTS_ENABLED=false`. No deploy needed. |

## 2. Where the cost really is

Tibetan costs one token or more per character on every tokenizer, so any output that reprints the text is expensive. Measured on 15 Tibetan cases per model (calibration run, 45 models, 648 calls):

| Model family | Output tokens per Tibetan character |
|---|---|
| Gemini | 0.7 |
| DeepSeek, GPT, Qwen | 1.2 to 1.5 |
| Claude Sonnet, Ling | 2 or more |

The built-in cost estimate (characters / 2.5) was therefore about 2.6 times too low for Tibetan (calibration: $0.85 real against $0.33 estimated). Sending positions or explanations from the model would add to this; we do not.

## 3. What the engine does

All code is in `backend/src/utils/tibetan/`. It is deterministic and calls no model.

| File | Job |
|---|---|
| `syllables.ts` | Tokenizes text into syllables, tsheg (་), shad (།). `finalClass()` finds the letter a syllable ends in, which decides the particle form that must follow. |
| `particles.ts` | Particle agreement rules: genitive, ergative, la-don, concessive, connective, sentence-final and question particles. Returns what is wrong, the right form and a reason. Marks an issue **risky** when the form is also an ordinary word. |
| `word-diff.ts` | Aligns original and corrected text, **widens every edit to whole syllables**, and merges touching edits, so one wrong word is one correction (`ཁོ་ཀྱི` → `ཁོའི`, `རེད` → `རེད།`). |
| `classify.ts` | Names the mistake and gives a plain-English reason (the same sentences the reviewed benchmark data uses). Falls back to generic spelling / grammar. Folds a particle that only changed to agree with the word before it into that word's correction. |
| `honorifics.ts` | Seed list of plain → honorific words (42 pairs, learned from the reviewed benchmark). Used to recognise honorific corrections and, in the prompt, to teach the model. |
| `rule-fixes.ts` | The **safety net**: repairs particle agreement and shad / tsheg mistakes in the model's text. Only the safe tier is applied. |

Wiring: `grammar-diff.ts` sends `language === 'bo'` to `computeTibetanCorrections`; `grammar.service.ts` applies `applyTibetanRuleFixes` to the model's text and adds the prompt checklist for Tibetan only. English is not touched, including its prompt, so the English cache prefix is unchanged.

### Why the rules are split into safe and risky

Some particle forms are also ordinary words: `ཞིང་ཁ` (field), `ལྗོན་ཤིང` (tree), `ཤིན་ཏུ` (very), `བུ་མོ` (girl), `ཡི་གེ` (letter), `འོན་ཀྱང` (however), `གི་མ་རེད` (auxiliary). A rule that rewrote these would damage correct writing. So:

- **Safe tier** (applied automatically): genitive, ergative, la-don, concessive, `ཅིང`, and sentence-final particles other than `མོ བོ`.
- **Risky tier** (`ཞིང` / `ཤིང` connectives, `མོ བོ བམ མམ`): never applied. They are still used to *describe* a change the model made.

## 4. Measurements

All numbers below are reproducible with the scripts in `benchmark/research/tibetan-engine/` (section 10).

### 4.1 Word-level indexing with a perfect model answer (`expected` as the answer)

667 reviewed grammar cases with errors, 1,995 errors.

| | Old diff | New engine |
|---|---|---|
| Corrections that cut a word in half | **36.5%** | **0%** |
| Corrections per gold error | 1.14 | 1.01 |
| Right kind of mistake named (precision / recall) | not measured (generic labels) | **97.1% / 98.2%** |

The right-kind-of-mistake figure is **in-sample** for honorific words (the 42-pair list came from this data). Particle, tsheg and shad rules were written from Tibetan grammar and not tuned per case.

### 4.2 Rules alone, and rules on top of the model

66 reviewed cases (15 short, 30 medium, 15 long, 6 already correct). Each cell is **exact fix % / errors fixed % / precision %**.

| Model | Model alone | Model + rules | With prompt checklist + rules |
|---|---|---|---|
| *No model, rules only* | 9 / 0 / 44 (input unchanged) | **29 / 54 / 85** | |
| gemini-2.5-flash-lite (production)* | 31 / 57 / 79 | 41 / 71 / 86 | 40 / 71 / 90 |
| deepseek-v4.1-flash | 38 / 61 / 81 | 52 / 77 / 88 | **56 / 86 / 94** |
| gpt-5.4-mini | 38 / 68 / 82 | 49 / 76 / 84 | 55 / 83 / 91 |
| qwen3.7-flash | 24 / 50 / 69 | 38 / 70 / 84 | 39 / 73 / 88 |
| ling-3.0-flash | 9 / 10 / 45 | 33 / 61 / 83 | 33 / 64 / 83 |
| claude-haiku-5-5 | 20 / 33 / 55 | 39 / 74 / 86 | not run |
| claude-sonnet-5-5 | 30 / 64 / 77 | 39 / 78 / 85 | not run |

\* Gemini rows are noisy: 8 to 20% of its calls in this run failed with "exceeded your current quota" (the run used 24 parallel requests). Failed calls are scored as failures.

**Reading:** rules alone are as good as the production model on finding errors (54% against 57%). On top of every model they help, and they turn Ling from unusable into usable.

### 4.3 What the rules still do not fix (after model + rules, no prompt checklist)

| Mistake type | Share of gold errors | Fixed after model + rules |
|---|---|---|
| Particle agreement (genitive, ergative, la-don, concessive, final) | 57% | 86 to 100% |
| Missing tsheg inside a word | 12% | 24 to 92% (depends on the model) |
| Shad (sentence end) | 6% | 64 to 83% |
| Honorific word | 11% | **0 to 40%** |
| Missing ergative on the doer | 9.5% | **0 to 50%** |
| Lexical spelling | 4% | 0 to 67% |

Honorifics and the missing ergative need meaning, so they stay with the model. That is what the prompt checklist is for (4.4).

### 4.4 Prompt checklist

Same 66 cases, five models, rules applied on top. A generic checklist (no word list) changed little. **Adding the honorific word list** (learned only from cases *outside* the test sample) changed honorific fixes from about 0% to about 60% for DeepSeek, GPT and Gemini:

| Model | Honorific fixed, plain prompt | Honorific fixed, with word list |
|---|---|---|
| deepseek-v4.1-flash | 0% | 62% |
| gpt-5.4-mini | 0% | 63% |
| gemini-2.5-flash-lite | 8% | 58% |

The prompt grows by about 950 input tokens, which costs $0.02 more per 1,000 requests on DeepSeek ($0.20 to $0.22) and $0.95 more on GPT-5.4-mini ($2.69 to $3.64). It is added for Tibetan only.

### 4.5 Cost per 1,000 requests (measured, 66 cases)

| Setup | Cost | Exact fix | Errors fixed |
|---|---|---|---|
| claude-sonnet-5-5 alone | $18.26 | 30% | 64% |
| claude-sonnet-5-5 + rules | $18.26 | 39% | 78% |
| gpt-5.4-mini + checklist + rules | $3.64 | 55% | 83% |
| **deepseek-v4.1-flash + checklist + rules** | **$0.22** | **56%** | **86%** |
| gemini-2.5-flash-lite + rules (today + safety net) | $0.15 | 41% | 71% |
| ling-3.0-flash + rules | $0.06 | 33% | 61% |

Spending more on the model did not buy accuracy here. The cheap model with our own checks and prompt did better than the expensive one.

### 4.6 End to end against the reviewer's ground truth (web and Android included)

`backend/tests/eval/tibetan-ground-truth.test.ts` runs every reviewed case through the real grammar service with the model answering the ground-truth fix, then applies the suggestions exactly the way the web app and the Android app do. The Android app's own code is tested on the same answers in `Android/.../TibetanGroundTruthTest.kt` (fixture `tibetan-ground-truth.json.gz`, written by the backend test with `GT_DUMP`). Reviewed file, 734 cases:

| Check | Result |
|---|---|
| Detected as Tibetan with `language: auto` (what Android sends) | 734 / 734 |
| Rules leave the ground truth unchanged | 734 / 734 |
| Web (apply one by one, any order) gives the ground truth | 734 / 734 |
| Android (Accept all, one by one, last first, preview) gives the ground truth | 734 / 734 |
| One correction per gold error | 99.4% (the rest are gold errors that overlap each other) |
| ...with the same change (wrong → right) | 97.4% |
| ...and the same kind of mistake | 97.9% |
| Gold errors missed / corrections with no gold error | 0 / 0 |

Bugs this test found and fixed: rules changed correct text in 21 cases (words that look like particles: `ཆག་ཡང` discount, `རུ་ཁག` team, `ཡི་ཙི`, `ཡང་པོ`, `སུ` who, and the tsheg kept after `ངོ` before a shad); a diff slide moved a deletion in one text only, so applying a suggestion left a doubled tsheg in 55 cases; inserted honorific words were attached to the wrong neighbour; a multi-syllable honorific was shown as two corrections.

**Live, with the real model** (Gemini 2.5 Flash-Lite, today's Tibetan model), 30 reviewed cases of up to 300 characters through `POST /v1/try/grammar`:

| | Exactly right | Errors fixed | Extra edits per text |
|---|---|---|---|
| Rules and checklist off | 9 / 30 | 53% | 0.43 |
| On | **18 / 30** | **83%** | **0.10** |

Script: `benchmark/research/tibetan-engine/live-check.mjs`. The web free-try widget now shows the reason under each suggestion (it already received it, but did not show it).

## 5. Natural text: how often do the rules flag correct writing?

The benchmark data is synthetic. To check the false-positive risk on real writing, the safe-tier rules were run over the 284 natural Tibetan texts in `translation/bo-en` (reviewed by a native speaker):

| Rule set | Texts flagged (of 284) |
|---|---|
| All rules | 37 (13%) |
| **Safe tier only (what ships)** | **10 (3.5%)**; half are concessive `ཀྱང` after ན / ར, which the reviewed grammar data also treats as an error |
| Safe tier + dictionary exceptions (not shipped) | 5 (1.8%) |

Every flag comes with a reason, so a user can see why a correction was suggested.

## 6. Why not ask the model for a list of edits?

Prompt: return only `[{"wrong": "...", "right": "..."}]`; our code applies the edits. Same 66 cases.

| Model | Whole text: exact / fixed / out tokens | Edit list: exact / fixed / out tokens |
|---|---|---|
| deepseek-v4.1-flash | 38 / 61 / 357 | **15 / 43 / 101** |
| gpt-5.4-mini | 35 / 68 / 451 | **26 / 60 / 132** |
| qwen3.7-flash | 24 / 50 / 438 | **12 / 26 / 164** |
| claude-sonnet-5-5 | 29 / 64 / 1,612 | 24 / 66 / 1,329 |

Cheap models cannot locate a mistake as an exact quoted span as reliably as they can rewrite the sentence. Only Sonnet held its accuracy, and it saved only 18% of tokens. **Not adopted.** If output cost becomes the main problem, the better lever is a shorter prompt and prompt caching, not a different output format.

## 7. Word segmenter: botok, or our own?

Research by a separate agent (files in `benchmark/research/segmenter/`):

| | Own JS segmenter | botok (Python) | botok-js (port) |
|---|---|---|---|
| Speed (ms per 1,000 characters) | 0.4 | 37 | 4.9 |
| Memory | +3 MB heap | 230 to 245 MB | 340 MB |
| Dictionary | 156 KB gzip (31.8k words) | 13 MB | built from the same data |
| Agreement with botok (word-span F1) | **0.995** | reference | 1.0000 |

- **Not needed for what we built.** Changed tokens per error: 1.11 for syllables, 1.16 for words. A word segmenter does not locate errors better than the syllable diff; it only lets us name the whole word.
- **Licence caveat:** botok's code is Apache-2.0, but its dictionary data has no licence file. It says "public domain unless indicated otherwise" and builds on a 1985 copyrighted dictionary word list ("the bare list of words" is claimed not to be copyrightable). Get a legal opinion before shipping the dictionary. For that reason the dictionary files are **not committed** (`benchmark/research/segmenter/.gitignore`).
- **No JS segmenter exists on npm** (only syllable tools). botok-js exists on GitHub (Apache-2.0, `private`, one author).

## 8. What this does not prove (read before trusting the numbers)

1. **Synthetic data.** 57% of the planted errors are particle-agreement mistakes, which rules fix by design. Real users' mistakes will be spread differently, so expect smaller gains from the rules on real text. The false-positive check on natural text (section 5) is the more important number.
2. **Small sample.** 66 cases, one run per model. Differences of a few points are noise. The large gaps (rules, checklist) are not.
3. **Honorific word list is a seed**, learned from the benchmark; its pairs recur in this synthetic data more than they would in real text. Treat the checklist gain as an upper estimate until a reviewer extends and checks the list.
4. **Gemini rate limits.** Gemini returned "exceeded your current quota" on 8 to 20% of calls at 24 parallel requests. Not a quality problem, but worth watching in production (it is the Tibetan model today).
5. **No Tibetan speaker has reviewed the rules or explanations yet.** The rule tables match the reviewed benchmark data, which a Tibetan reviewer checked, but the explanations shown to users are our English wording.

## 9. Operating it

| Setting | Meaning |
|---|---|
| `TIBETAN_RULES_ENABLED` (default `true`) | `false`: the model's text is returned unchanged (the new word-level diff and reasons still apply). |
| `TIBETAN_PROMPT_HINTS_ENABLED` (default `true`) | `false`: Tibetan uses the old prompt. |
| `AI_TIBETAN_CHAIN_ENABLED` (default `true`) | `false`: Tibetan grammar, tone, humanize and translation go back to Gemini 2.5 Flash-Lite alone (section 9.1). Also off when `OPENROUTER_API_KEY` is missing. |

### 9.1 Which model answers Tibetan requests

Decided 2026-10-27 from the full Tibetan benchmark (`benchmark/results/tib-2026-10-27/`, 44 models, 734 reviewed grammar cases, judged). Same models for free and premium users. Defined in `TIBETAN_MODEL_CHAIN` (`backend/src/config/models.ts`), routed in `backend/src/config/model-routing.ts`.

| Step | Model | Attempts | Combined | Fully correct with rules | $ per 1,000 checks | Median s | Why here |
|---|---|---|---|---|---|---|---|
| 1 | `deepseek/deepseek-v4.1-flash-1017` | 1 | 82.6 | 61.7% | 0.16 | 0.73 | Best value: 0.6 points below the top model (GLM-5.2, $3.06) at about one twentieth of its price, and the highest share of fully correct texts of all 44 models. |
| 2 | `deepseek/deepseek-v4.1-flash` | 1 | 80.1 | 58.0% | 0.23 | 0.71 | Same family and speed, more hosts; covers a host or model outage of step 1. |
| 3 | `tencent/hy3` | 1 | 76.4 | 44.6% | 0.24 | 1.50 | Different maker and host, so it survives a DeepSeek-wide problem; 0 failures on grammar. |
| 4 | `gemini-2.5-flash-lite` | 1 | 74.5 | 39.5% | 0.23 | 1.81 | The previous default, on Google instead of OpenRouter: answers when OpenRouter itself is down or out of credit. Skipped when `GEMINI_API_KEY` is missing. |

The old default (step 4 alone) fixed 39.5% of texts completely; step 1 fixes 61.7% at about 30% lower cost and in less than half the time. A reply that is not valid grammar JSON counts as a failed attempt, so the next model answers. The whole chain shares one deadline, as for English (`docs/ai-models/ENGLISH-MODEL-ROUTING.md`, section 3).

**Tone, humanize and translation use the same chain** (2026-10-27), so every Tibetan request starts on DeepSeek:

| Task | Evidence |
|---|---|
| Grammar | The table above. |
| Translation (Tibetan source text) | Benchmarked Tibetan to English: DeepSeek 1017 91.3, Gemini 91.4, at $0.07 against $0.13 per 1,000. Same quality at about half the price. English source text (for example English to Tibetan) keeps Gemini: not benchmarked. |
| Tone, humanize | Not benchmarked in Tibetan. They share the chain for cost and so one set of models serves Tibetan; Gemini stays as the last step. Benchmark them before tuning further. |

A live check (2026-10-27, real OpenRouter) had all four tasks answered by `deepseek-v4.1-flash-1017` on the first attempt.

Tests: `backend/tests/unit/tibetan-corrections.test.ts` (word-level spans, reasons, and a regression guard against the reviewed benchmark data: at least 93% precision and recall, no fragment), `backend/tests/unit/tibetan-rules.test.ts` (rules, false-positive list, service wiring, prompt checklist, kill switches).

## 10. Reproducing the numbers

From `benchmark/research/tibetan-engine/` (needs the API keys in `backend/.env`; the full test cost about $3):

```bash
node eval-diff.mjs                  # 4.1: indexing and classification against the reviewed data
node eval-detect.mjs nolex          # particle rules: recall and false positives
node format-test.mjs --out run1     # 4.2 / 6: whole text vs edit list, 7 models, 66 cases
node format-test.mjs --models "gemini-2.5-flash-lite,deepseek/deepseek-v4.1-flash,qwen/qwen3.7-flash,inclusionai/ling-3.0-flash,gpt-5.4-mini" --formats checklist,checklist_lex --out run2   # 4.4
node eval-hybrid.mjs results/run1.jsonl fixed_text   # 4.2: model alone vs model + rules
node recall-by-type.mjs results/run1.jsonl fixed_text # 4.3
node real-text-check.mjs path/to/bo-en.jsonl nolex    # 5: false positives on natural text
```

Raw model answers are in `results/run1.jsonl` and `results/run2.jsonl`. The `.mjs` files here are the research prototype; **the TypeScript in `backend/src/utils/tibetan/` is the source of truth**.

## 11. Next steps

1. A Tibetan reviewer checks the rules, the explanations and the honorific list, and extends the list from real texts.
2. Re-run the Tibetan benchmark with three columns per model: model alone, model + rules, model + prompt checklist + rules. The benchmark's prompt loader (`benchmark/scripts/lib/prompts.mjs`) now includes the Tibetan checklist.
3. Restore missing tsheg with a dictionary (about 12% of errors; models already fix 24 to 96%). Needs the dictionary licence decision in section 7.
4. Missing ergative and honorific choice need meaning; compare models on those two types specifically before picking the Tibetan model.
5. ~~Decide the Tibetan model for production.~~ Done (section 9.1): all Tibetan tasks use the DeepSeek chain. Tibetan tone and humanize still need their own benchmark.
6. Monlam AI's Tibetan models (`benchmark/results/monlam-grammar-2026-11-06/`). Melong 2.5, all 734 grammar cases: combined 83.3, first of 42 by 0.1 point (a five-way tie with glm-5.2, gemini-3.8-flash, gemini-3.5-flash-lite and DeepSeek v4.1 flash 1017 at 82.6). It fixes more errors than DeepSeek but changes 43% of correct texts (DeepSeek 6%), costs about 3.5 times as much and is about 7 times slower. Melong 2.8 is incomplete (413 of 734, free allowance used up until 2026-12-01): first of 43 on those cases (87.9 vs DeepSeek 84.7), at about 13 times DeepSeek's cost. No production change; re-check Melong 2.8 when it can finish.
7. The next rules (tense and verb forms, wrong ergative, missing la-don, word order, honorific agreement, syllable spelling) are researched and ranked in [TIBETAN-GRAMMAR-RULES.md](TIBETAN-GRAMMAR-RULES.md), with the build order and the questions for the Tibetan reviewer.
