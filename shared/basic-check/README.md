# shared/basic-check

Pure logic shared by every client's instant ("basic") check, so each client behaves the same.

| File | What |
|---|---|
| `split.ts` | Cuts a text into Tibetan and Latin runs, so Harper reads only English and the Tibetan rules read only Tibetan. Contract: `shared/rule-fixtures/script-split.json`. |
| `words.ts`, `himalayan-words.json` | Romanized Tibetan, Himalayan and Nepali names, places, foods and terms that English text contains (about 400 words, plus possessives), for Harper's dictionary. |

## The word list

- **Written by us.** Names, places and foods are facts, not anyone's copyright, and no third-party
  list was copied. Not from Monlam: its dictionary data has no open licence (docs/ai-models/TIBETAN-GRAMMAR-RULES.md §7).
- **Both spellings stay** where English writers use both (Dharamsala / Dharamshala, Tenzin / Tenzing).
  The list never turns one valid spelling into another.
- **Not reviewed by a native speaker yet.** The next review should check spellings, add common words
  we missed, and mark any that are wrong.
- To add a word, add it to the right array in `himalayan-words.json`: one word of letters, no spaces.
  Capitalised words also get their possessive (`Nima's`) automatically.

### What it does today, and what it does not

Harper's spell checker flags these words as misspelt: 359 of the 406 listed words, such as
Tenzin → "Tenpin", Potala → "Portal", Dolma → "Dogma", Losar → "Lobar". With the list, none are flagged
(`Extension/tests/unit/shared/words.test.ts`, both English dialects).

**The extension still shows no spelling underlines.** `BASIC_KINDS` leaves Spelling out on purpose.
Measured on the benchmark's 354 English cases with the list loaded and a "lowercase words only" rule,
Harper's spelling fixes were about 53% right in British English (31% in American). British English changed
no correct text; American changed 6 of 32. Wrong fixes were mostly poor suggestions (homeworks → homework's,
july → jury) and words the list does not have (paratha, puja, masjid, Rahul, Priya). The scoring there
was a rough one. So the list is ready, and turning Spelling on is a separate decision that needs the fresh
reviewed English cases first (step 11 of the rules plan).
