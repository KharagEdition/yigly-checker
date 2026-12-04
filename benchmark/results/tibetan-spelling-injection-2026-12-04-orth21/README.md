# Spelling injection test: ORTH-21, the server word check

Run 2026-12-04 with `benchmark/scripts/tibetan-spelling-injection-test.mjs --server` (PR #384) on the Esukhia Nanhai
corpus (CC-BY-4.0 © Esukhia; not in this repository). `--server` also turns on what only the server has: the
dictionary-pair ranking of ORTH-20 suggestions and ORTH-21.

```
node benchmark/scripts/tibetan-spelling-injection-test.mjs --dir <Nanhai/CORPUS_TEXT_UTF8SIG> --skip 4000 --limit 3000 --out <name>/heldout --server
```

## Held-out pieces

| Mistake | Count | Right card: main → apps (#385) → server (this) | Missed: main → apps → server |
|---|---|---|---|
| Letter typo that makes a non-word | 2,250 | 183 (8.1%) → 561 (24.9%) → **620 (27.6%)** | 84.4% → 60.4% → **55.1%** |
| Tsheg deleted, non-word | 2,922 | 251 → 267 → **301** | 105 → 54 → **50** |

False alarms (spelling findings on the unchanged pieces): 1.02 → 1.28 → **1.33 per 1,000 words**.

## How the setting was chosen (dev pieces only)

ORTH-21 looks where the segmenter finds no word and tries every attested syllable one key press away. Letter
typos that make a non-word, dev split:

| Setting | Right card | False alarms per 1,000 words |
|---|---|---|
| ORTH-20 only (apps) | 25.7% | 3.95 |
| **Unknown syllables only, gain ≥ 6 (shipped)** | **28.8%** | **4.01** |
| Also guessed words, gain ≥ 6, typed syllable class ≤ 6 | 36.6% | 4.79 |
| Also guessed words, gain ≥ 10 … 18 | 26.5–30.5% | 3.97–4.27 |

Looking inside guessed words (runs the segmenter joins but no list has) finds more typos, but adds about one false
card per extra typo found, mostly on common syllables (ན, མ, པ, བའི) in correct text. It stays off.

What is still missed: a typo that gives another real word, or two real words (དགེ་རྒལ, སྐད་ཡིད, བཀྲ་ཤེས). The
segmenter reads those as correct words; only the meaning of the sentence tells them apart, which is the AI's part.
