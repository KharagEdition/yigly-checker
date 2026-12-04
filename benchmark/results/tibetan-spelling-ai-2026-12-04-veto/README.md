# Spelling typos through the AI path, with the new veto rules (2026-12-04)

Same 800 cases and the same saved model answers as `../tibetan-spelling-ai-2026-12-04/` (no new model calls, $0).
Only `backend/src/utils/tibetan/model-veto.ts` changed: two new rules undo damage the model did to correct text.
`report.md` and `summary.json` are what the score stage writes.

## Before and after

| | Before | After |
|---|---|---|
| Real-word typos fixed (300) | 120 (40.0%) | **120 (40.0%)** |
| Non-word typos fixed (200) | 57 (28.5%) | **57 (28.5%)** |
| Clean sentences changed (300) | 52 (17.3%) | **50 (16.7%)** |
| Typo sentences also changed elsewhere, real word | 51 (17.0%) | 49 (16.3%) |
| Typo sentences also changed elsewhere, non-word | 29 (14.5%) | 26 (13.0%) |
| Four-way, AI → rules, all 1,305 cases: errors fixed | 86.3% | **86.4%** |
| Four-way, AI → rules: fully correct texts | 74.2% | 74.4% |
| Four-way, AI → rules: correct texts harmed | 8 | 7 |
| Four-way, app path (AI → rules → AI picks): errors fixed / harmed | 90.6% / 7 | 90.6% / 6 |

Four-way numbers: rescoring the saved answers of `tib-4way-2026-11-13` with the run `tib-4way-2026-12-03`, old veto
against new veto, same rules (2026-12-04d). No setup and no set (reviewed, draft) went down in errors fixed.

## The two new rules

6. **A word dropped.** The model leaves out a syllable of a word (not a particle, པ / བ or a negation) and puts no
   other word in its place: `ལག་འདྲུད་འཁོར་ལོ` → `ལག་འཁོར་ལོ`, `དང་རིགས་རུས་རིག་གནས` → `དང་རིག་གནས`. Kept: a shorter
   word in its place (`ལག་པ` → `ཕྱག`), particles only (`དེ་ཡིས` → `དེས`), a word moved to another place.
7. **A dictionary word respelled into a worse one.** One or two letters change in a syllable of a known word of two
   or more syllables, no such word is left there, and the words around it become less likely by the segmenter's
   costs: `ནང་བྱན་ཆུད` → `ནང་བྱོན་ཆུད`, `གསས་མཁར` → `གསང་མཁར`, `བཀས་བཅད` → `བཀའ་བཅད`. Kept as grammar: a joined
   particle (`ར་མོ` → `ར་མོས`), another stem of the same verb (`གཏོང` → `བཏང`), `མ` ↔ `མི`.

Edits with only a tsheg or space between them are judged and undone as one, so a reworded phrase is never half
undone. The undone edits are not shown as cards: they are damage, not a choice for the writer.

## Tried and left out

- **A shad turned into a tsheg** (`ཁ་གཏད་དུ།` → `ཁ་གཏད་དུ་`, 1 clean sentence) as one more punctuation takeaway:
  on the four-way cases it undid the right removal of an extra shad (extra_shad 75% → 0%).
- **Any edit that makes the text less likely** by the segmenter's costs: it caught mostly particles the model
  added (`སློབ་གསོ` → `སློབ་གསོའི`), which are often right; adding a word always costs more.
- **Any change to a syllable the segmenter does not know** (a name): the clean changes never touched one, and the
  non-word typos the model fixes are exactly such syllables.
- **A whole word swapped for another** (`བུ་རམ་ཤིང་པ` → `བཏང་བོད`, `ཕྱི་ལོ` → `སྔོན་གྱི`): it cannot be told apart
  from an honorific swap (`ལག་པ` → `ཕྱག`, `བཤད` → `གསུངས`), which the four-way cases want.

## What the changes on clean sentences are (50 after)

By the score's rough sort: spelling 20, particle 16, shad / space 20 (a sentence can have more than one). 12 of the 52
before came from the second call (the model picking a rule's card), not the first answer: ordinal `ལྔ་བ` → `ལྔ་པ` ×5
(NEW-NUM-17), `ལོ་སར` → `ལོ་གསར` ×3 (ORTH-NEW-01), `ཞིག` → `ཤིག` after ས (CASE-10), `ཞིང` → `ཅིང` after ད (CASE-07),
`ཨ་ཞང་གིས` → `ཨ་ཞང` (CASE-16) and a name broken, `བློན་པོ་སུ་རུ` → `བློན་པོར་དུ` (CASE-03).

Left for a native reviewer (yes / no questions):

1. After a sentence-final `འདུག` with no break, should a break be added? `ཐུབ་ཀྱི་འདུག་དེ་མིན` → `འདུག དེ་མིན` (9 clean
   sentences, 7 typo sentences). The corpus may have lost these breaks: its word split cannot keep a space-only
   break after ག.
2. Is a shad inside a sentence after `ཡིན་ཡང` / `ནའང` / `མོད` right? `ཡིན་ཡང་དེ་ཉིད` → `ཡིན་ཡང་། དེ་ཉིད`
3. Should the space after a verse double shad go? `ཡིས། ། གཉིད` → `ཡིས། །གཉིད` (4)
4. Is `ལོ་སར` a correct spelling, to be kept? (3)
5. Is the ordinal `ལྔ་བ` / `དགུ་བ` correct as written, or must it be `ལྔ་པ`? (5)
6. After a final ས, must `ཞིག` be `ཤིག`? `གོ་སྐབས་ཞིག` → `གོ་སྐབས་ཤིག`
7. After a final ད, must `ཞིང` be `ཅིང`? `དད་ཞིང` → `དད་ཅིང`
8. Is a genitive added between two nouns a fix? `སློབ་གསོ་ཁྲོད` → `སློབ་གསོའི་ཁྲོད`, `རྒྱལ་སྤྱི་ཚད་གཞི` → `རྒྱལ་སྤྱིའི་ཚད་གཞི`
9. Should `དང` be added between list items? `ཆེ་བ་གཅིག་རྨིད་བརྒྱད` → `ཆེ་བ་གཅིག་དང་རྨིད་བརྒྱད`
10. Is the spoken question `ཨེ་ཡོད` fine in writing? `བསྡུས་ཨེ་ཡོད` → `བསྡུས་ཡོད་དམ`
11. Should `དེ་ཡིས` stay, not become `དེས`?
12. Are both spellings correct (so the writer's should stay)? `རགས་ལས` / `རག་ལས`, `སློབ་ར` / `སློབ་གྲྭ`,
    `ཀུང་ཟི` / `ཀུང་སི`, `ལ་ལྟོས` / `ལ་བལྟོས`, `བཀས་བཀོད` / `བཀའ་བཀོད`, `རྩལ་སྦྱང` / `རྩལ་སྦྱོང`
13. Is an ergative added in a past clause a needed fix? `ཡ་ཡི་ཁ་པར་བརྒྱབ` → `ཡ་ཡིས་ཁ་པར་བརྒྱབ`

Not reviewer questions, but damage these rules do not catch: `པོད་དང་པོ་ནས་གཉིས་པ` → `དང་པོ་དང་གཉིས་པ` ("from … to"
became "and"), `དོད་ཡོད` → `བཏོན་ཡོད` (one word for another), and the two rule cards above that broke a name
(CASE-03) and took away a needed ergative (CASE-16): those belong to the rules, not to this veto.

## Commands

```
# score again with the saved answers (no network); the work folder is outside the repo (corpus text)
node benchmark/scripts/tibetan-spelling-ai.mjs --stage score --work <folder> --out tibetan-spelling-ai-2026-12-04-veto
# four-way rescoring, as benchmark/results/tib-4way-2026-12-03/README.md says (copy the answers in first)
node benchmark/scripts/tibetan-four-way.mjs --run tib-4way-2026-12-03 --stage score
```
