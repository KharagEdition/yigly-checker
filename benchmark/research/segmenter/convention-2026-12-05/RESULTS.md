# Segmenter step 3b: one writing convention — how much it is worth, and what to decide

Date 2026-12-05. Data: Esukhia Nanhai corpus (CC-BY-4.0), the same train / dev / test split as the
segmenter (`tools/tibetan-segmenter/corpus.ts`). Script: `convention.ts`. Results: `results/`.

## The problem

Nanhai was cut by many people. The same pair is one word in one file and two in another:
ནང་དུ is written as one word 189 times and as two (ནང དུ) 1,146 times; ཡིན་ན 2,046 times as one and 309
times as two. No segmenter can match both, so part of the "errors" on the test set are not errors.

| | |
|---|---|
| Gold words in train + dev | 1,059,593 |
| Pairs written both ways (at least 8 times in all) | 4,386 |
| Words written the less common way | 24,615 (2.3%) |

By kind (`kindOf`, a rough grouping by the last syllable):

| Kind | Pairs | Words written the less common way |
|---|---|---|
| Other compounds (numbers, demonstratives, verb + ད / དུས …) | 3,080 | 13,357 |
| La-don / ablative (ན ལ དུ ནས ལས …) | 539 | 6,634 |
| Verb + auxiliary (དགོས རྒྱུ རེད སོང …) | 204 | 1,687 |
| Nominaliser (པ བ པོ མོ …) | 326 | 1,238 |
| Connective / topic (ནི ཡང ཀྱང …) | 77 | 823 |
| Genitive / ergative | 43 | 392 |
| Negation + verb | 99 | 330 |
| Plural ཚོ / རྣམས | 18 | 154 |

## What one convention is worth (measured)

As a stand-in for a real convention, every pair is written its **more common way** (counted on train +
dev only, never on test), in train, dev and test. Then:

| Run | F1 | Whole sentences right | F1, particles normalised |
|---|---|---|---|
| A. Today | 90.27 | 58.4% | 91.83 |
| A2. Rebuilt from the original train (check: equals A) | 90.27 | 58.4% | 91.83 |
| B. Today's model, test written consistently | 92.28 | 65.8% | 92.96 |
| C. **Rebuilt from consistent train, consistent test** | **92.79** | **68.0%** | 93.39 |

**+2.5 F1 and about one sentence in ten more cut fully right.** Most of it (B, +2.0) is the test
itself becoming fair; retraining on consistent text adds +0.5. A linguist's convention will differ from
"the more common way" in places, so take +2.5 as the size of the effect, not the final number.

What users would notice: the rules that need words (la-don after a noun, a verb before an auxiliary)
see the same cut every time, instead of depending on which writer's habit the dictionary learned.

## Decide by rule, not by pair

Pair by pair is slow: the top 300 pairs cover only 48% of the inconsistent words, the top 1,000 cover
72%. So we ask the reviewer for **one rule per kind**, plus the exceptions they know.
`results/convention-pairs-top200.csv` lists the 200 pairs that matter most, for checking the rules
against, with an empty `your_choice` column.

Questions (counts: written together / apart in Nanhai):

1. **La-don and ablative after a word** (ནང་དུ 189/1146 · ནང་ལ 190/809 · དེ་ལ 206/1134 · མཉམ་དུ 263/491 ·
   ཆེད་དུ 249/231). Always apart? Which ones are fixed words that stay together (ཡིན་ན "if" 2046/309,
   ཡོད་ན 491/193, བཤད་ན 295/192)?
2. **Topic and connective ནི ཡང ཀྱང** (དེ་ནི 631/332 · འདི་ནི 391/56 · དེ་ཡང 568/48 · ཡིན་ཡང 266/23).
   Apart, or together after a demonstrative and in ཡིན་ཡང "although"?
3. **Verb + auxiliary** (བྱེད་དགོས 86/521 · འགྲོ་དགོས 62/210 · བྱེད་རྒྱུ 134/96 · རེད་འདུག 39/291).
   Apart always?
4. **Genitive / ergative after རང and ཞིག** (རང་གི 169/904 · ཞིག་གིས 58/536). Apart always?
5. **Nominalisers in set phrases** (ལ་སོགས་པ 240/31 · དཔེ་ཡག་པོ 82/38 · ཞེས་བྱ་བ 29/27). Which stay one word?
6. **Number and demonstrative words** (དེ་གཉིས 155/112 · ཁོང་གཉིས 58/73 · སྐབས་དེར 214/105 ·
   ཐེངས་འདིའི 59/134). Apart from the noun?
7. **Final ད / དུས after a verb** (རེད་ད 453/114 · འདུག་ད 129/119 · བྱེད་དུས 142/57). Together or apart?
8. **Plurals** (དེ་ཚོ 1436/28 · ང་རང་ཚོ 38/33 · མི་རྣམས 36/226). ཚོ / རྣམས with the word or apart?

The suggestions in `tools/tibetan-segmenter/REAL-TEXT.md` (particles apart, fused particles on their
word, ཚོ with its word, fixed words together) are the defaults until the reviewer answers.

## Next, once the rules are answered

1. Write them as `tools/tibetan-segmenter/convention.ts` (rules by kind + an exception list).
2. Apply them to Nanhai at build time (`rewriteGold` here does the same for the majority stand-in), rebuild
   `data.ts`, and check: Nanhai F1 (consistent test), the real-text sheet (3a), and the rule engine's
   held-out sweep (no new false cards).
3. Use the same rules in the real-text review guide, so the reviewer's sheet and the training text agree.

## How to run

From `backend/`, about 3 minutes. The corpus and botok-data are not in the repository (see
`tools/tibetan-segmenter/README.md`); `--work` receives the rewritten corpus and must be outside the repo.

```bash
node --max-old-space-size=6144 -r ts-node/register/transpile-only \
  ../benchmark/research/segmenter/convention-2026-12-05/convention.ts \
  --nanhai <Corpora>/Nanhai/CORPUS_TEXT_UTF8SIG --botok-data <botok-data> --botok-data-2019 <botok-data-2019> \
  --work <folder outside the repo> --out ../benchmark/research/segmenter/convention-2026-12-05/results
```

The committed results hold counts and word pairs only, no corpus sentences. Pair list derived from
Nanhai, © Esukhia, CC-BY-4.0.
