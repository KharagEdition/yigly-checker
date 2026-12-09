# Building the Tibetan segmenter dictionary

`build-dictionary.ts` writes `backend/src/utils/tibetan/segmenter/data.ts`. The same inputs always give the
same file. `corpus.ts` reads the Nanhai corpus and decides which files are train / dev / test; the
benchmark scripts in `benchmark/research/segmenter/` use it too.

## Inputs (none of them is in this repository)

```bash
# 1. Nanhai corpus (Esukhia, CC-BY-4.0)
git clone https://github.com/Esukhia/Corpora.git          # used at commit ef60ced
#    → Corpora/Nanhai/CORPUS_TEXT_UTF8SIG

# 2. botok-data, today's files
git clone https://github.com/Esukhia/botok-data.git        # used at commit c5e1d70

# 3. botok-data, four files from December 2019 that were removed later
mkdir botok-data-2019 && cd botok-data-2019
base=https://raw.githubusercontent.com/Esukhia/botok-data/5fb490f98d33b9661b2155e3fed6915b53e9bf70
curl -L -o words_bo_mgd.txt     $base/words_bo/mgd.txt
curl -L -o entry_data_mgd.tsv   $base/entry_data/mgd.tsv
curl -L -o entry_data_tc.tsv    $base/entry_data/tc.tsv
curl -L -o words_bo_verbs.txt   $base/words_bo/verbs.txt
```

## Build

```bash
cd backend
node -r ts-node/register/transpile-only ../tools/tibetan-segmenter/build-dictionary.ts \
  --nanhai <Corpora>/Nanhai/CORPUS_TEXT_UTF8SIG \
  --botok-data <botok-data> \
  --botok-data-2019 <botok-data-2019>
```

Add `--check` to write nothing and only say whether the committed `data.ts` is what the inputs give.

## The syllable list for the spelling rules

`build-syllables.ts` writes `backend/src/utils/tibetan/data/syllable-lexicon.ts` (attested syllables with a
frequency class, used by the rule ORTH-20) from the same three inputs, with the same arguments and `--check`.
It also reads the frequency column of the 2019 `entry_data/mgd.tsv` and `entry_data/tc.tsv`. Credits:
`backend/src/utils/tibetan/data/syllable-lexicon.NOTICE.md`.

## Rules

- Counts come from the **train** files only. Never count dev or test files: the numbers in
  `benchmark/research/segmenter/RESULTS.md` would stop being honest.
- Change a setting (`SETTINGS` in `build-dictionary.ts`) only with a dev-split number that shows it helps
  (`benchmark/research/segmenter/nanhai-ablation.ts`). Run the test split once, at the end.
- A new source needs a line in `backend/src/utils/tibetan/segmenter/NOTICE.md` and a licence that allows
  commercial closed-source use.
- After a rebuild, run `npx jest tests/unit/tibetan-segmenter.test.ts` in `backend/`.

## A real-text test set

`real-text-sheet.ts` makes a review sheet from real Tibetan writing (exported Yigly texts with research
consent, or public text), and scores the segmenter against the corrected sheet. See [REAL-TEXT.md](REAL-TEXT.md).
