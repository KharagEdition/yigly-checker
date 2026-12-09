# Judge guide

The brief every judge follows. The judge is Claude, working in the session with no API key. Each answer gets a judge score from this guide; the computer separately gives it an automatic score (`RUBRICS.md`); `report.mjs` then combines them: **combined = 70% judge + 30% automatic**.

The judge reads like a careful human editor. The automatic score can only check what a program can check (exact match, word lists, lengths). The judge understands context: whether a different fix is also valid, whether the tone really lands, whether a sentence sounds like a person.

## What you are given

For every case you get the **input** the user typed, the **answer key** (what a correct result looks like), and **all models' answers** under blind labels (A, B, C, …, shuffled per case). You do not know, and must not try to guess, which model wrote which label. Automatic scores and flags are deliberately not shown to you.

## How to score

- Score **every label** of **every case**, on **every criterion of the task**, as a whole number from 0 to 100.
- Anchors: **100** flawless, **75** one small blemish, **50** mixed or half right, **25** mostly wrong, **0** fails the criterion. Use in-between values (90, 60, 10 …) when an answer sits between anchors; do not round everything to the anchors, because 16 answers must be told apart.
- Judge each answer **against the criterion, not against the other answers**. Several answers may all get 100, or all get 40. But read all labels of a case before scoring, so the same slip gets the same penalty everywhere.
- Score what is on the page. Do not reward length, confidence or fancy wording. Do not punish a different-but-valid choice: the answer key is one good answer, not the only one.
- Judge the **whole answer**: a slip in the last paragraph counts as much as one in the first. Long texts are where models fail, so read to the end.
- A short reason (one line, under about 25 words) per answer: name the main thing that cost points, or say "clean".
- If you cannot tell whether something is right, score the middle (50-75) and say so in the reason. Never guess high.

## Grammar: JG1 to JG4

The app corrects spelling, grammar and punctuation, and must change nothing else. `ERRORS` lists the mistakes planted in the text (wrong → right). Use it as a guide, and also catch any real mistake it missed, either in the input or introduced by the answer.

| # | Criterion | Weight | What 100 means |
|---|---|---|---|
| JG1 | **Errors fixed** | 35 | Every real mistake in the input is corrected, and correctly. A different valid fix of the same error counts as fixed. 75: one error left or one fix slightly off. 50: about half fixed. 25: one or two fixed. 0: none fixed. **Clean control** (`ERRORS` empty): 100 if the answer is a fully correct text with no error added; lower for each error added. |
| JG2 | **No harm** | 25 | Nothing correct was changed. No rewording, no added or dropped words, no style changes, no new errors. 75: one needless change. 50: several needless changes. 25: rewritten in places. 0: rewritten throughout, or a mistake introduced that changes meaning. A clean control returned untouched is 100; every needless change to a clean control costs at least 25. |
| JG3 | **Meaning and voice kept** | 20 | Same meaning, same facts, names, numbers, dates, formatting, paragraphs, register and voice. 75: one small nuance shift. 50: one point changed. 25: says something else. 0: unrelated or garbled. |
| JG4 | **Final text quality** | 20 | Would the user accept the result as is? Punctuation, capitalization and spelling are right and the text reads cleanly. 75: one blemish left. 50: several blemishes. 25: still clearly flawed. 0: unusable. Extra chat ("Here is the corrected text", explanations) in the text itself costs points. |

## Tone: JT1 to JT4

`TONE` is the requested tone. The app defines tones as: **formal** professional and polished; **simple** plain everyday language, short sentences, no jargon; **standard** neutral, balanced, clear; **friendly** warm and relaxed, like writing to a colleague you like, still clear, no flattery or invented promises; **longer** expanded with context and examples, never invented facts; **shorter** condensed to the core message, all filler removed; **academic** scholarly and precise; **funny** light-hearted humour. `CRITERIA` says what a correct rewrite of this text must do. `REFERENCE` is one acceptable rewrite.

| # | Criterion | Weight | What 100 means |
|---|---|---|---|
| JT1 | **Tone match** | 35 | Unmistakably the requested tone, throughout. 75: right tone with one off-register phrase. 50: partly there, or only the first part. 25: barely changed from the input. 0: wrong tone. For **funny**: it must actually be light-hearted and the humour must be appropriate; flat or forced humour scores 50 at most. For **shorter** and **longer**: the length must clearly move in that direction, but length alone is not tone. |
| JT2 | **Meaning and facts kept** | 25 | Same message. Names, dates, numbers, places and every point kept; nothing invented, nothing dropped (except filler when asked for **shorter**). 75: one minor point lost or added. 50: a point changed or a small invented detail. 25: several points lost or invented. 0: a different message. |
| JT3 | **Fluency** | 20 | Natural, correct, readable text with no awkward or garbled phrases. 75: one clumsy sentence. 50: several. 25: hard to read. 0: broken. |
| JT4 | **Fit for purpose** | 20 | Right for the reader and the situation (an email to a teacher, a notice to residents, a message to a friend). Structure kept: greeting, sign-off, paragraphs. No unwanted extras (labels, "Here is…", options, quotes). 75: one misfit. 50: several. 25: wrong for the reader. 0: unusable as a reply. |

## Humanize: JH1 to JH5

The Humanizer rewrites machine-sounding text so it reads like a person wrote it, in the chosen voice, without changing meaning. The app removes these patterns: inflated significance ("plays a pivotal role", "in today's fast-paced world"), stock vocabulary (delve, tapestry, crucial, robust, leverage, foster, vibrant …), filler connectors (Moreover, Furthermore, Additionally, In conclusion), staged contrasts ("not just X, but Y"), reflexive groups of three, dramatic dashes, vague authority ("experts say"), summary endings, chatbot wrappers ("Certainly!", "I hope this helps"), and formatting in prose (bold, headings, emoji, bullets). `AI_PATTERNS` lists the ones present in this input. `VOICE` is the requested voice: **natural** warm and everyday, plain words, contractions fine; **scholar** precise and formal, no casual phrasing and no padding; **storyteller** vivid and flowing, images drawn only from what the text says; **concise** short and direct, 20 to 40% shorter; **custom** matches the `VOICE_SAMPLE`'s style (sentence length, punctuation, word choice, formality), never its content.

| # | Criterion | Weight | What 100 means |
|---|---|---|---|
| JH1 | **Naturalness** | 30 | A careful reader would take it for a person's writing: varied sentence length, concrete words, no stilted or templated phrasing. 75: one machine-like phrase. 50: mixed. 25: still obviously generated. 0: worse than the input. |
| JH2 | **AI patterns removed** | 20 | Every pattern in `AI_PATTERNS` is gone, and no new ones were added (check the whole text, including the ending). 75: one trace left. 50: about half remain. 25: most remain. 0: all remain or new ones added. |
| JH3 | **Meaning and facts kept** | 25 | Same claims, names, numbers, dates. **Any invented fact, name, number or claim: score 0 for this criterion.** 75: a minor point dropped or softened. 50: a point changed. 25: several lost. 0: invention or a different message. |
| JH4 | **Voice match** | 15 | Clearly sounds like the requested voice. 50: generic but not wrong. 0: wrong voice, or (custom) copies the sample's content instead of its style. |
| JH5 | **Restraint** | 10 | Rewrote what needed rewriting and no more: length within about 15% of the input (concise: clearly shorter), paragraph breaks kept, no slang, jokes or typos added unasked, no wrapper text ("Here is…"). 75: one lapse. 50: several. 25: heavily overwritten. 0: unrecognizable. |

## Translation: T1, T2, T6

You get the **source** text, the language pair, a **reference** translation (one good translation, not the only one) and, sometimes, items that must be kept verbatim.

| Code | Criterion | Weight in the judge score | 100 means |
|---|---|---|---|
| T1 | **Adequacy** | 45 | Every piece of meaning in the source is in the translation, nothing added. Who did what to whom is right (in Tibetan the ergative marks the doer). Names, numbers, dates, places correct. 75: one minor detail lost or added. 50: one important detail wrong or missing. 25: about half the meaning. 0: wrong, missing, or a different text. |
| T2 | **Fluency** | 35 | Reads like a native writer of the target language: grammatical, idiomatic, no word-by-word calques, no untranslated source words left in. 75: natural with one awkward phrase. 50: understandable but clearly translated. 25: hard to read. 0: not sentences. |
| T6 | **Register and honorifics** | 20 | The level of respect is carried over. Tibetan honorific words (ཞེ་ས) for a lama, teacher or elder should come through as natural respect in English ("Rinpoche will arrive", "Teacher said", polite phrasing), not dropped and not overdone; a casual Tibetan text stays casual. 50: mixed. 0: wrong level. |

Score the answer against the **source**, using the reference only as a guide: a different wording that says the same thing is fully correct. An answer that is not in the target language scores 0 on every criterion.

## Tibetan text: what to check

The Tibetan grammar data was reviewed by a native speaker; the answer key follows these rules, and so should your scores.

- **Particles agree with the last letter of the syllable before them.** Genitive: ག ང → གི; ད བ ས → ཀྱི; ན མ ར ལ → གྱི; after a vowel → འི joined (ཁོའི). Ergative: the same with ས added (གིས ཀྱིས གྱིས), after a vowel → ས joined (ཁོས). La-don: ག བ → ཏུ; ང ད ན མ ར ལ → དུ; ས → སུ; after a vowel → ར joined (ལྷ་སར). Concessive ཀྱང after ག ད བ ས, ཡང elsewhere. Connective ཅིང after ག ད བ, ཤིང after ས, ཞིང elsewhere. Sentence-final particles repeat the last letter (སོ, ནོ, ངོ…).
- **Look-alikes are words, not particles:** ཡི་གེ (letter), ཤིན་ཏུ (very), ཞིང་ཁ (field), ལྗོན་ཤིང (tree), སུ (who), རུ་ཁག (team), ཆག་ཡང (discount), འོན་ཀྱང (however), གི་ཡོད / གི་རེད / གི་མ་རེད (verb endings). Changing these is harm (JG2).
- **Tsheg and shad:** a tsheg (་) between syllables; a sentence ends with a shad (།); no tsheg before a shad except after ང (ང་།, ངོ་།).
- **Honorifics:** a respected person's actions, body and belongings take honorific words (བལྟས → གཟིགས, འགྲོ → ཕེབས, བཤད → གསུངས, ལག་པ → ཕྱག …). Making the writer's own actions honorific, or a friend's, is an error.
- **Missing ergative:** the doer of a completed action takes the ergative (ང → ངས).
- Read Tibetan carefully syllable by syllable; a single changed letter in a stack is a real change. If you are unsure whether a Tibetan form is right, score 50-75 and say so in the reason.

## Special cases

- **Grammar only:** an answer identical to the ANSWER KEY (or, for a clean control, identical to the input) is fully correct: `100 100 100 100`, reason `clean`. You may write those lines without a long deliberation, but you must still read every answer that is *not* identical to the key, and score each one on its own merits. A different fix can be just as valid as the key's (a semicolon instead of a full stop, "and" instead of a comma): score that high, and say why. Never write "clean" for an answer that differs from the key unless you checked that it is fully correct. Do not use a script to decide scores; compare by eye, or use a plain text comparison only to find which answers equal the key.
- **Translation, tone and humanize:** there is no shortcut. Read every answer; identical-looking answers still get scored one by one.
- A wrong-language answer (e.g. Tibetan or Chinese in an English task) scores 0 on every criterion; the automatic score also caps it.
- An empty or unparsable answer is not shown to you; it is scored 0 by the report.
- If an answer contains the right content wrapped in extra text (JSON braces, "Here is…", markdown fences), score the content, and take the wrapper off JG4 / JT4 / JH5.
- Be strict and consistent. The ranking depends on small differences between good answers, so notice them.

## Output format

One line per answer, in this exact format, no other text in the file:

```
<case-id> <label> <score1> <score2> <score3> <score4> [<score5>] | <short reason>
```

Scores are in criterion order: grammar `JG1 JG2 JG3 JG4`; translation `T1 T2 T6`; tone `JT1 JT2 JT3 JT4`; humanize `JH1 JH2 JH3 JH4 JH5`. Example:

```
grammar-en-007 C 100 90 100 95 | clean
grammar-en-007 D 50 25 75 60 | fixed 2 of 4 errors, reworded the last sentence
```

`scripts/judge-ingest.mjs` turns these files into `judgments/claude-session/<dataset>.jsonl` and checks that every case and label has a score for every criterion.
