# English keyboard dictionary

`build_english_dictionary.py` builds
`Packages/YiglyCore/Sources/YiglyEnglish/Resources/en_US.ygld`, the dictionary
of the English engine (`LatinEnglishEngine`). The binary layout is documented at
the top of `Packages/YiglyCore/Sources/YiglyEnglish/Lexicon.swift`.

## Sources and licenses

| Data | Source | License | Used for |
|---|---|---|---|
| `en_US_wordlist.combined.gz` | AOSP LatinIME, `dictionaries/`, commit `127336e9f29d69607eab55982324b210279ae8c5` (main, 2025-02-26); blob `8aed9c5e0b94d0f3e9654f66104d7af1e84c454f`; header `main:en_us`, version 54, date 1414726260 | Apache-2.0 | 160,715 words, unigram frequencies, whitelist shortcuts (`alot` → `a lot`), offensive / not-a-word flags |
| `eng_sentences.tsv.bz2` | Tatoeba per-language export, https://downloads.tatoeba.org/exports/per_language/eng/eng_sentences.tsv.bz2, downloaded 2026-11-01 (2,040,024 sentences) | CC BY 2.0 FR | Counted into next-word (bigram) statistics; no sentence text is shipped |

License checks done on 2026-11-01:
- LatinIME's `dictionaries/` folder has no license file of its own, so the
  repository's `NOTICE` applies: "Copyright (c) 2008, The Android Open Source
  Project. Licensed under the Apache License, Version 2.0". The word lists are
  not from HeliBoard/OpenBoard (GPL) or FUTO.
- The AOSP English lists contain **no bigrams** (every `bigram=` line count is 0),
  so the next-word data comes from Tatoeba. Tatoeba's download page says "These
  files are released under CC BY 2.0 FR" (some sentences are CC0). Attribution is
  in `iOS/THIRD_PARTY_NOTICES.md`.

SHA-256 of the inputs used for the committed dictionary:

```
0f78dd455b532be169a23f233227b811fabced4b5bd7fc9c40cc05839793bcbd  en_US_wordlist.combined.gz
07f33d399f0a55b917202abbd901f23c39c54a6dd562252985ce8c7e168db6ef  eng_sentences.tsv.bz2
```

The Tatoeba export is rebuilt weekly, so a fresh download gives slightly
different bigrams. Keep the old file if you need a byte-identical rebuild.

## Rebuild

```bash
mkdir -p /tmp/dict && cd /tmp/dict
curl -s "https://android.googlesource.com/platform/packages/inputmethods/LatinIME/+/127336e9f29d69607eab55982324b210279ae8c5/dictionaries/en_US_wordlist.combined.gz?format=TEXT" | base64 -d > en_US_wordlist.combined.gz
curl -sO https://downloads.tatoeba.org/exports/per_language/eng/eng_sentences.tsv.bz2
cd -   # back to iOS/
python3 -I Tools/EnglishDictionary/build_english_dictionary.py /tmp/dict/en_US_wordlist.combined.gz /tmp/dict/eng_sentences.tsv.bz2 Packages/YiglyCore/Sources/YiglyEnglish/Resources/en_US.ygld
```

Python 3 standard library only; about 20 seconds.

## What the script does

- Words: every AOSP entry. `possibly_offensive=true` (1,300 words) is kept but
  flagged: offered only when typed exactly. `not_a_word=true` (47 entries such as
  `alot`, `im`, `wierd`) is kept only for its whitelist shortcut.
- Keys are accent-stripped lowercase (`café` → `cafe`), as LatinIME matches them.
- Bigrams: Tatoeba sentences are split on `.!?;:` and tokenized; each token is
  mapped to a dictionary spelling (as written, else lowercased). Pairs seen at
  least twice after a word seen at least 5 times are kept, at most 12 per word,
  plus a list for the start of a sentence. P(next | previous) is encoded on
  LatinIME's 4-bit bigram scale (`ProbabilityUtils::computeProbabilityForBigram`
  in reverse); pairs no more likely than the word on its own are dropped.
- Tatoeba's stock names "Tom" and "Mary" and the city "Boston" fill a large
  share of its sentences, so they are skipped in bigram counting (they're still
  in the word list).

Result (2026-11-01): 160,715 words, 368,150 trie nodes, 130,048 bigrams in
25,036 lists; 7,723,103 bytes (nodes 4.4 MB, words 2.7 MB, bigrams 0.65 MB).
