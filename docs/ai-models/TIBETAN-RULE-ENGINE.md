# Tibetan rule engine (2026-11-11)

The rule engine checks Tibetan by rule, with no model call. It runs on every Tibetan grammar check, after the AI.
On the 734 reviewed cases it fixes 81% of the errors on its own (was 55%), and 91% are fixed or shown as a
"possible issue". It has changed no correct text in either test set. With the AI first and the rules after
(what the app does), 90% of the reviewed errors are fixed.

Not yet checked by a native Tibetan speaker: the new word lists, the draft test cases, and the rules marked
"needs review" in the code.

## 1. How it works

```
user text ─► AI (DeepSeek chain) ─► corrected text ─► rule engine ─► safe fixes applied ─► corrections (as before)
                                                            └────────► possible issues ─► blue cards with options
```

- Code: `backend/src/utils/tibetan/engine.ts` and `rules/` (one file per area). Kill switch: `TIBETAN_RULES_ENABLED`.
- Every rule returns findings with an ID, a span, a reason in English and an action:
  - **auto**: safe; written into the text and shown as a normal correction (the user still clicks Accept);
  - **flag**: correct Tibetan can look the same, so the text is NOT changed; the user sees a "possible issue"
    with one button per option and "Keep as is". Flags are never part of "Accept all".
- Rules run in priority order (spelling, punctuation, particles, numbers, case, verbs, honorifics, order,
  sentence); when two findings overlap the earlier rule wins. Up to 4 passes, because one fix can make another
  rule apply (a tsheg added, then the particle agrees).
- Text inside quotation marks and Sanskrit / mantra syllables is never touched.
- The API returns `possibleIssues` next to `corrections` (offsets into the original text). The web editor
  and the browser extension show them; Android, iOS and the desktop app do not yet.
- **The browser extension also runs the engine on the user's device** (2026-11-22), as its "basic check" for
  Tibetan: the rules alone, no AI, no network, 0.5 s after typing stops. It bundles these same files (no copy:
  `Extension/src/bg/tibetan-engine.js` imports them), so a change here ships in the next extension build too,
  and the PR gate tests both areas. Keep the engine free of package and server imports: an extension test
  fails if `engine.ts`, `grammar-diff.ts` or `language.detector.ts` start to reach anything outside
  `backend/src/utils/` and the type-only imports. See `docs/extension/BROWSER-EXTENSION-PLAN.md` §20.

The design follows the Sanskrit / Hindi research (`tibetan-rules/research/06-hindi-sanskrit-design.md`): a
general rule first, its exceptions as data next to it ("specific beats general"), and clause-level checks
built on a verb table (which verbs are transitive, which stems are past).

## 2. Rules by area

| Area (file) | Main rules | Action |
|---|---|---|
| Spelling (`orthography.ts`) | normalise characters, doubled vowel / tsheg, merged syllables (ཕྱིརྒྱལ → ཕྱི་རྒྱལ), impossible syllables with ranked options, common misspellings (སློབ་གྲ → སློབ་གྲྭ), Latin / mixed digits | auto when one answer; else flag |
| Punctuation (`punctuation.ts`, `legacy.ts`) | tsheg before shad, ང་།, missing final shad, space before shad, stray shad / tsheg, Western ? ! . in Tibetan, shad after ག (flag, style) | auto / flag |
| Particles (`legacy.ts`, `particles.ts`) | genitive, ergative, la-don, concessive, connective, sentence-final by final letter; suffix འ; lost ས (རྣམ་ཀྱི → རྣམས་ཀྱི); 450 checked look-alike words (ཀྲུང་གོ, ཡ་གི, ཡང་སྲིད, ཡི་རང …) | auto |
| Case (`case.ts`) | la-don སུ and connective ཞིང / ཤིང by context, ཏེ / སྟེ, ཅེས / ཞེས, ཅིག / ཞིག / ཤིག, པ / བ after a verb, missing ergative, ergative with an intransitive verb or copula, missing la-don on a destination, ལས "than" / ནས "from", owner with ལ | auto for the forms; flag for the clause-level checks |
| Verbs (`verbs.ts`) | verb + གི་ཡོད + ནས → past + ནས, present + ནས, negation (མི་ཡོད → མེད, ཡོད་མི་རེད → ཡོད་མ་རེད, མ + imperative), stems with སོང / བྱུང, time word vs tense, person / evidential, imperatives | auto where the verb table is certain; else flag |
| Honorifics (`honorifics.ts`) | respected doer + plain verb, respected owner's body / things, own body in honorific, own action in honorific, humble giving (ཕུལ), mixed register; guards for quotes, requests, courtesy formulas | auto only for verified pairs in strict patterns; else flag |
| Order (`order.ts`) | phrase after the final verb, negation placement | flag (auto for listed compounds) |
| Numbers (`numbers.ts`) | ཅུ / བཅུ / ཤུ, decade connectors, བཅོ་ལྔ, བརྒྱ / བརྒྱད, ordinals, plural markers, dates and weekdays, pronoun spellings | auto when the form is certain |
| Sentence (`sentence.ts`) | doubled particles (ངའི་གི), ག་རེ་རེད, པས / བས after ཡིན, question word + yes/no ending, text ending in a genitive | auto / flag |

Data: `data/verbs.ts` (201 verbs, stems from the CC0 Tibetan Verbs Database), `data/honorific-table.ts`
(273 pairs, VERIFIED / LIKELY / UNVERIFIED; only VERIFIED pairs drive auto fixes), `data/syllable-data.ts`
(from the CC0 eroux spell-checker lists the keyboards use), `data/common-words.ts` (about 450 everyday words,
hand-written), `data/number-words.ts`.

The AI prompt's honorific list was fixed (HON-15): removed ན→སྐུ་བསྙུང, ལྟད→གཟིགས, ལྟ→མཇལ, སྦྱོང→གནང; humble
words (ཕུལ, འབུལ, ཞུས) in their own list; "Casual: ཁྱེད" corrected (ཁྱོད is plain, ཁྱེད་རང polite).

## 3. Rules alone: before and after

Measured with `backend/tests/eval/tibetan-rules-safety.test.ts` (no model; as if the AI missed everything).

| | Reviewed 734 before | Reviewed 734 now | Draft 571 before | Draft 571 now |
|---|---|---|---|---|
| Errors fixed | 1,105 / 2,005 (55%) | 1,632 (81%) | 196 / 476 (41%) | 313 (66%) |
| Fixed or flagged | 55% | 1,826 (91%) | 41% | 452 (95%) |
| Cases fully fixed | 24% | 57% | 41% | 66% |
| Correct texts changed | 0 | 0 | 5 | 0 |
| Flags on correct texts | — | 14 | — | 5 |

## 4. Four ways, with a real model (1,305 cases)

Model: `deepseek/deepseek-v4.1-flash-1017` (first in the app's Tibetan chain), the app's own prompt.
Script: `benchmark/scripts/tibetan-four-way.mjs`; full tables with every kind in
`benchmark/results/tib-4way-2026-11-13/four-way.md` (final) and `tib-4way-2026-11-11` (first run). About $0.26 per run of both model stages.

| Setup | Errors fixed | Fixed or flagged | Fully correct | Precision | Correct texts changed (of 174) |
|---|---|---|---|---|---|
| Rules only | 78.4% | 91.8% | 66.7% | 93.2% | 0 |
| AI only | 63.0% | 63.0% | 48.7% | 90.1% | 13 |
| AI, then rules (the app) | 86.7% | 92.8% | 74.4% | 94.9% | 12 |
| Rules, then AI | 86.7% | 86.7% | 74.3% | 95.1% | 12 |
| **Rules, then AI, then rules** | **87.5%** | **93.5%** | **75.3%** | **95.1%** | 10 |

Reviewed set only: AI only 66.1% → AI then rules 89.7% (73.4% fully correct) → rules, AI, rules 90.5%.

What it shows:
- The rules beat the AI alone; together they are best. They catch different things: the rules are near-perfect
  on particle forms; the AI is better at the missing ergative and at meaning (tense, word choice).
- Running the rules before the AI as well adds under 1 point. Not switched on (it changes what the cache keys
  on); a one-line change in `grammar.service.ts` when we decide.

### What the first run (2026-11-11) found, and the fixes

| Finding | Fix | Effect (AI then rules, all cases) |
|---|---|---|
| The new honorific prompt line ("Plain: ཁྱོད ཁོ / Polite: ཁྱེད་རང ཁོང") made the model rewrite the writer's pronouns: ཁྱོད → ཁྱེད 47 times, ཁོ → ཁོང 19 (0 and 1 with the old prompt) | Prompt now says to keep pronouns as written; the ergative line is limited to completed actions | harm 24 → 12 texts |
| The model turns གྲྭ་པ into གྲྭ་བ (13 times), and still upgrades a pronoun now and then | `utils/tibetan/model-veto.ts`: pronoun upgrades and པ ↔ བ on a noun are undone before the rules run (an ergative the model adds is NOT undone: the reviewed answers add it in some present-tense sentences too) | precision 92.5% → 94.9% |
| The benchmark read the prompt file as text and sent a literal `${…}` instead of the honorific word list | `benchmark/scripts/lib/prompts.mjs` compiles the prompt when it has an interpolation | honorific fixes by the AI now measured with the real prompt |
| Reviewed data never writes a shad after a sentence-final ག (0 of 137; 31 gold removals) | PUNCT-03 is an auto fix after a verb or auxiliary (flag after a noun) | rules alone 79.9% → 81.4% on reviewed |

Overall, first run → final: errors fixed 83.0% → 86.7%, fully correct 67.4% → 74.4%, correct texts changed 24 → 12.

### The model chooses a rule option (2026-12-03)

A possible issue knows the legal answers for a spot (honorific or plain verb, past or present stem) but not
which one the sentence needs. Since 2026-12-03 the app asks the model, in a second small call made only when
there are possible issues: for each spot, "0 = keep as written, 1-3 = this option"
(`backend/src/utils/tibetan/ai-choice.ts`, called from `grammar.service.ts`). Only an offered form can enter
the text; then the rules run once more. Any failure keeps the cards. Kill switch: `TIBETAN_AI_CHOICE_ENABLED`.
Results in `benchmark/results/tib-4way-2026-12-03/` (rules version 2026-12-03):

| Setup | Errors fixed | Fixed or flagged | Fully correct | Precision | Correct texts changed (of 174) |
|---|---|---|---|---|---|
| AI, then rules (the app before) | 86.4% | 92.6% | 74.3% | 94.9% | 8 |
| Rules, then AI with the options in the prompt, then rules | 91.2% | 92.0% | 83.1% | 98.2% | 10 |
| **AI, then rules, then AI picks an option (the app now)** | **90.6%** | **92.2%** | **80.6%** | **97.0%** | **7** |

Reviewed set: 89.4% → 91.3% fixed, 73.2% → 75.2% fully correct, harm 1 → 1. The biggest gains are where the
rules only flagged before: honorifics 62% → 76%, verb tense 8% → 58%, wrong verb auxiliary 0% → 80%,
intransitive ergative 18% → 88%. The "options in the prompt" setup fixes a little more but changes more correct
texts and loses some particle fixes, so the app uses the separate pick. The pick call costs about 1% of the
first call (it sends only the text and the spots; $0.010 for the 1,305 cases).

## 5. Limits

- **In-sample tuning.** Several rules (honorifics especially) were tuned on the 734 reviewed cases, so the
  reviewed numbers are optimistic; the draft set is the fairer test, and it is not reviewed yet.
- Still weak: honorifics that depend on who is respected (45% fixed), tense (15% fixed, 52% flagged), word
  order, imperatives, extra shad.
- Reviewer decisions needed: ཡི་གི as an error, past-looking stems before
  གི་ཡོད (གསུངས་ཀྱི་འདུག appears 18 times in reviewed correct text, so that rule only flags), the "needs review"
  word lists, and the 118 new rules in `tibetan-rules/research/05-new-rules.md` (most are built; see each
  rule's comment).
- Possible issues are shown on the web and in the browser extension for now.

## The injection test: mistakes put into published text (2026-12-04)

The benchmark cases were written for the test, and a model has seen most of them. The injection test
(`benchmark/scripts/tibetan-injection-test.mjs`) needs no judge and uses text nothing was tuned on: it swaps one
particle in a published, hand-segmented sentence (Esukhia Nanhai corpus) for another form of the same particle
and checks that the rules give the published form back. Run it before and after any change to the particle
rules, together with the real-text sweep (which counts false alarms on the unchanged text):

```
node benchmark/scripts/tibetan-injection-test.mjs --dir <Nanhai/CORPUS_TEXT_UTF8SIG> --skip 4000 --limit 3000 --out <name>
```

First results and what was fixed from them: `benchmark/results/tibetan-injection-2026-12-04/README.md`
(held-out pieces: 7.4% → 5.7% of 9,597 injected mistakes missed). Tune only on the first pieces; the pieces
after `--skip 4000` are the held-out set.

Round 2 (`benchmark/results/tibetan-injection-2026-12-04-round2/README.md`, held-out 5.7% → 5.2% missed, no new false
alarm on the sweep): an ergative right before a shad is now checked (only གྱིས, the imperative "do!", is skipped
there); a sentence-final particle is also checked after numbers, རྣམས / དག / སོགས, ཙམ, ཞེས, ལྟར / བཞིན / ཕྱིར / ཆེད
(`FINAL_CLOSERS`); and a wrong final བོ / མོ, which the rules cannot tell from a word ending, is a card after
those words and ངེས མཚུངས མངོན སྣང ལྡན (`FINAL_CARD_ANCHORS`) instead of being dropped. A bigger verb list was
measured and left out: past verb + དེ is the normal spoken connective in published prose, so it would add false cards.

Spelling and tsheg mistakes have their own injection test (`benchmark/scripts/tibetan-spelling-injection-test.mjs`):
a one-letter typo in a random word (close root letter, prefix, suffix, vowel, subjoined letter, superscript) and a
tsheg deleted inside a word, each split by whether the typo makes another dictionary word, plus spelling false alarms
per 1,000 words on the unchanged pieces. Run it before and after any spelling rule change, same `--dir` / `--skip` /
`--limit` as above. Baseline: `benchmark/results/tibetan-spelling-injection-2026-12-04/README.md` (held-out: 86.7% of
letter typos missed, 4.8% of deleted tshegs missed, 1.02 spelling findings per 1,000 words of unchanged text).
The same typos through the app's whole AI path (model, rules, model's option choice):
`benchmark/scripts/tibetan-spelling-ai.mjs`, results in `benchmark/results/tibetan-spelling-ai-2026-12-04/`
(dev split: 40% of real-word typos fixed, 52% missed; 17% of correct sentences changed).
Two of the model's habits there were plain damage and are now undone by `model-veto.ts` (rules 6 and 7): a word
dropped (ལག་འདྲུད་འཁོར་ལོ → ལག་འཁོར་ལོ) and a syllable inside a dictionary word respelled into a worse word
(ནང་བྱན་ཆུད → ནང་བྱོན་ཆུད). Correct sentences changed 17.3% → 16.7%, typo fixes unchanged, four-way AI → rules
86.3% → 86.4%: `benchmark/results/tibetan-spelling-ai-2026-12-04-veto/README.md`. Most of what is left is style or
regional spelling that only a native reviewer can call right or wrong (listed in that README).

The list of past-only verb stems (`backend/src/utils/tibetan/data/past-stems.ts`) is generated by
`tools/tibetan-data/build-past-stems.mjs` from the Tibetan Verbs Database
(https://github.com/eroux/tibetan-verbs-database, CC0 1.0).

## ORTH-20: a possible syllable that nobody writes (2026-12-04)

The syllable validator (ORTH-07) can only prove a syllable impossible. Most letter typos give a *possible*
syllable (པྱག for ཕྱག, དབྱོར for འབྱོར), so the rules missed about 87% of them (spelling injection test). ORTH-20
looks the syllable up in a list of 7,434 attested syllables, generated from the Monlam Grand Dictionary word list,
tsikchen, tc, the verb list and the Nanhai train text (`backend/src/utils/tibetan/data/syllable-lexicon.ts`,
credits in `syllable-lexicon.NOTICE.md`, built by `tools/tibetan-segmenter/build-syllables.ts`). A syllable that
is possible, not attested (also without a joined particle: གྲྭར, མཐའི) and not foreign-looking gets a **card**,
never a change, with up to three attested syllables one key press away (or the two-syllable cut when a tsheg is
missing). They are ranked by how common the syllable is, by sound / shape slips (ག/ཀ, prefix left out), and by
whether the syllable makes a known pair with its neighbour.

- Quiet when: inside quotes / Sanskrit / foreign stacks, a Chinese-looking syllable (འུ, འེ endings), an unknown or
  foreign-looking syllable within two syllables (a transliterated name), no attested candidate, a hand-written
  spoken spelling (`SPOKEN`: སྐྱལ).
- Runs after every other rule, so a rule that knows the word (NEW-NUM-05: ཁགས → ཁག) gives its card instead.
- "One key press" also covers a superscript ར ལ ས added or left out (ཀད → སྐད, རྐྱི → ཀྱི), scored like a sound
  slip (2026-12-04e). Before that, superscript typos got a card at the right place but never the right form.
  ORTH-21 uses the same candidates.
- On the server, `server-lexicon.ts` also ranks with the segmenter's dictionary words (pairs of syllables in a
  word). The apps' rules bundle does not have that dictionary; the list itself adds 44 KB (13 KB gzip) to it.

Measured with `benchmark/scripts/tibetan-spelling-injection-test.mjs` (results in
`benchmark/results/tibetan-spelling-injection-2026-12-04-orth20/`): see that README for the numbers. Typos that give
another attested syllable (about 60% of the remaining misses) need word context: that is the segmenter's job on the
server, next.

### ORTH-21: the server word check (2026-12-04)

`rules/word-spelling.ts`, server only (`server-lexicon.ts` sets the segmenter as its word checker; the apps' bundle
has none, so it says nothing there). Where the segmenter finds an unknown syllable, every attested syllable one key
press away is tried; if one makes the words around it (two syllables each way) dictionary words and much more
likely (gain ≥ 6 in −ln probability), that is a card (up to three options). Never a change; never near Sanskrit,
quotes or foreign-looking syllables; at most 40 places per text. Held-out: right card for non-word letter typos
24.9% → 27.6%, false alarms 1.28 → 1.33 per 1,000 words
(`benchmark/results/tibetan-spelling-injection-2026-12-04-orth21/`). Looking inside guessed words too was measured
and left off: about one false card per extra typo found.

### ORTH-22: a typo that breaks a compound (2026-12-04)

Same file, server only. Some typos leave two short real syllables (ལོ་རྒུས for ལོ་རྒྱུས, སྡུག་སྔལ for སྡུག་བསྔལ), which
the segmenter reads as words. ORTH-22 takes a syllable that makes no dictionary pair with either neighbour and
tries the attested syllables one key press away that do; a card when the stretch gets at least 14 cheaper. Not on
a joined particle (པའི), not for a candidate that only adds or drops a final ས ད ར, only typed syllables of class
≤ 8, at most 400 syllables per text. Held-out: right card 35.3% → 37.3%, false alarms 1.33 → 1.40 per 1,000
words (`benchmark/results/tibetan-spelling-injection-2026-12-04-compound/`, which also says which guards came
from reading held-out false alarms).

## Reviewer round 5: the 70 medium cases (2026-12-05)

The native reviewer checked the 70 medium-confidence rule cases: 53 right, 17 wrong. They also answered the
follow-up questions. Changes (rules version 2026-12-05):

- **Not deliberate verbs** (VERB-NEG-02): ཆོག, དགོས, གོ, མཐོང + གི / ཀྱི / ཡི + མི་ཡིན → མེད (or མ་རེད), like ཐུབ and
  ཤེས. ཤེས་ཀྱི་མ་རེད is also offered.
- **La-don after ང** is the separate ལ (ང་ལ is easier to say than ངར). Other pronouns keep ར first, ལ offered.
- **Destination before འགྲོ་མཁན** takes the la-don (སློབ་གྲྭར་འགྲོ་མཁན): CASE-17 no longer skips མཁན.
- **Conditional** (NEW-PART-17): the card now offers ན after the condition's verb (གལ་ཏེ་ཁྱོད་ཡོང་ན་…).
- **Verb + གི at the end** (NEW-SENT-02): a card for writing, ཡོང་གི → ཡོང་གི་འདུག (spoken style is fine).
- **ང་ཤེས → ངས་ཤེས** (new CASE-26): a card; informal ང is fine. Quiet when another person comes first
  (ཁྱོད་ང་ཤེས "do you know me").
- **A stray vowel sign** at the start of a syllable (པོ་ེརེད, ནོ་ོ): ORTH-07 offers the text without it.
- **Mixed digits** (ORTH-13): offers the number in Tibetan digits, the reviewer's spacing first (ལོ་ ༢༠༢༥ ལོར).
- **A shad at the start of a line** (PUNCT-10): moved to the end of the line before (a heading may end in a shad),
  never deleted. At the start of the text it is still removed.
- **A place phrase after the verb** (ORDER-01) is also found with the joined la-don (…རེད་ལྷ་སར).
- Nouns that look like a stem + ending: ཉིན་མོ མཚན་མོ སླ་བོ བདེ་མོ གྲོགས་མོ སྲས་མོ སྲིན་མོ སེར་མོ མཁན་མོ གྲོགས་པོ
  དྲང་པོ དྲག་པོ.

Asked again before any change: ཀློག་གོ without a shad (standard grammar writes ཀློག་གོ།), ཕྱི་ལོ vs སྤྱི་ལོ, which
la-don comes first after ཁོ / ཁོ་མོ / ང་ཚོ and after names. Known gap: the ergative across an English word
(ཁོ་ iPhone ཞིག་ཉོས → ཁོས).

Measured: rule cases 778/781 → 786/789 (the 2 old failures and the new known gap); reviewed benchmark text
unchanged (same fingerprint); 3,000 held-out published pieces give exactly the same automatic fixes and cards as
before.
