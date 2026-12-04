# shared/basic-check

Pure logic shared by every client's instant ("basic") check, so each client behaves the same.

| File | What |
|---|---|
| `quick.ts` | The Tibetan part of the basic check without Harper, for the phones: the Tibetan rules on the Tibetan runs only. Bundled into `shared/rules-bundle/yigly-rules.min.js` (see `shared/rule-fixtures/README.md`); run on Android in QuickJS. |
| `basic.ts` | `basicCheck` (Harper + Tibetan rules). `harperPlan` + `basicCheckFromLints` are the same check split around the linting, so a phone lints with its own Harper: Android lints with native harper-core 3.2.0 (`Android/harper-native`) and runs `basicCheckFromLints` in the bundle. Contract: `shared/rule-fixtures/english-basic-check.json`. |
| `english-rules.ts` | **iOS keyboard only**: a few sure English fixes of our own (repeated word, a/an, capitals, spacing), because Harper does not fit in the keyboard's memory. In the bundle as `YiglyRules.englishRules`; no other app imports it (a test checks). Contract: `shared/rule-fixtures/english-rules.json`. |
| `dictionary.ts`, `harper-words.ts` | The user's personal dictionary (re-export of `backend/src/utils/basic-check/dictionary.ts`; contract `shared/rule-fixtures/dictionary.json`). `basicCheck(linter, text, words?)` and `tibetanQuickCheck(text, words?)` drop every suggestion that touches a word, after both engines; no words, no change. `importDictionaryWords(harper, words, previous?)` gives Harper the English words (harper.js 3.2 cannot remove one word, so a removal clears and re-imports). The list stays on the device. |
| `rules-upload.ts` | When the user is signed in and online, sends the FINAL text the rules read, with their results, to `POST /v1/rules/results` (rules vs AI in the safety layer): once the text settles, only new paragraphs, never queued offline. Used by the web editor, the extension and the desktop app; Android and iOS port it. Contract: the file's header and `shared/rule-fixtures/rules-upload.json`. |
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

Harper's spell checker flags these words as misspelt: 357 of the 404 hand-written words (both dialects), such as
Tenzin → "Tenpin", Potala → "Portal", Dolma → "Dogma", Losar → "Lobar". With the list, none are flagged
(`Extension/tests/unit/shared/words.test.ts`, both English dialects).

**Spelling is on since 2026-11-30** (`docs/ai-models/HARPER-SPELLING-FRESH-CASES.md` §6): misspelt
lowercase words are possible issues with Harper's options, never one-click fixes, and names, loan words,
code and Wylie are left alone (`backend/src/utils/basic-check/harper-lints.ts` `spellingIssues`). The
`everyday` group of the hand-written file holds everyday South Asian words English text uses (chai,
roti, puja, kurta), so they are not underlined.

A line with half or more unknown words is still English when most of them look like a slip in an
English word (`looksEnglish`, since 2026-12-01). The misspelt words the AI answer says nothing about
stay underlined after the AI check (web, extension, desktop).

A first run on 394 fresh (not yet reviewed) cases is in `docs/ai-models/HARPER-SPELLING-FRESH-CASES.md`:
with the list, no listed word is flagged, but Indian and Nepali words that are not listed (puja, biryani,
Siliguri) and lowercase Tibetan terms listed only with a capital (gompa, khata) still are.

## The open-data file

| Source | Licence | What was taken |
|---|---|---|
| [Wikidata](https://www.wikidata.org) | CC0 (public domain) | English labels of people of Tibetan or Sherpa ethnicity or Nepali or Bhutanese citizenship (split into name words, kept if used at least twice), and of places in the Tibet Autonomous Region, Ladakh and Sikkim |
| [GeoNames](https://www.geonames.org) | CC BY 4.0, **needs credit** | Nepal and Bhutan dumps: towns and villages (with 1,000+ people or an administrative seat), mountains, passes, temples, lakes and glaciers |

**Credit (CC BY 4.0):** place names include data from GeoNames (https://www.geonames.org), used under
CC BY 4.0, filtered and modified. The extension ships this credit in `Extension/public/THIRD-PARTY-NOTICES.txt`
(a unit test checks it is there); the website ships it in `Web/landing/public/THIRD-PARTY-NOTICES.txt`,
linked from the footer (`Web/landing/src/app/component/Footer.test.tsx` checks both). **Every other client
that ships this list must ship the same notice**: any app that bundles `himalayan-words-open.json`.

### Provenance

**The generator script and the SPARQL queries were not committed, and are not in the repository history.
The list is frozen as of 2026-11-25** (retrieval date; committed in 9ec6ce93). To change it, edit the JSON by
hand, or write and commit a new generator from the description below and regenerate the whole file.

Sources, as recorded when the list was made (only what was written down then):

- **Wikidata** (SPARQL on `https://query.wikidata.org`), English labels of:
  - people of ethnic group Tibetan (Q187985) or Sherpa (Q200513), or with citizenship of Nepal (Q837) or
    Bhutan (Q917); labels split into name words, a word kept if used at least twice;
  - places located in the Tibet Autonomous Region (Q17269), Ladakh (Q200667) or Sikkim (Q1505).
- **GeoNames**, country dumps `NP.zip` (Nepal) and `BT.zip` (Bhutan) from `download.geonames.org/export/dump`:
  towns and villages with 1,000+ people or an administrative seat, mountains, passes, temples, lakes and
  glaciers.

Not recorded, so not known exactly: the Wikidata properties (presumably P172 ethnic group, P27 citizenship,
P131 located in), whether "located in" was followed transitively, and the GeoNames feature codes (the codes
that fit the description are `PPL*` with population, `PPLA*`, `MT`, `PK`, `PASS`, `TMPL`, `LK`, `GLCR`).
Anyone writing a new generator should treat these as a starting point, not a record.

How it was filtered:

1. Split every label into words; keep single capitalised words of letters (no digits, apostrophes).
2. Keep only words Harper's spell checker flags in British or American English. Words it already knows
   need no entry.
3. For places, drop words under 6 letters unless they appear 3 or more times: short fragments are the
   likeliest to hide a real typo (`Agle`, `Ahoo`). This rule was **not** applied to names, and the file
   does not keep the counts, so it cannot be applied now; the common-word check below covers the riskiest ones.
4. Drop words already in the hand-written file.
5. (2026-11-26) Drop every entry within one edit of a very common English word (the stop-list in
   `Extension/tests/unit/shared/words.test.ts`, which fails if one comes back). Such an entry hides a
   typo of that word once Spelling is on ("Som people came").

**Excluded** by step 5 (35 entries):

- hand-written places: `Samye` (~ same). Also a real monastery; needs a decision once Spelling is on.
- open names (18): `Ang`, `Anu`, `Bhim`, `Dal`, `Das`, `Daw`, `Dhan`, `Dil`, `Dor`, `Khem`, `Manu`, `Oli`,
  `Saud`, `Sen`, `Sher`, `Som`, `Teli`, `Uday`.
- open places (16): `Dade`, `Dagain`, `Gare`, `Hile`, `Hunder`, `Lagain`, `Pach`, `Rong`, `Salme`, `Shan`,
  `Shey`, `Thak`, `Tham`, `Thoise`, `Thosne`, `Yade`.

**Not reviewed by a native speaker.** A few entries are Chinese pinyin spellings of Tibetan places
(common on maps), and a few may not be real names. Because the extension shows no spelling underlines
yet, a wrong entry here has no visible effect today. When Spelling is turned on, re-measure on the fresh
English cases first: a larger list also hides a few more real typos.
