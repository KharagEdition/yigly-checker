# Tibetan word segmenter: botok or our own?

Research run on 2026-10-26. Summary of the findings; the decision and how it fits the product are in
[`docs/ai-models/TIBETAN-GRAMMAR-ENGINE.md`](../../../docs/ai-models/TIBETAN-GRAMMAR-ENGINE.md) section 7.

> **Update 2026-12-04:** the production segmenter now exists in `backend/src/utils/tibetan/segmenter/`.
> It is measured against hand-segmented text (Nanhai corpus) in [`RESULTS.md`](RESULTS.md). This report is the
> October research and is kept as it was.

## Recommendation

Build our own JavaScript segmenter if one is ever needed, and keep the syllable diff as the ground truth for
locating errors. Do not run botok in production.

| | Own `segment.mjs` | botok (Python) | botok-js (JS port) |
|---|---|---|---|
| Speed (ms per 1,000 characters) | 0.36 to 0.47 | 37.3 | 4.9 |
| Memory | +3 MB heap (RSS 44 to 52 MB) | RSS 229 to 245 MB | RSS 340 MB |
| Load time | about 10 ms | 0.6 s | 0.54 s |
| Dictionary | 156 KB gzip (31.8k words) | 13 MB on disk | built from the same TSVs |
| Agreement with botok | word-span F1 **0.995** | reference | boundary F1 1.0000 (1,752 of 1,752 documents identical) |

- Own tokens re-join to the exact input in all 1,752 strings tested (734 `input`, 734 `expected`, 284 translation inputs).
- Changed tokens per error: 1.11 for syllables, 1.16 for own words, 1.19 for botok. Word level does not locate errors better; it lets us name the whole word.
- Unknown syllables flag orthographic errors (19 of 20 missing-tsheg items) but not particle or honorific errors.

## 1. botok install and licence

- `pip install botok` works on Python 3.14.6 (botok 1.1.7; depends on requests and pyyaml). On first use it downloads `general.zip` (184 KB) from `github.com/Esukhia/botok-data` and builds a pickled trie (31.6 s the first time).
- Data lands in `~/Documents/pybo/dialect_packs/general/`, 13 MB; the word lists are 906 KB (31,060 lines in `tsikchen`).
- botok code: Apache-2.0.
- botok-data lexicon: no LICENSE file. Its README says files are in the public domain unless indicated otherwise. Exceptions: `Tibetan.DICT` is CC-BY 4.0 (not in the `general` word files); `tsikchen` comes from a copyrighted 1985 dictionary, and the README argues the bare word list is not copyrightable (the project's own opinion, not a licence: the main legal risk); `ancient` and `exceptions` come from `eroux/tibetan-spellchecker`, whose licence is not stated.
- Action: have counsel look at the `tsikchen` question and add a NOTICE crediting Esukhia / OpenPecha before shipping any dictionary. `dict-words-only.txt.gz` (116 KB) has no frequency column if frequency data matters.

## 2. Existing JS / TS segmenters

None maintained on npm. `moksamedia/botok-js` is a faithful port (Apache-2.0, ESM, `private: true`, not on npm; install from GitHub). `jamestolley/botok-js` has no licence. `Webuddhist-tech/botok-rs` (Rust) has no licence metadata and was not tested (no cargo here). npm packages `tibetan-tokenize`, `tibetan-syllable-parser`, `tibetan-regexps`, `tibetan-normalizer` are syllable-level or utility only.

## 3. Our own segmenter

Greedy longest match over tsheg-delimited syllables (max 6), also trying to strip a fused last-syllable particle (འི ས ར འམ འང འོ), and merging a standalone པ / པོ / བ / བོ into the preceding word as botok does. Shad, whitespace, digits and non-Tibetan runs are separate tokens. 92.7% of Tibetan tokens are dictionary hits. A DP mode scored lower (F1 0.980). No POS tagging or sentence splitting.

## 4. What breaks on misspelled input (all dictionary segmenters)

A missing tsheg becomes one long unknown token; a misspelled syllable splits its compound; a wrong particle is invisible to the dictionary. Mitigation: diff on syllables first, then group into words.

## 5. Files

`segment.mjs` (segmenter), `build-dict.mjs` (builds the dictionary from botok-data), `eval.mjs`, `stability.mjs`, `unk.mjs`, `diffs.mjs`, `run_botok.py`, `stab.py`, `t1.py`, `run_botokjs.mjs` and the `*_out.txt` results. The dictionary files and the botok / botok-js installs are not committed (`.gitignore`).

Commands (from this folder): `python -m venv .venv && .venv/Scripts/python -m pip install botok psutil`, `.venv/Scripts/python run_botok.py`, `node build-dict.mjs <botok words dir> <particles.tsv>`, `node --expose-gc eval.mjs`, `node stability.mjs`, `node unk.mjs`.
