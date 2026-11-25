# shared/basic-check

Pure logic shared by every client's instant ("basic") check, so each client behaves the same.

| File | What |
|---|---|
| `split.ts` | Cuts a text into Tibetan and Latin runs, so Harper reads only English and the Tibetan rules read only Tibetan. Contract: `shared/rule-fixtures/script-split.json`. |
| `words.ts`, `himalayan-words.json`, `himalayan-words-open.json` | Romanized Tibetan, Himalayan and Nepali names, places, foods and terms that English text contains, for Harper's dictionary: about 400 written by us, and about 5,200 gathered from open data (plus possessives). |

## The word list

- **Two files.** `himalayan-words.json` is written and checked by hand. `himalayan-words-open.json` is
  gathered from open data (next section).
- **The hand-written file is written by us.** Names, places and foods are facts, not anyone's copyright, and no third-party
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

A first run on 394 fresh (not yet reviewed) cases is in `docs/ai-models/HARPER-SPELLING-FRESH-CASES.md`:
with the list, no listed word is flagged, but Indian and Nepali words that are not listed (puja, biryani,
Siliguri) and lowercase Tibetan terms listed only with a capital (gompa, khata) still are.

## The open-data file

| Source | Licence | What was taken |
|---|---|---|
| [Wikidata](https://www.wikidata.org) | CC0 (public domain) | English labels of people of Tibetan or Sherpa ethnicity or Nepali or Bhutanese citizenship (split into name words, kept if used at least twice), and of places in the Tibet Autonomous Region, Ladakh and Sikkim |
| [GeoNames](https://www.geonames.org) | CC BY 4.0, **needs credit** | Nepal and Bhutan dumps: towns and villages (with 1,000+ people or an administrative seat), mountains, passes, temples, lakes and glaciers |

**Credit (CC BY 4.0):** place names include data from GeoNames (https://www.geonames.org), used under
CC BY 4.0. Wherever the app lists third-party notices, add this line before the extension is published.

How it was filtered (retrieved 2026-11-25), so it can be repeated:

1. Split every label into words; keep single capitalised words of letters (no digits, apostrophes).
2. Keep only words Harper's spell checker flags in British or American English. Words it already knows
   need no entry.
3. For places, drop words under 6 letters unless they appear 3 or more times: short fragments are the
   likeliest to hide a real typo (`Agle`, `Ahoo`).
4. Drop words already in the hand-written file.

Wikidata queries used SPARQL on `https://query.wikidata.org` (ethnic group Q187985 or Q200513; citizenship
Q837 or Q917; located in Q17269, Q200667 or Q1505). GeoNames files: `NP.zip` and `BT.zip` from
`download.geonames.org/export/dump`.

**Not reviewed by a native speaker.** A few entries are Chinese pinyin spellings of Tibetan places
(common on maps), and a few may not be real names. Because the extension shows no spelling underlines
yet, a wrong entry here has no visible effect today. When Spelling is turned on, re-measure on the fresh
English cases first: a larger list also hides a few more real typos.
