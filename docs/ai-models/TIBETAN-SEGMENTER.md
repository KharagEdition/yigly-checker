# Tibetan word segmenter

Written 2026-12-04. Code: `backend/src/utils/tibetan/segmenter/`. Numbers and how they were measured:
[`benchmark/research/segmenter/RESULTS.md`](../../benchmark/research/segmenter/RESULTS.md).

Tibetan puts a tsheg (་) between syllables and nothing between words. Rules that need words (which particle
follows which word, is this a real word) must first cut the text into words. This module does that. It
replaces botok (Python, slow, 250 MB) and the October prototype (`benchmark/research/segmenter/segment.mjs`).

**It is not wired into the checker yet.** Nothing in `grammar.service.ts`, the rules or `shared/rules-bundle`
uses it. That is a separate change.

## 1. Numbers in short

Held-out test files of the Nanhai corpus (194 files, 129,401 words), run once:

| | New segmenter | October prototype | botok 1.1.7 |
|---|---|---|---|
| Word F1 | **90.27** | 75.08 | 75.53 |
| Sentences fully right | **58.45%** | 25.96% | 26.50% |
| Word F1, particles normalised | **91.83** | 77.90 | 78.35 |
| Speed, ms per 1,000 characters | **0.147** | 0.284 | 31.7 |
| Load | 8 ms + 25 ms | about 10 ms | 0.5 s |
| Memory | heap +6.9 MB | heap +3 MB | RSS about 250 MB |
| Dictionary | 55,299 words, 190 KB gzip | 31.8 k words, 156 KB gzip | 13 MB on disk |

botok and the prototype follow botok's conventions, the test data follows the Nanhai conventions. A large part
of the gap is that, not quality. See RESULTS.md section 1.

## 2. API

```ts
import { segment, createSegmenter, isKnownWord } from './segmenter';

segment('ངའི་དཔེ་ཆ་འདི་ཁོས་བཀླགས།');
// ངའི་ (word, affix འི) · དཔེ་ཆ་ (word) · འདི་ (word) · ཁོས་ (word, affix ས) · བཀླགས (word) · ། (punctuation)

segment('ངའི་དཔེ་ཆ།', { splitAffixes: true });
// ང (word) · འི་ (particle) · དཔེ་ཆ (word) · ། (punctuation)

const mine = createSegmenter({ words: ['ཡིག་ལི'] });   // personal dictionary, names, new terms
mine.segment('ཡིག་ལི་བེད་སྤྱོད།');
```

`segment(text, options?) → Token[]`

| Field | Meaning |
|---|---|
| `text` | Exact slice of the input. A word keeps the tsheg that follows it. |
| `start`, `end` | UTF-16 offsets: `input.slice(start, end) === text`. |
| `kind` | `word`, `particle` (གི ལ ནས དང … standing alone), `unknown` (Tibetan letters that are no word: a misspelling, a name, a missing tsheg), `punctuation`, `number`, `space`, `other` (any other script). |
| `known` | True when the word, without its fused particle, is in the dictionary. A guessed word (section 3) is `word` with `known: false`. |
| `affix` | Set when the last syllable carries a fused particle (འི ས ར འམ འང འོ): its `text`, `start`, `end`. |

Promises:

- **Lossless for any input.** The token texts joined give the input back, also for empty text, lone
  surrogates, control characters, text with no Tibetan at all. Tested on the 734 reviewed inputs and on
  random strings.
- **Never throws.** A non-string is turned into a string.
- **No normalisation of the text.** Only the key used to look a word up is normalised (NFC). Offsets are
  always offsets in what the user typed.
- **Close to linear time.** A 773,345-character string takes 126 ms.

**Fused particles: one token with an `affix` field** is the default. Reason: a consumer that only wants
words gets one token per written word and loses nothing, and a rule that needs the particle reads `affix`.
`splitAffixes: true` gives the particle as its own token for rules that walk word by word.

## 3. Design

1. **Chunks.** The text is cut into runs of Tibetan letters, punctuation, digits, spaces and other scripts.
   Only Tibetan letter runs go further. A shad or a space always ends a word.
2. **Syllables.** A run is cut at each tsheg.
3. **Best path (Viterbi).** Every way to group the syllables into words has a cost; the cheapest wins.
   - A dictionary word costs `−ln(how often the word is in the train text)`.
   - A syllable that is no word costs a fixed 16.
   - A group of 2 to 4 syllables that is in no list can be **guessed** as a word. The cost comes from how
     often each syllable stands first, in the middle or last in train words, plus a fee of 3, 6 or 9. A
     syllable that was never seen takes no part, so a typo cannot pull its neighbours into a wrong word.
   - The last syllable of a word is also tried as stem + fused particle. ས and ར are only tried after an
     open syllable (ང + ས, not ཟས + ས), and a dropped འ is put back for the lookup (མཐའི → མཐའ + འི).
4. **Tokens.** Offsets come from the syllable positions in the input, never from rebuilt text.

The dictionary (`data.ts`, generated) is one string: sorted words with shared prefixes stored once, one
character of cost per word, and three characters of position cost per syllable. It is read into two maps on
first use.

### Where the words come from

`tools/tibetan-segmenter/build-dictionary.ts` builds `data.ts`. `--check` fails when `data.ts` is out of
date. Sources and licences: `backend/src/utils/tibetan/segmenter/NOTICE.md`.

| Source | Use |
|---|---|
| Nanhai corpus, **train files only** (Esukhia, CC-BY-4.0) | Word counts, syllable position counts, which pairs are written as one word |
| botok-data `general` pack word lists | Words that the corpus does not have |
| botok-data 2019: `mgd` (Monlam Grand Dictionary word list), `tc`, `verbs` | The same |

Rules of the build:

- A corpus word must be seen twice, or once and also be in a word list.
- A word of two or more syllables is kept only if the corpus writes its syllables as one word in at least
  35% of the places they stand together (50% when it ends in a case particle). This one rule is worth 2.9 F1.
- A word that is only in a word list is kept up to three syllables, and dropped when the corpus always
  writes its syllables apart.
- Forms with a fused particle (དེའི, ངས) are not stored as words when the corpus marks the particle in half
  of the cases or more. Pronoun + case particle is never stored.

## 4. Known limits

- **The gold standard has two conventions.** ཡིན་ན, ནང་ལ, དེ་ནི and many others are one word in some files
  and two in others. About half of the remaining disagreements are of this kind, and no segmenter can be right
  in both. A second, different model stops at the same score (90.7). RESULTS.md section 4.
- **Names and new compounds.** Words in no list are guessed. Four-syllable personal names are often cut
  2 + 2 (བློ་བཟང་ཆོས་སྒྲོན), foreign names are cut into syllables (ལི་ཆུའུ་ཧྥང). A name list would help.
- **Compound numbers in words** (བཞི་བཅུ་ཞེ་དགུ) are cut into pieces. Rare.
- **Modern and spoken Tibetan only is measured.** Nanhai is modern writing and transcribed speech. Classical
  and Buddhist texts were not measured. The word lists cover them, the counts do not.
- **No part of speech.** The segmenter does not say noun or verb. `particle` is a fixed list.
- **Misspelled text.** A misspelled syllable becomes one `unknown` token and the words around it are still
  found. A missing tsheg (བཀྲཤིས) gives one unknown token; it is not split into the two intended syllables.
- **Fused ས and ར are ambiguous** in a few words (a noun that ends in ས that is not in the dictionary can
  be read as stem + ས). `known` is false for the stem then.
- **Comparison with botok is as-is.** We did not retrain botok on Nanhai.

## 5. What an open-source release needs

1. **Licence text for the code** (owner picks: MIT or Apache-2.0) and a LICENSE file.
2. **Data licences in writing.** Today the right to use botok-data, `mgd` and `tsikchen` rests on the owner's
   decision of 2026-12-03 (quoted in NOTICE.md). A public release should have this in writing from Esukhia /
   OpenPecha, because botok-data has no LICENSE file and `tsikchen` and `mgd` come from printed dictionaries.
3. **CC-BY credit for Nanhai** in the released package (it is in NOTICE.md).
4. **Own package**: move the folder and `tools/tibetan-segmenter/` to a repository, add `package.json`, a
   build to ESM + CommonJS, and the tests. The folder imports nothing from Yigly, so this is a copy.
5. **The benchmark scripts** and the file-hash split, so others can repeat the numbers.
6. **Decide what to do about the two conventions**: publish the 35% rule as is, or offer a switch
   ("join word + particle" on or off).
