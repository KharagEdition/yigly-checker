# Segmenter step 3d: a learned cut / join model on top of the dictionary (2026-12-06)

**Question.** Does a small learned model on top of our dictionary segmenter raise Nanhai test F1 above
90.27? How does the gain compare with writing the gold consistently (#401: 92.79)?

**Answer.**
- **Yes, by +1.1 F1** on the gold as it is (90.27 → 91.39), with whole sentences right 58.4% → 61.7%.
- **The gain adds to the consistent-writing gain** rather than repeating it: consistent writing plus the
  model gives **93.98** (sentences right 71.9%), against 92.79 for consistent writing alone.
- **Cost:** the model is 0.9–2.9 MB gzipped, and segmenting is about 7–9× slower (still about 1 ms per
  1,000 characters).

Measure only: nothing here changes the app.

## What the model is

At every syllable boundary inside a run of Tibetan letters, an averaged perceptron decides **cut** or
**join**. Its features:
- the syllables at −2…+1 and their pairs and triples;
- each syllable's class: particle, not in the model, or other;
- whether the dictionary segmenter cut there, alone and combined with the syllables;
- the length of the dictionary's word on each side;
- whether the joined pair, or the triple on either side, is a dictionary word, and at what cost.

It is plain TypeScript with no new dependency ([`boundary.ts`](boundary.ts)).

**Jackknife.** Our dictionary is built from the train part, so on train it looks better than it is. The
model therefore learns from train features that come from 5 dictionaries, each built without the
fifth of the files it is learning from. This helped on dev in every setting (+0.2–0.3 F1).

**What was chosen on dev, and how test was used.** Feature set, jackknife, epochs and pruning were all
chosen on dev. Test was scored once with the chosen setting.

## Results (Nanhai test, 13,085 sentences)

| Gold the model learns from and is scored on | Segmenter | F1 | F1, particles normalised | Whole sentences right |
|---|---|---|---|---|
| As written (raw) | dictionary only, today | 90.27 | 91.83 | 58.4% |
| As written (raw) | **+ learned model** | **91.39** | 92.87 | 61.7% |
| Consistent (#401 rewrite) | dictionary rebuilt from consistent train (#401 "C") | 92.79 | 93.39 | 68.0% |
| Consistent (#401 rewrite) | **+ learned model** | **93.98** | 94.41 | 71.9% |

**Does the model just learn the majority writing?** No. Each model was also scored on the other gold,
over the 13,073 sentences whose rebuilt text is the same in both; 12 differ by one tsheg and were left
out.

| Trained on | Scored on raw gold | Scored on consistent gold |
|---|---|---|
| Today's dictionary only | 90.28 | 92.29 |
| Raw-trained model | 91.41 | 92.92 |
| Consistent-trained model | 91.38 | 93.99 |

On raw gold, the model trained on consistent gold is as good as the one trained on raw gold (91.38 vs
91.41). So the model's gain is mostly about **real ambiguity** that the dictionary decides badly, not
about the corpus's mixed writing. Consistent writing and the model each give a gain of their own, and
the two add up.

**Dev, F1 by setting.** The best epoch of 8 is shown; per-epoch values are in
[`results/summary.json`](results/summary.json).

| Features | Raw | Raw, jackknife | Consistent | Consistent, jackknife |
|---|---|---|---|---|
| dictionary only (base) | 90.39 | | 93.35 | |
| context only | 91.02 | 91.29 | 94.13 | 94.42 |
| context + dictionary cut | 91.25 | 91.49 | 94.29 | 94.53 |
| all features | 91.23 | **91.50** | 94.31 | **94.54** |

Chosen: all features with jackknife; 6 epochs for raw, 4 for consistent.

## Size and speed

| | Raw | Consistent |
|---|---|---|
| Model, every weight | 567k features, 3.5 MB gzipped | 437k, 2.6 MB |
| Model chosen (within 0.1 dev F1 of the full model) | drop \|w\|<0.5: 465k, **2.9 MB** | drop \|w\|<1: 139k, **0.9 MB** |
| Smaller: drop \|w\|<2 | 82k, 0.56 MB, dev −0.5 | 31k, 0.20 MB, dev −0.5 |
| Smaller still: drop \|w\|<4 | 8k, 54 KB, dev −3.1 (below the dictionary alone) | 3k, 21 KB, dev −4.4 |
| ms per 1,000 chars, dictionary only | 0.139 | 0.141 |
| ms per 1,000 chars, + model | 1.25 | 0.93 |

The speed measure covers the whole path: dictionary segmenter, features and decision. The features are
built as strings and looked up in a Map, so a numeric (hashed) form would be several times faster; it
was not tried. The model is far too big for the mobile and extension rules bundle (the segmenter was
already kept out of it at +611 KB). It would be backend-only, like the segmenter itself.

## Errors still left (consistent gold + model, test)

| Kind of pair (by its last syllable) | Gold cuts, model joins | Gold joins, model cuts |
|---|---|---|
| other compound | 2,023 | 2,668 |
| la-don / ablative | 81 | 248 |
| negation + verb | 139 | 101 |
| nominaliser | 124 | 96 |
| verb + auxiliary | 43 | 79 |
| connective / topic | 21 | 73 |
| genitive / ergative | 10 | 64 |
| plural ཚོ / རྣམས | 4 | 16 |

- **Compounds and names are about 80% of what is left.** The top pairs are syllables of names and
  Sanskrit words that the corpus writes as one word (ཐལ་འཛར, དྷེ་བཟང, གན་དྷེ, ཎི་པདྨེ), and number words
  (དྲུག་ཁྲི, ཁྲི་སྐོར).
- **Particle questions are nearly gone** once the gold is consistent: la-don, connective and genitive
  together leave about 500 boundaries, against about 1,400 with raw gold.

[`results/summary.json`](results/summary.json) has the top 40 pairs: two syllables and a count each, no
corpus text.

## Recommendation

**Don't ship the model yet.** First ship the consistent writing (#401) once the reviewer answers
questions 23–30, then add the model on the backend if it still pays.

Why:
- The model's +1.2 F1 is real and adds to the convention gain. But it learns from whatever convention the
  gold uses, so training it now would freeze the corpus's convention before the reviewer has chosen ours.
- It costs 1–3 MB of weights and about 1 ms per 1,000 characters.

Next steps, in order:
1. Settle the convention with the reviewer.
2. Retrain on the rewritten gold. Use hashed numeric features and keep the \|w\|≥2 cut (about 0.2 MB, −0.5
   F1) unless the full model's extra 0.5 is worth 0.7 MB.
3. Check it on the real-text sheet (#400) before it goes into the rules path.
4. The rest of the errors are names and compounds. Those need a modern names / terms list (the Wikidata
   test), not a bigger model.

## Run

From `backend/`. The corpus and botok-data are not in the repo; see `tools/tibetan-segmenter/README.md`.

```bash
node --max-old-space-size=8192 -r ts-node/register/transpile-only \
  ../benchmark/research/segmenter/model-2026-12-06/boundary.ts \
  --nanhai <Corpora>/Nanhai/CORPUS_TEXT_UTF8SIG --botok-data <botok-data> --botok-data-2019 <botok-data-2019> \
  --work <folder outside the repo> --out ../benchmark/research/segmenter/model-2026-12-06/results
```

It takes about 11 minutes and 8 GB of heap. `QUICK=1` is a 20-second smoke run on a small train slice.
[`convention.ts`](convention.ts) is a trimmed copy of #401's pair finder and gold rewriter. Import it from
`convention-2026-12-05/` once #401 is merged.
