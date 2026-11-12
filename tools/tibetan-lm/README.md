# tibetan-lm: Tibetan suggestions and autocorrect model for the Yigly keyboard

This folder builds `tibetan.ylm`, an on-device Tibetan model of about 11 MB:

- a syllable 3-gram (interpolated modified Kneser-Ney, pruned, 8-bit quantized),
- a syllable lexicon,
- a multi-syllable word list.

It also benchmarks the model against MonlamAI's keyboard models.

The keyboard-side engine is Swift, in YiglyCore:

- `Predict/TibetanLanguageModel.swift` reads the model file.
- `Predict/TibetanSuggestionEngine.swift` does prediction, completion and autocorrect.
- `Predict/TibetanErrorModel.swift` is the error model.
- `Predict/PersonalLexicon.swift` holds personal learning.
- `Tibetan/TibetanSyllable.swift` is the validator.

Results are in [BENCHMARK.md](BENCHMARK.md). Sources and licenses are in
[DATA_LICENSES.md](DATA_LICENSES.md).

## Reproduce

Requirements: Python 3.10 or newer (tested on 3.14), about 2 GB of downloads,
about 12 GB of RAM for the n-gram step, and Docker for the Swift parts. All data
goes to `cache/` (gitignored); set `YLM_CACHE` to put it elsewhere.

```bash
cd tools/tibetan-lm
pip install -r requirements.txt
python -m ylm.download          # 1. corpora + rule sets (pinned revisions)        ~2 min
python -m ylm.corpus            # 2. normalize, dedupe, split                       ~1.5 min
python -W ignore -m ylm.segment --every 40   # 3. botok word segmentation (sample)  ~1 min
python -m ylm.ngram             # 4. 3-gram + lexicon -> cache/model/tibetan.ylm    ~1 min
python -m ylm.syllables         # regenerate YiglyCore TibetanSyllableRules.swift (only if rules change)
```

All steps are deterministic. Splits depend only on document ids, and sampling
is by line index.

The shipped model is committed at `iOS/Keyboard/Resources/tibetan.ylm` (11 MB,
so nobody has to rerun the pipeline to build the app). After rebuilding, copy
`cache/model/tibetan.ylm` over it and commit. The keyboard target picks it up
as an optional resource. Without it, the Tibetan suggestion bar simply stays empty.

### Test fixture for the Swift unit tests

```bash
F=../../iOS/Packages/YiglyCore/Tests/YiglyCoreTests/Resources
python -m ylm.ngram --max-vocab 2500 --bigrams 15000 --trigrams 15000 --max-words 1500 --out $F/tibetan-fixture.ylm
python -m ylm.parity $F/tibetan-fixture.ylm $F/tibetan-fixture-parity.json
python -m ylm.ngram              # rebuild the full model afterwards
```

Then run the tests from the repo root (in Git Bash, prefix the command with `MSYS_NO_PATHCONV=1`
and use `$(pwd -W)`):

```bash
docker run --rm -v "$(pwd)/iOS/Packages/YiglyCore:/pkg" -w /pkg swift:6.0 swift test
```

### Benchmark

Point `MONLAM_ASSETS` at the `app/src/main/assets` folder of a local checkout
of `MonlamAI/monlam-keyboard-android`. It is private, evaluation only, and
must be kept outside this repo.

```bash
MONLAM_ASSETS=/path/to/monlam-keyboard-android/app/src/main/assets python -m bench.run
```

This builds `swift-bench`, a release-mode driver for the real Swift engine,
in Docker. It writes `cache/bench/results.json`.

## Pipeline details

| Step | What it does |
|---|---|
| `ylm/tibetan.py` | Normalization: NFC; discouraged code points rewritten (U+0F73 → U+0F71 U+0F72, U+0F0C → tsheg, …); zero-width characters dropped; repeated tshegs collapsed; tsheg before shad removed except after ང (ང་།); spaces around tsheg removed. Text is cut into *runs*, the context a keyboard can use, which end at a shad, digit, Latin text or newline. |
| `ylm/corpus.py` | Splits and deduplication. FineWeb-2 test → `test_web`. 2% of STT recordings (whole recordings, by id hash) → `test_speech`. 10% of Nanhai files → `test_lit`. About 1% each → `dev`. The rest is train. Paragraphs of 4 or more syllables seen before are dropped, and so is any train paragraph that also appears in a test set. |
| `ylm/segment.py` | botok with modern-botok's dictionary, on every 40th training run (4M syllables). Produces counts of multi-syllable words seen in our corpus. |
| `ylm/syllables.py` | eroux CC0 syllable rules, expanded to 21,176 standard syllables, plus a structural "plausible" check for Sanskrit and loan syllables. |
| `ylm/ngram.py` | Vocabulary: standard syllables seen 3 or more times, plus plausible others seen 100 or more times (12.3k). Smoothing: interpolated modified Kneser-Ney (discounts D1/D2/D3+ from count-of-counts). Pruning: count × \|ln P − ln(backoff · P_lower)\|, keeping the top 1.2M bigrams and 1.5M trigrams with at most 255 successors per context; backoffs are renormalized after pruning. Quantization: 256-level k-means per table. Source weights: STT ×2, literary ×2, web ×1. The keyboard is for everyday writing, which sits between web prose and speech. |
| `ylm/format.py` | The `.ylm` binary format. Little-endian, mmap-friendly, sorted CSR arrays, no external dependencies. |
| `ylm/model.py` | Python reader, used for tuning and for the Swift parity test. |
| `ylm/typos.py` | Synthetic typos: "keyboard" family (our error types) and "tispell" family (TiSpell recipe). |

No KenLM, so no LGPL code is involved in the build either.
