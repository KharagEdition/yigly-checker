# Tibetan keyboard benchmark: Yigly vs MonlamAI

Run on 2026-11-01. Reproduce with `python -m bench.run` and then
`python -m bench.report` (see README).

## Headline

On all three held-out sets, measured through the shipped Swift engine:

| | Yigly | Best Monlam model |
|---|---|---|
| **Web**: top-3 next syllable | **38.1%** | 33.0% (neural) |
| **Web**: keystroke savings | **49.0%** | 45.7% (neural) |
| **Literary**: top-3 / keystroke savings | **38.3% / 49.8%** | 34.1% / 47.1% (neural) |
| **Speech**: top-3 / keystroke savings | 40.0% / 47.5% | **43.7% / 49.4%** (neural; likely trained on this source, see caveat 1) |
| Autocorrect: non-word typos fixed | **53–59%** | none (no autocorrect) |
| Autocorrect: wrong fixes / false autocorrects on clean text | 1.8–2.6% / ≤0.1% | — |
| Right syllable in the bar for a typo | **54–64%** | 9–22% (n-gram) |
| On-device payload | **11.0 MB** | 27.1 MB (n-gram), 28.6 MB (neural), 55.7 MB (hybrid) |
| Latency p95: keystroke / commit | 0.56 ms / 4.13 ms | neural 4.3 ms per syllable (C, same machine) |

Yigly's 3-gram beats Monlam's 4-gram by 15–17 top-3 points on web and
literary text. It also beats their 7M-parameter transformer by 4–5 points, at
under half the size and with no neural runtime. On speech transcripts,
Monlam's neural model is 3.7 points ahead. That is the domain its vocabulary
shows it was trained on, and probably the very source our speech test comes
from.

## Results

| Test set | System | Top-1 | Top-3 | Keystroke savings |
|---|---|---|---|---|
| web (40,007 syl.) | yigly | 23.2% | 38.1% | 49.0% |
| web (40,007 syl.) | monlam-ngram | 12.4% | 21.5% | 38.1% |
| web (40,007 syl.) | monlam-neural | 19.0% | 33.0% | 45.7% |
| web (40,007 syl.) | monlam-hybrid | 17.4% | 31.1% | 44.8% |
| web (40,007 syl.) | monlam-dictionary | 0.0% | 0.0% | 23.4% |
| speech (20,006 syl.) | yigly | 24.3% | 40.0% | 47.5% |
| speech (20,006 syl.) | monlam-ngram | 22.7% | 35.6% | 44.5% |
| speech (20,006 syl.) | monlam-neural | 26.9% | 43.7% | 49.4% |
| speech (20,006 syl.) | monlam-hybrid | 26.7% | 43.4% | 49.3% |
| speech (20,006 syl.) | monlam-dictionary | 0.0% | 0.0% | 21.1% |
| lit (15,001 syl.) | yigly | 23.0% | 38.3% | 49.8% |
| lit (15,001 syl.) | monlam-ngram | 13.3% | 23.4% | 40.1% |
| lit (15,001 syl.) | monlam-neural | 19.9% | 34.1% | 47.1% |
| lit (15,001 syl.) | monlam-hybrid | 18.3% | 32.3% | 46.5% |
| lit (15,001 syl.) | monlam-dictionary | 0.0% | 0.0% | 23.4% |

| Test set | Typos | System | Autocorrect recall | Wrong fixes | Non-word recall (n) | In bar top-3 | False autocorrect (clean) |
|---|---|---|---|---|---|---|---|
| web | keyboard (3158) | yigly | 30.1% | 2.0% | 52.7% (1792) | 57.6% | 0.1% of 3158 |
| web | keyboard (3158) | monlam-ngram | 0.0% | 0.0% | 0% (no autocorrect) | 8.9% | 0.0% of 3158 |
| web | keyboard (3158) | monlam-dictionary | 0.0% | 0.0% | 0% (no autocorrect) | 4.2% | 0.0% of 3158 |
| web | tispell (3158) | yigly | 35.4% | 1.8% | 52.7% (2112) | 63.7% | 0.1% of 3158 |
| web | tispell (3158) | monlam-ngram | 0.0% | 0.0% | 0% (no autocorrect) | 14.2% | 0.0% of 3158 |
| web | tispell (3158) | monlam-dictionary | 0.0% | 0.0% | 0% (no autocorrect) | 13.0% | 0.0% of 3158 |
| speech | keyboard (2135) | yigly | 28.5% | 2.5% | 53.4% (1137) | 53.7% | 0.0% of 2135 |
| speech | keyboard (2135) | monlam-ngram | 0.0% | 0.0% | 0% (no autocorrect) | 12.2% | 0.0% of 2135 |
| speech | keyboard (2135) | monlam-dictionary | 0.0% | 0.0% | 0% (no autocorrect) | 4.3% | 0.0% of 2135 |
| speech | tispell (2135) | yigly | 33.5% | 2.6% | 54.6% (1308) | 60.3% | 0.0% of 2135 |
| speech | tispell (2135) | monlam-ngram | 0.0% | 0.0% | 0% (no autocorrect) | 21.8% | 0.0% of 2135 |
| speech | tispell (2135) | monlam-dictionary | 0.0% | 0.0% | 0% (no autocorrect) | 15.4% | 0.0% of 2135 |
| lit | keyboard (961) | yigly | 31.1% | 2.5% | 56.0% (525) | 58.3% | 0.0% of 961 |
| lit | keyboard (961) | monlam-ngram | 0.0% | 0.0% | 0% (no autocorrect) | 10.9% | 0.0% of 961 |
| lit | keyboard (961) | monlam-dictionary | 0.0% | 0.0% | 0% (no autocorrect) | 4.3% | 0.0% of 961 |
| lit | tispell (961) | yigly | 38.4% | 1.8% | 59.2% (622) | 64.1% | 0.0% of 961 |
| lit | tispell (961) | monlam-ngram | 0.0% | 0.0% | 0% (no autocorrect) | 17.9% | 0.0% of 961 |
| lit | tispell (961) | monlam-dictionary | 0.0% | 0.0% | 0% (no autocorrect) | 13.5% | 0.0% of 961 |

By error kind (Yigly, all test sets pooled): autocorrect recall / in bar top-3

| Kind | n | Autocorrect | Bar top-3 |
|---|---|---|---|
| keyboard: proximity | 1905 | 33.7% | 46.1% |
| keyboard: silent | 1112 | 18.1% | 55.3% |
| keyboard: sound | 1457 | 18.5% | 28.9% |
| keyboard: stacking | 312 | 64.7% | 91.7% |
| keyboard: tsheg | 1468 | 37.0% | 90.3% |
| tispell: delete | 1366 | 13.1% | 53.5% |
| tispell: homomorphic | 1226 | 19.7% | 31.9% |
| tispell: insert | 1930 | 41.7% | 78.4% |
| tispell: swap | 759 | 38.9% | 52.4% |
| tispell: tall_short | 973 | 70.1% | 90.8% |

Yigly latency (worst set): keystroke p95 0.56 ms, commit (autocorrect) p95 4.13 ms; peak RSS 72 MB (process baseline 22 MB).

Sizes: yigly 11.0 MB, monlam-ngram 27.1 MB, monlam-neural 28.6 MB, monlam-hybrid 55.7 MB, monlam-dictionary 2.4 MB

Memory: resident size grows by about 15 MB when the model is loaded (22.5 →
37 MB). That covers the mapped pages touched and the syllable index;
loading takes about 50 ms. The 72 MB peak includes the benchmark's own
buffers of queries and answers.

Autocorrect tuning, on dev typos only. The shipped default is margin 4.0.

| Margin (nats) | Keyboard recall / wrong | TiSpell recall / wrong |
|---|---|---|
| 2 | 35.9% / 2.6% | 40.8% / 3.2% |
| 3 | 33.2% / 2.0% | 38.3% / 2.6% |
| **4 (default)** | 29.7% / 1.5% | 34.5% / 2.1% |
| 5 | 25.8% / 0.8% | 30.5% / 1.7% |

## What was compared

| System | What it is | On-device payload |
|---|---|---|
| **yigly** | This work. Syllable 3-gram (interpolated modified Kneser-Ney, pruned to 1.2M bigrams and 1.5M trigrams, 8-bit quantized), syllable and word completion, noisy-channel autocorrect. Measured through the **Swift engine itself** (YiglyCore, release build, `swift-bench`). | 11.0 MB |
| monlam-ngram | Monlam gen 2 default. Syllable 4-gram with absolute discounting, vocabulary 15,296. | 27.1 MB |
| monlam-neural | Monlam gen 2 transformer. 4 layers, d=256, vocabulary 16,384, 7.09M fp32 parameters. | 28.6 MB |
| monlam-hybrid | 0.6 × neural + 0.4 × n-gram. | 55.7 MB |
| monlam-dictionary | Monlam gen 1. Prefix completion by frequency, then edit distance 1, over a 72,840-entry dictionary. | 2.4 MB |

Monlam's models were run locally, for evaluation only, through our own loader
(`bench/monlam.py`). We reimplemented their file formats and inference from
their Android sources. As a check, the reimplemented transformer gets 43.8%
top-3 on our speech test, against 45.0% in Monlam's own report. No Monlam file
is in this repository.

## Method

**Test sets.** Each is a deterministic sample of held-out runs. A *run* is
the text between two shads, digits or newlines, which is the context a
keyboard actually has.

- **web**: 40k syllables from FineWeb-2's own `bod_Tibt` test split (web pages from Common Crawl).
- **speech**: 20k syllables of OpenPecha STT transcripts, drawn from the 2% of recordings we held out whole.
- **lit**: 15k syllables from the 10% of Esukhia Nanhai files we held out.

Before any of these were sampled, every training paragraph of 4 or more
syllables that also occurs in any test set was removed (66,782 paragraphs from
FineWeb-2 train, 2,431 from STT). Tuning used `dev` only. The autocorrect
margins were swept on dev typos; test numbers were not consulted. The one
exception: the STT source weight (×2) was chosen as a middle value after a
quick check that ×1, ×2 and ×3 are within 0.5 points of each other on dev.

**Metrics.** Every system gets the same queries.

- *Top-1 / top-3*: the suggestion bar right after a tsheg, compared with the
  next syllable. For a multi-syllable suggestion, its first syllable counts.
- *Keystroke savings*: a simulated user types each run one letter (Unicode
  scalar) at a time. As soon as a bar suggestion equals the next syllable, or
  the next syllables, they tap it: 1 keystroke, and the tsheg comes with it.
  Savings = 1 − keystrokes used / keystrokes needed without suggestions
  (letters + 1 tsheg per syllable). One stacked letter counts as one
  keystroke for every system.
- *Correction*: one synthetic typo per run, in two families (`ylm/typos.py`).
  - **keyboard**: neighbouring key on our layout, stacking slip, silent letter dropped, sound-alike stack, missing tsheg.
  - **tispell**: the TiSpell recipe, reimplemented: random delete, random insert, tall/short, look-alike letter, swap.

  The history before the typo is the correct text.
  - *Autocorrect recall*: the share of typos the system replaces with the right syllable when it is committed.
  - *Wrong fixes*: typos replaced with something else.
  - *In bar top-3*: the right syllable is offered in the suggestion bar.
  - *False autocorrect*: one clean (correct) syllable per run, committed; the share that gets changed.
- *Latency*: per call to the Swift engine, measured inside the benchmark
  process. That process is the `swift:6.0` Linux container on an x86 Windows
  laptop, not a phone. "Keystroke" is `suggestions(for:)` and "commit" is
  `autocorrection(for:)` on space.

## Caveats

1. **Training overlap favours Monlam on speech.** Monlam's neural vocabulary
   is dominated by colloquial speech forms (རེད, འདུག, ཟེར, ཨེ …). This
   strongly suggests training on STT transcripts, probably including the
   OpenPecha STT data our speech test is drawn from. We hold out whole
   recordings from our own training; we cannot know what Monlam held out.
   Treat Monlam's speech numbers as an upper bound.
2. **Web overlap is unknown in both directions.** FineWeb-2's test split is a
   held-out set for *us*. Monlam may have crawled the same sites. Our own
   FineWeb-2 *train* data comes from the same sites, so the web set is
   in-domain for us.
3. **The synthetic typos partly match our error model.** The "keyboard"
   family uses the same error types the corrector scores, so it is the
   optimistic case. "tispell" is closer to an independent test, though our
   look-alike table follows TiSpell's. **There is no real-misspelling test
   set**: OpenPecha `misspelled_data` and `asr-post-edit` return 401 (private
   or removed).
4. **Monlam has no autocorrect** (`isAutocorrectEnabled = false`). Its recall is
   0 by design, and its "in bar" numbers show what its bar offers for the
   misspelled prefix (n-gram prefix fallback, or dictionary edit distance 1).
5. **About 40–47% of the typos are real-word errors**: the typo is itself a
   valid syllable (ཡོད → ཡོས). Autocorrect never replaces a valid syllable, by
   design, so the *non-word recall* column is the fair measure of what it
   can fix.
6. **Latency is not phone latency.** Yigly was measured in Swift on x86
   Linux. Monlam's transformer was measured by compiling its unmodified C
   inference (`NativeTransformer_android.c`, `-O2`) with our timing driver,
   outside the repo: 3.3 ms p50 and 4.3 ms p95 per committed syllable (one
   token pushed plus 16,384 logits). Monlam's n-gram latency was not measured:
   our numpy loader is not representative of their Kotlin code, which rescales
   a 15,296-entry array per order on every syllable.
7. Keystroke counting treats every Unicode scalar as one key. On our layout a
   stacked letter needs Stack + key, so real savings are slightly higher than
   shown for every system alike.
