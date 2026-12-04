# Tibetan word segmenter: results on the Nanhai corpus

Measured on 2026-12-04. Code: `backend/src/utils/tibetan/segmenter/`. Design and API:
[`docs/ai-models/TIBETAN-SEGMENTER.md`](../../../docs/ai-models/TIBETAN-SEGMENTER.md).
The October research (botok or our own?) is in [`REPORT.md`](REPORT.md).

## 1. Result on the held-out test files

Test split: 194 files, 13,085 sentences, 129,401 gold words, 760,261 characters. Run once, after all
settings were fixed on the dev split.

| System | Precision | Recall | **F1** | Sentences fully right |
|---|---|---|---|---|
| **New segmenter** | 90.02 | 90.52 | **90.27** | **58.45%** |
| October prototype (`segment.mjs`, botok word list, greedy) | 69.58 | 81.52 | 75.08 | 25.96% |
| botok 1.1.7 (Python, `general` pack) | 70.14 | 81.82 | 75.53 | 26.50% |

The same run, scored in two other ways:

| System | F1, fused particles as own words | Sentences right | F1, particles normalised | Sentences right |
|---|---|---|---|---|
| **New segmenter** | **90.30** | **56.33%** | **91.83** | **62.86%** |
| October prototype | 65.49 | 16.66% | 77.90 | 30.10% |
| botok 1.1.7 | 75.40 | 23.79% | 78.35 | 30.72% |

- **F1** is on words: a word counts as right only when its start and its end are both where gold has them.
- **Fused particles as own words**: རིག་པའི counts as two words, རིག་པ + འི. The prototype does not mark
  fused particles at all, so it loses every such word in this score. That is a missing feature, not a
  convention.
- **Particles normalised**: before scoring, a final case or clause particle (གི ཀྱི གྱི ཡི གིས ཀྱིས གྱིས
  ཡིས སུ རུ ཏུ དུ ན ལ ནས ལས ཀྱང ཡང འང ནི དང ཏེ སྟེ) is cut off every word, in gold and in every system's
  output alike. This removes one known inconsistency of the corpus (section 4).

Dev split, for comparison (203 files, 12,791 sentences, 125,359 words): new 90.39 / 59.21%, prototype
74.77 / 25.50%, botok 75.31 / 25.91%. Dev and test agree, so the settings are not over-fitted to dev.

### Why botok and the prototype score low here: different conventions and an older word list

This is not a fair fight and should not be read as "botok is bad". The gold standard follows the Nanhai
conventions, and the new segmenter learned them from the train files. botok follows its own.
On the dev files botok cuts a gold word into pieces 19,374 times and joins gold words only 824 times:

| What gold writes as one word | botok output | Times (dev) |
|---|---|---|
| Plural and pronoun forms: ང་ཚོ, དེ་ཚོ, ཁྱེད་རང | ང + ཚོ, དེ + ཚོ, ཁྱེད + རང | 203, 206, 92 |
| Negation + verb: མ་རེད, མི་འདུག | མ + རེད, མི + འདུག | 223, 114 |
| Spoken words: ཨ་ནི, དེ་འདྲ, རྒན་ལགས | ཨ + ནི, དེ + འདྲ, རྒན + ལགས | 417, 206, 66 |
| Verb + ན / དུས / མཁན: ཡིན་ན, ལབ་དུས, བྱེད་མཁན | ཡིན + ན, ལབ + དུས, བྱེད + མཁན | 257, 47, 32 |
| Modern words not in its list: གློག་བརྙན, སྲོལ་རྒྱུན, འགྲན་བསྡུར | two syllables each | 52, 45, 41 |

The prototype uses botok's word list and copies botok's behaviour (the October report measured F1 0.995
between the two), so it scores the same. On the older 1,752 strings (benchmark inputs) the new segmenter
agrees with botok's saved output at F1 0.81; that number measures the convention gap, not quality.

## 2. Speed, load time, memory, size

Same PC and same method as the October report (Node 24, median of several runs, ms per 1,000 characters).

| | New segmenter | October prototype | botok 1.1.7 (Python) |
|---|---|---|---|
| Speed, Nanhai test sentences (760 k characters) | **0.147** ms | 0.284 ms | 31.7 ms |
| Speed, the 1,752 strings of the October report (559 k characters) | **0.255** ms | 0.431 ms | 37.3 ms (October) |
| One string of 773,345 characters | 126 ms (160,332 tokens) | – | – |
| Load time | 8 ms import + 25 ms to build the dictionary (compiled JS) | about 10 ms | 0.5 s |
| Memory | heap +6.9 MB, RSS 37 → 59 MB | heap +3 MB, RSS 44 → 52 MB | RSS 230 → 257 MB |
| Dictionary | 55,299 words + 4,193 syllable rows: **190 KB gzip** (194,471 bytes; 611 KB as UTF-8 text) | 156 KB gzip (31.8 k words) | 13 MB on disk |
| Words found in the dictionary, 1,752 strings | 97.4% of Tibetan tokens | 92.7% | – |

The new segmenter is about 200 times faster than botok and about twice as fast as the prototype, with a
dictionary that is 1.7 times larger in words. Commands: `nanhai-eval.ts --speed`, `measure-load.ts`,
`run_botok_nanhai.py`.

## 3. Method

- **Gold data**: Nanhai corpus, `Esukhia/Corpora` (© Esukhia, CC-BY-4.0), 1,894 files of modern writing and
  transcribed speech, segmented into words by hand. Not in this repository.
- **Split**: by a hash of the file name (FNV-1a mod 10): bucket 0 = test (194 files), 1 = dev (203),
  2–9 = train (1,497). Whole files, so no sentence of a test text is ever seen in training.
  Code: `tools/tibetan-segmenter/corpus.ts`.
- **Train** gives the word counts in the dictionary. **Dev** was used to choose settings and for the
  error analysis. **Test** was run once at the end; no setting was changed after that run.
- **Running text**: the corpus stores words separated by spaces with final tshegs removed. The scripts
  rebuild running text (tsheg between words, shad kept, fused particles fused back) and keep the gold word
  ends as character offsets. A sentence ends at a shad. Every system gets the same sentence strings.
- **One trap we fell into and fixed**: the corpus writes a fused particle in two ways, ང-འི and ང འི
  (about 4 in 10 are the second way). Our first loader turned ང འི into the text ང་འི་, which no one
  writes. The loader now fuses both back to ངའི. All numbers in this file are from the fixed loader.
- **Scoring** looks only at Tibetan words: punctuation, digits and other scripts are left out for every system.
- **botok**: `pip install botok` (1.1.7, Python 3.14) worked; `WordTokenizer().tokenize(text, split_affixes=True)`.
  In 4 of the 13,085 test sentences botok's tokens do not join back to the input; they are scored as they are.

## 4. The gold standard is not fully consistent

Different files were segmented by different people. The same two syllables are one word in some files and
two words in others. Share of "written as one word" in the train files, by part of the corpus:

| Pair | Amdo writing | Lhasa writing | Other writing (C-D-PD) | Prompted speech (K-J) | Natural speech (K-R) |
|---|---|---|---|---|---|
| ཡིན་ན | 4 of 73 | 18 of 137 | 149 of 169 | 1,391 of 1,707 | 308 of 375 |
| ཐོག་ནས | 2 of 36 | 7 of 83 | 11 of 19 | 121 of 131 | 12 of 14 |
| ནང་ལ | 0 of 20 | 0 of 38 | 39 of 129 | 39 of 363 | 84 of 223 |
| མཉམ་དུ | 21 of 50 | 70 of 75 | 83 of 274 | 21 of 122 | 23 of 52 |
| རང་གི | 1 of 212 | 0 of 236 | 146 of 542 | 19 of 211 | 14 of 80 |

A segmenter sees only the text, not who segmented the file, so it cannot be right in both kinds of file.
This puts a ceiling on any score. As a check we trained a different kind of model on the same train
files, a classifier that decides "word boundary or not" between two syllables from the two syllables on
each side. It reaches F1 90.7 on dev; the shipped segmenter reaches 90.4. Two very different methods
stopping at the same place says the rest is mostly in the data. By part of the corpus, dev F1 runs from
about 87.5 (Amdo, Kham and Central writing) to 93.5 (prompted speech).

## 5. What was tried, and what each step is worth (dev split)

`nanhai-ablation.ts` rebuilds the dictionary with one thing changed.

| Variant | Words | gzip KB | P | R | F1 | Sentences right | F1 (normalised) |
|---|---|---|---|---|---|---|---|
| **Shipped settings** | 55,299 | 190 | 90.11 | 90.66 | **90.39** | 59.21 | 91.89 |
| Word lists only, no corpus counts (every word costs the same, no guessing) | 59,174 | 205 | 73.45 | 82.74 | 77.82 | 29.69 | 80.94 |
| October algorithm (greedy longest match) with the new word list | 55,299 | – | 86.54 | 89.16 | 87.83 | 53.01 | 89.86 |
| October algorithm (its DP mode) with the new word list | 55,299 | – | 86.47 | 89.19 | 87.81 | 52.95 | 89.84 |
| No guessed words | 55,299 | 190 | 86.93 | 90.34 | 88.60 | 54.38 | 90.09 |
| Keep words that the corpus mostly writes apart | 57,848 | 197 | 88.84 | 86.20 | 87.50 | 51.58 | 90.62 |
| Neither of the two | 57,848 | 197 | 86.26 | 85.98 | 86.12 | 48.43 | 89.21 |
| Corpus words only, no dictionary-only words | 24,785 | 99 | 89.91 | 90.55 | 90.23 | 58.69 | 91.75 |
| Keep corpus words seen once | 69,741 | 242 | 90.34 | 90.48 | 90.41 | 59.43 | 91.92 |
| Dictionary-only words of any length | 65,633 | 256 | 90.17 | 90.63 | 90.40 | 59.28 | 91.90 |
| Unseen syllables may join guessed words | 55,299 | 190 | 90.22 | 90.66 | 90.44 | 59.29 | 91.95 |
| Pronoun + case kept as one word where gold does (ངས, ཁོས) | 55,301 | 190 | 90.11 | 90.66 | 90.39 | 59.21 | 91.89 |

What helped, in order of size:

1. **Word counts from hand-segmented text** instead of a bare word list: 77.8 → 86.1. Most of this is
   vocabulary and convention: the corpus has ང་ཚོ, མ་རེད, བཤད་པ as words; the old word list does not.
2. **Dropping words that the corpus mostly writes apart**: +2.9 (87.5 → 90.4). A plain frequency model joins
   ནང་ལ whenever it has seen ནང་ལ as a word even once in ten. Now a word of two or more syllables stays in the
   dictionary only if its syllables are written as one word in at least 35% of the places where they stand
   together (50% when the last syllable is a case particle).
3. **Guessing words that are in no list**: +1.8 (88.6 → 90.4). From the train words we count how often each
   syllable stands first, in the middle or last in a word. Two to four syllables that fit these positions well
   become one word (new compounds; verb + པ / མཁན / རྒྱུ; noun + ཅན / ཚོ).
4. **Frequency-weighted search (Viterbi) instead of greedy longest match**: +0.8 with the same word list and no
   guessing (87.8 → 88.6). The DP mode of the prototype does not use frequencies well and gains nothing.
5. **Fused particles**: a form such as དེའི or ངས is no longer kept as a word of its own when gold marks its
   particle in at least half of the cases; a pronoun + case particle is never kept (ང-ས, ཁོ-ས, དེ-ར). F1 with
   fused particles as own words +0.3. A fused ས / ར is accepted only where Tibetan spelling allows it (after an
   open syllable, or a dropped འ as in མཐར).

Three choices cost a little score and were made for the product, not for the number:

- Corpus words seen once are left out unless a dictionary has them (−0.02 F1, −52 KB gzip).
- Dictionary-only words stop at three syllables (−0.01 F1, −66 KB gzip).
- A syllable that was never seen takes no part in guessing (−0.05 F1). A misspelled syllable then stays one
  `unknown` token and cannot pull its neighbours into a wrong word.

Also tried, not kept: merging a standalone པ / པོ / བ / བོ / མ / མོ or a negation མི / མ by rule (the guessing
step does it better, from counts); a higher or lower cost for an unknown syllable (no effect between 14 and
20); other steps for the guessing cost (within ±0.05).

**Monlam frequencies (2026-12-04), not kept.** The 2019 `entry_data/mgd.tsv` and `tc.tsv` have a frequency column
(76 M and 41 M counts). Giving dictionary-only words a cost from it instead of the flat `dictOnlyCount` (15
settings: weight 0.05–1, floor 0.1–0.5) moved dev F1 by −0.02 to 0.00. Words that the train text never shows are
also rare in the dev text, so their cost hardly matters. The frequencies are used instead to rank spelling
suggestions (`build-syllables.ts`, rule ORTH-20).

## 6. Error analysis (dev split, 7,682 places where output and gold differ)

Kinds of disagreement, from `nanhai-eval.ts --split dev --errors 30`:

| # | Kind | Count | Share | Examples (gold => ours) |
|---|---|---|---|---|
| 1 | We join; gold writes two words here; the dictionary has the pair | 1,878 | 24.5% | མི་ཆུང གཏེ་ལེབ => མི་ཆུང་གཏེ་ལེབ; དེའི རྗེས => དེའི་རྗེས; དེ གཉིས => དེ་གཉིས |
| 2 | We cut a 2-syllable gold word that is not in the dictionary | 968 | 12.6% | འདུག་ད => འདུག ད; བྱེད་བཞིན => བྱེད བཞིན; བྱེད་དགོས => བྱེད དགོས |
| 3 | We join by guessing; gold writes two words | 812 | 10.6% | རུས རྒྱུད => རུས་རྒྱུད; ཚོད ལེན => ཚོད་ལེན; མི བདུན => མི་བདུན |
| 4 | We cut word + ending (པ བ མ མཁན ཅན ཚོ རྒྱུ ཡ) not in the dictionary | 804 | 10.5% | བྱ་རྒྱུ => བྱ རྒྱུ; མེ་ལོང་མ => མེ་ལོང མ; ཐུན་མོང་མ་ཡིན་པའི => ཐུན་མོང མ་ཡིན་པའི |
| 5 | We cut a 3-syllable gold word not in the dictionary (names, compounds) | 676 | 8.8% | སུ་ལ་ཤན => སུ ལ ཤན; བདུད་ལྷ་རྒྱལ => བདུད ལྷ་རྒྱལ; ཡོད་ས་རེད => ཡོད་ས རེད |
| 6 | We cut; gold joins word + particle here | 585 | 7.6% | དེ་ལ => དེ ལ; ནང་ལ => ནང ལ; སྒོ་ནས => སྒོ ནས |
| 7 | Boundary moved (several words on both sides) | 578 | 7.5% | རྒྱག་ཐེངས གཅིག => རྒྱག ཐེངས་གཅིག; བརྙན ལེན་སྟངས => བརྙན་ལེན སྟངས |
| 8 | We cut a 4-syllable gold word not in the dictionary (names, titles, compounds) | 559 | 7.3% | འབའ་འབའ་ལུ་གུ => འབའ་འབའ ལུ་གུ; མི་རིགས་སློབ་འབྲིང => མི་རིགས སློབ་འབྲིང |
| 9 | We join word + particle; gold writes them apart; the dictionary has the pair | 544 | 7.1% | དེ ནི => དེ་ནི; ཡིན ན => ཡིན་ན; བཤད ན => བཤད་ན |
| 10 | We cut a word with a syllable never seen in training (foreign names) | 78 | 1.0% | ལི་ཆུའུ་ཧྥང => ལི ཆུའུ ཧྥང; ངྷཱུ་པེ => ངྷཱུ པེ |
| 11 | We cut a dictionary word; shorter, more frequent words won | 69 | 0.9% | ཡིན་ནས => ཡིན ནས; ལ་ལ => ལ ལ; དེ་ན => དེ ན |
| 12 | We cut negation མི / མ + verb | 55 | 0.7% | མི་ཐུབ => མི ཐུབ; མ་ཡིན => མ ཡིན; མི་འགྲོ => མི འགྲོ |
| 13 | We join three or four gold words; the dictionary has the phrase | 55 | 0.7% | གལ ཡོད མ་རེད => གལ་ཡོད་མ་རེད; བོད རྒྱ དབྱིན གསུམ => བོད་རྒྱ་དབྱིན་གསུམ |
| 14 | We cut a gold word of 5 or more syllables (mantras, long titles, numbers) | 21 | 0.3% | མ་ཎི་པད་མེ་ཧྰུཾ => མ་ཎི པད་མེ་ཧྰུཾ; ཆིག་སྟོང་བརྒྱ་མེད་དྲུག་ཅུ་རེ་གཉིས => four pieces |

Read together:

- Kinds 1, 6, 9, 11, 12, 13 and a good part of 2 (about half of all disagreements) are the two-conventions
  problem of section 4. In each pair one side is right in some files and wrong in others. Kinds 6 and 9 are
  the same pairs seen from both sides (དེ་ལ cut 24 times, དེ་ནི joined 43 times).
- Kinds 3, 4, 5, 8, 10 and 14 (about 38%) are words that are in no list: new compounds, names of people and
  places, long titles. Guessing finds many (it is worth +1.8 F1) and is wrong sometimes (kind 3).
- Kind 7 is mixed.

The 30 most frequent single disagreements (gold => ours, count):

| # | Gold => ours | n | # | Gold => ours | n | # | Gold => ours | n |
|---|---|---|---|---|---|---|---|---|
| 1 | དེ ནི => དེ་ནི | 43 | 11 | དེ ལས => དེ་ལས | 17 | 21 | ཡིན་ནས => ཡིན ནས | 14 |
| 2 | ཡིན ན => ཡིན་ན | 35 | 12 | དེ གཉིས => དེ་གཉིས | 16 | 22 | སུ་ལ་ཤན => སུ ལ ཤན | 13 |
| 3 | བཤད ན => བཤད་ན | 31 | 13 | རྗེས་ལ => རྗེས ལ | 16 | 23 | ལོ གཅིག => ལོ་གཅིག | 13 |
| 4 | མི་ཆུང གཏེ་ལེབ => མི་ཆུང་གཏེ་ལེབ | 28 | 14 | ཡོད ནའང => ཡོད་ནའང | 16 | 24 | བྱས རྗེས => བྱས་རྗེས | 13 |
| 5 | དེ་ལ => དེ ལ | 24 | 15 | བྱས་ནས => བྱས ནས | 15 | 25 | མི་ཐུབ => མི ཐུབ | 13 |
| 6 | ནང་ལ => ནང ལ | 23 | 16 | ཡོད ན => ཡོད་ན | 15 | 26 | ངོས ནས => ངོས་ནས | 13 |
| 7 | ཆེད དུ => ཆེད་དུ | 20 | 17 | འདུག་ད => འདུག ད | 14 | 27 | དེའི སྒང ལ => དེའི་སྒང་ལ | 13 |
| 8 | དེའི རྗེས => དེའི་རྗེས | 19 | 18 | སྔོན་ལ => སྔོན ལ | 14 | 28 | སྐབས དེར => སྐབས་དེར | 12 |
| 9 | མཉམ་དུ => མཉམ དུ | 19 | 19 | མཚོན ན => མཚོན་ན | 14 | 29 | རྐང་རྩེད སྤོ་ལོའི => རྐང་རྩེད་སྤོ་ལོའི | 12 |
| 10 | སྒོ་ནས => སྒོ ནས | 18 | 20 | ཡང ན => ཡང་ན | 14 | 30 | རེད ད => རེད་ད | 12 |

27 of these 30 are a word + particle or word + small word that the corpus writes both ways. Number 4 and 29
are titles that one dev file repeats and that train files write as one word; number 22 is a name.

### What the error analysis led us to fix

| Seen in the errors | Fix | Effect on dev |
|---|---|---|
| ནང་ལ, བྱས་ནས, རང་གི joined although mostly written apart | Keep a multi-syllable word only if it is joined in ≥ 35% of its places (≥ 50% for word + case particle) | F1 +2.9 |
| New compounds and verb + པ / མཁན / རྒྱུ cut into syllables | Guessed words from syllable position counts | F1 +1.8 |
| ངས, དེའི, ཁོས kept as plain words; the checker needs ང + ས | Drop such forms from the dictionary (see point 5 above) | F1 (fused particles as own words) +0.3 |
| ཟསས read as ཟས + ས | Fused ས / ར only after an open syllable | no change in F1; fewer wrong `known` words |
| བཀྲཤིས་བདེ + ལེགས: a missing tsheg pulled the next syllable in | Unseen syllables do not join guessed words | F1 −0.05, accepted |
| Our own loader: ང འི rebuilt as ང་འི་ | Loader fuses particles back (section 3) | all systems re-measured |

Not fixed, with reasons: names of four syllables (བློ་བཟང་ཆོས་སྒྲོན is cut 2 + 2) and foreign names need a
name list or a name model; compound numbers (བཞི་བཅུ་ཞེ་དགུ) need a number rule and are rare; the
two-conventions problem cannot be fixed from text alone.

## 7. How to run

All commands from `backend/`. `$N` is `<Esukhia/Corpora>/Nanhai/CORPUS_TEXT_UTF8SIG`.

```bash
# scores (add --split test only for a final number), speed, error kinds
node -r ts-node/register/transpile-only ../benchmark/research/segmenter/nanhai-eval.ts --nanhai $N --split dev --speed --errors 30
# with the October prototype (its dict.txt.gz is not committed; build it with build-dict.mjs, see REPORT.md)
... --prototype-dict ../benchmark/research/segmenter/dict.txt.gz
# with botok: dump the sentences, run botok, score its output
... --split test --dump test-sentences.json
python ../benchmark/research/segmenter/run_botok_nanhai.py test-sentences.json botok-test.json
... --split test --botok botok-test.json
# what each part is worth (dev)
node -r ts-node/register/transpile-only ../benchmark/research/segmenter/nanhai-ablation.ts --nanhai $N --botok-data <clone> --botok-data-2019 <folder>
# load time and memory
node --expose-gc -r ts-node/register/transpile-only ../benchmark/research/segmenter/measure-load.ts
```
