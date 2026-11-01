# Data and code sources

Each source the Tibetan model pipeline uses, the license as its publisher
states it, and how it is used. "Ships" means something derived from it ends up
in the app's `tibetan.ylm`. Revisions are pinned in `ylm/download.py`.

| Source | License (as stated) | Used for | Ships? |
|---|---|---|---|
| [HuggingFaceFW/fineweb-2](https://huggingface.co/datasets/HuggingFaceFW/fineweb-2) `bod_Tibt` (train + test parquet) | ODC-By 1.0. The text is Common Crawl web pages; FineWeb-2 also asks users to follow Common Crawl's terms of use. | Main training text (157M syllables). Its own test split is our primary test set. | Yes, as n-gram statistics only, never text. |
| [openpecha/stt-training-data](https://huggingface.co/datasets/openpecha/stt-training-data) (transcripts only, no audio) | The dataset card states no license. OpenPecha says its published data is open (the user confirmed this for this project). | Speech-style training text (26.5M syllables). 2% of recordings are held out as `test_speech`. | Yes, as n-gram statistics only. |
| [Esukhia/Corpora](https://github.com/Esukhia/Corpora): Nanhai, Childrens_Stories | CC-BY-4.0 ("copyright Esukhia") | Literary/textbook training text. 10% of Nanhai files are held out as `test_lit`. | Yes, as statistics. **Attribution needed:** credit Esukhia in the app's notices. |
| [eroux/tibetan-spellchecker](https://github.com/tibetan-nlp/tibetan-spellchecker) `syllables/` | CC0 1.0 | The standard-syllable rules: generated `TibetanSyllableRules.swift`, the vocabulary filter and the `standard` flag in the model. | Yes (CC0, no conditions). |
| [eroux/hunspell-bo](https://github.com/eroux/hunspell-bo) `bo.aff` | CC0 1.0 | Read to learn what the rule flags (A / NB / C) mean. No file is used. | No |
| [Divergent-Discourses/modern-botok](https://github.com/Divergent-Discourses/modern-botok) `dictionary/tsikchen.tsv` | Apache-2.0. The README says it was compiled from several published dictionaries, whose terms vary. | Build-time word segmentation only, swapped into botok's dialect pack. | No dictionary entries. Only words that botok found in **our** corpus, with our own counts, enter the word list. |
| [botok](https://github.com/OpenPecha/botok) (pip) | Apache-2.0 | Build-time word tokenizer. | No |
| botok "general" dialect pack ([Esukhia/botok-data](https://github.com/Esukhia/botok-data) release) | The repository states no license. | Downloaded by botok at build time for segmentation. | No (same as modern-botok above). |
| [Lyric0620/TiSpell](https://github.com/Lyric0620/TiSpell) corruption recipe | MIT | Its error categories (delete, insert, tall/short, homomorphic, swap) were reimplemented in our own code in `ylm/typos.py` for the synthetic typo benchmark. The look-alike letter groups in `TibetanErrorModel` follow its homomorphic table. | Look-alike letter groups only (MIT, attribution kept in a code comment). |
| [OpenPecha/BoSentencePiece](https://huggingface.co/openpecha/BoSentencePiece) | Apache-2.0 | Not used in Phase 1. | No |
| OpenPecha `BoKenlm`, `misspelled_data`, `asr-post-edit` | Not reachable: the Hugging Face API returns 401 (private or removed). | Not used. As a result there is **no real-misspelling test set**; see BENCHMARK.md. | No |
| KenLM | LGPL | **Not used.** Counting, Kneser-Ney smoothing and pruning are our own numpy code (`ylm/ngram.py`). | No |
| MonlamAI keyboard models (`monlam-keyboard-android`, private) | Proprietary | Evaluation only, read from a local checkout outside the repo through our own loader (`bench/monlam.py`). | **Never.** No Monlam code, model or dictionary file is in this repository. |

## What the app ships

`tibetan.ylm` contains:

- syllable strings (the vocabulary),
- quantized log-probabilities and backoffs of a syllable 3-gram,
- a list of multi-syllable words given as syllable ids with frequency scores.

Every number is computed from the corpora above. No sentence of any corpus is
stored. The syllable rules come from CC0 data.

Before release, add an Esukhia CC-BY-4.0 credit and an ODC-By note for
FineWeb-2 to the app's third-party notices (`iOS/THIRD_PARTY_NOTICES.md`).
