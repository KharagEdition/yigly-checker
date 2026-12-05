# Spelling typos through the app's AI path (2026-12-04)

How well the app's full Tibetan grammar check fixes one injected letter typo in published text, and how often it
changes correct text. Measurement only: no rule or prompt was changed.

The path is the one `grammar.service.ts` runs for a Tibetan grammar check: the model's answer
(deepseek-v4.1-flash-1017, the first model of the Tibetan chain, with the app's prompt and Tibetan checklist), its
known bad habits undone (`vetoModelEdits`), the rules with the server-only spelling help (dictionary pairs and the
word check), then the second call where the model picks among the rules' options (only when there are any).
The chain's fallback models are not used: no call failed.

Text: Esukhia Nanhai corpus (CC-BY-4.0 © Esukhia; not in this repository), dev split only (the first 3,000 pieces;
the held-out pieces after 4,000 were not touched). Typos are the same ones, with the same seeds, as
`tibetan-spelling-injection-test.mjs`. Each piece is cut to the sentence with the typo (8 to 40 words) to keep
the calls cheap, so every case has exactly one typo.

## Main result

| Cases | Count | Fixed (published spelling back) | Card with the right form | Changed to another wrong form | Missed |
|---|---|---|---|---|---|
| Typo that makes another real word | 300 | **120 (40.0%)**, range 35–46% | 1 (0.3%) | 22 (7.3%) | **157 (52.3%)** |
| Typo that makes a non-word, missed by the rules | 200 | **57 (28.5%)**, range 23–35% | 0 | 14 (7.0%) | 128 (64.0%) |

| Clean sentences (no typo) | Count | Changed |
|---|---|---|
| App path | 300 | **52 (17.3%)**, range 14–22% |

"Range" is the 95% Wilson interval.

The rules alone fix 16 of the 300 real-word typos (5.3%) and none of the 200 non-word ones (picked because the
rules miss them). The AI is what fixes these. The rules and the choice call after the AI add almost nothing here:
AI only gives the same 120 and 57.

On the typo cases, the app path also changed the sentence somewhere other than the typo in 51 of 300 (17%) and 29
of 200 (15%): about the same rate as on clean sentences.

## Rules only, AI only, app path

| Typo that makes a real word (300) | Restored | Card, right form | Card, wrong form | Other change at the word | Missed | Also changed elsewhere |
|---|---|---|---|---|---|---|
| Rules only | 16 (5.3%) | 4 (1.3%) | 3 (1.0%) | 5 (1.7%) | 272 (90.7%) | 7 (2.3%) |
| AI only | 120 (40.0%) | 0 | 0 | 19 (6.3%) | 161 (53.7%) | 52 (17.3%) |
| App path | 120 (40.0%) | 1 (0.3%) | 0 | 22 (7.3%) | 157 (52.3%) | 51 (17.0%) |

| Non-word typo the rules miss (200) | Restored | Card, right form | Card, wrong form | Other change at the word | Missed | Also changed elsewhere |
|---|---|---|---|---|---|---|
| Rules only | 0 | 0 | 0 | 0 | 200 (100%) | 1 (0.5%) |
| AI only | 57 (28.5%) | 0 | 0 | 14 (7.0%) | 129 (64.5%) | 37 (18.5%) |
| App path | 57 (28.5%) | 0 | 0 | 14 (7.0%) | 129 (64.5%) | 29 (14.5%) |

| Clean sentences (300) | Changed | Spelling (≤ 2 syllables) | Particle | Shad / tsheg / space | Only ༌ → ་ | Longer rewrite |
|---|---|---|---|---|---|---|
| Rules only | 0 | 0 | 0 | 0 | 0 | 0 |
| AI only | 59 (19.7%) | 17 | 13 | 25 | 9 | 0 |
| App path | 52 (17.3%) | 22 | 16 | 20 | 0 | 0 |

A sentence can have more than one kind of change. The kinds are a rough sort by syllables, not a review.

## By typo kind (app path)

| Kind | Real word: fixed / count | Non-word: fixed / count |
|---|---|---|
| subjoined letter dropped (བྱེད → བེད) | 31 / 43 | 7 / 22 |
| suffix ས / ད added | 18 / 29 | 12 / 15 |
| suffix ས / ད dropped | 19 / 46 | 8 / 16 |
| vowel ི/ེ, ུ/ོ swapped | 15 / 30 | 4 / 17 |
| subjoined letter added | 9 / 27 | 1 / 14 |
| superscript added | 8 / 28 | 7 / 24 |
| superscript dropped | 5 / 18 | 5 / 32 |
| root letter (ག/ཀ/ཁ …) | 9 / 39 | 6 / 20 |
| prefix dropped | 4 / 30 | 6 / 34 |
| prefix added | 2 / 10 | 1 / 6 |

The AI is good at a missing subjoined letter and an extra suffix, and weak at a dropped prefix, a wrong root letter
and a dropped superscript.

## What the changes on clean sentences look like

Read by hand (all 52; not by a native speaker):

- **Shad / space (20).** 9 add a sentence break after འདུག (`…འདུག་དེ་མིན…` → `…འདུག དེ་མིན…`), 4 change the
  spacing of a verse double shad (`། ། ` → `། །`), the rest add a shad after a clause (`ཡིན་ཡང་` → `ཡིན་ཡང་།`).
- **Particle (16).** Some look like fixes of the published text (an ergative added, `སློབ་གསོ་ཁྲོད` →
  `སློབ་གསོའི་ཁྲོད`), some are damage (`བློན་པོ་སུ་རུ་དང` → `བློན་པོར་དུ་དང`, a name broken; `ཨ་ཞང་གིས` → `ཨ་ཞང`).
- **Spelling (22).** Many swap one accepted spelling for another (`ལོ་སར` → `ལོ་གསར` ×3, ordinal `ལྔ་བ` → `ལྔ་པ` ×4 and `དགུ་བ` → `དགུ་པ`,
  `ཀུང་ཟི` → `ཀུང་སི`, `ལྟོས` → `བལྟོས`). Some are wrong (`ལག་འདྲུད་འཁོར་ལོ` → `ལག་འཁོར་ལོ`, a syllable lost;
  `དོད་ཡོད` → `བཏོན་ཡོད`).

A native reviewer should sort these into "fine", "style only" and "wrong" before the 17% is read as harm.

## Examples (app path, at most 40 characters)

Fixed:
- real word, subjoined dropped: བྱེད → བེད · `ར་ལ་རེ་ལྟོས་བེད་དུ་བཅུག་བྱུང་།`
- real word, subjoined dropped: གྱི → གི · `ཡབ་སྲས་གསུམ་གི་གསུང་འབུམ་ཚར་གཉིས་ར`
- real word, root letter: སུ → ཤུ · `དར་ཐང་སོགས་ཤུ་རྒན་གཞོན་ཚང་མས་བོད་`
- real word, subjoined added: རོགས → རློགས · `མདོར་ཙམ་གནང་རློགས།`

Changed to another form:
- real word, superscript added: དེ → ལྡེ · `ཞིག་བཞག་ཡོད་ལྡེ།` ⇒ `ཞིག་བཞག་ཡོད་ལ།`
- real word, subjoined dropped: གྱི → གི · `ནང་བསྟན་གི་སོག་པོའི་` ⇒ `ནང་བསྟན་གྱིས་སོག་པོའི་` (wrong particle)
- real word, root letter: ཁག → ཀག · `འཁྲབ་རྩལ་ཀག་ལ་` ⇒ `འཁྲབ་རྩལ་ལ་` (word deleted)

Missed:
- real word, superscript dropped: སྣང་བས → ནང་བས · `ལེགས་ཤོས་སུ་ནང་བས་ཞིབ་འཇུག་གི་རིན་`
- real word, vowel: ཇི་ལྕི → ཇེ་ལྕི · `ན་འཁྲིད་ཀྱང་ཇེ་ལྕི་རུ་སོང་བ་ཚོར།`
- real word, suffix dropped: འཁྲུངས་བ → འཁྲུང་བ · `ད་ཚོགས་ཀྱིས་འཁྲུང་བ་སྟེ།`

Clean sentence changed:
- `སེམས་བླ་མེད་དོད་ཡོད།` ⇒ `སེམས་བླ་མེད་བཏོན་ཡོད།`
- `བློན་པོ་སུ་རུ་དང་གནང་གཉིས།` ⇒ `བློན་པོར་དུ་དང་གནང་གཉིས།`
- `ཡིན་ཡང་དེ་ཉིད་བཅུད་དུ་` ⇒ `ཡིན་ཡང་། དེ་ཉིད་བཅུད་དུ་`
- `བཀས་བཀོད་རྒྱུད་འཛིན་` ⇒ `བཀའ་བཀོད་རྒྱུད་འཛིན་`

## How the sample was made

Of the 3,000 dev pieces (417 more left out because the rules already change them), each gave one letter typo
and one clean sentence. Left out: 102 typo sentences over 40 words, and 677 that cannot be rebuilt
faithfully from the corpus, which splits some affixed particles off with a plain space (`པ འི`, `ཚོ ས`),
so undoing the split gives `པ་འི`, `ཚོ་ས` where the published text has `པའི`, `ཚོས`. Sentences with digits,
Latin letters or brackets were left out for the same reason (their spacing is lost). A first run without this
filter counted the AI's correct repair of those as harm (31% of clean sentences "changed"); its 187 extra
calls are in the cost below.

Available after the filters: 583 real-word typos, 886 non-word typos the rules miss (744 more the rules do
catch), 2,225 clean sentences. A seeded sample of 300 / 200 / 300 was taken.

How a typo is judged: **fixed** = the output has the published spelling at the word (other changes in the
sentence are counted separately); **card** = the word is unchanged and a card on it offers the published
spelling; **other** = the word was changed, but not to the published spelling; **missed** = nothing.

## Cost

$0.048 for the 800 scored cases (35 of them also needed the choice call), about $0.00006 per check.
$0.062 in all, with the answers of the first sample that the filter later dropped. Approved budget: about $0.20.

## Commands

```
# sample (needs the corpus; writes cases with corpus text to the work folder, outside the repo)
node benchmark/scripts/tibetan-spelling-ai.mjs --stage sample --dir <Nanhai/CORPUS_TEXT_UTF8SIG> --work <folder> --limit 3000
# model calls (resumable; stops before --cap dollars)
YIGLY_ENV_FILE=<main checkout>/backend/.env node benchmark/scripts/tibetan-spelling-ai.mjs --stage ai --work <folder> --cap 0.45 --workers 16
# score (no network)
node benchmark/scripts/tibetan-spelling-ai.mjs --stage score --work <folder> --out tibetan-spelling-ai-2026-12-04
```

`report.md` and `summary.json` are what the score stage writes.
