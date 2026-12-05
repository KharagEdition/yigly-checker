# Segmenter step 3c, first try: botok-data's proper nouns — measured, not used

Date 2026-12-05. Script: `names.ts`. Result: `result.json`.

**Question.** Names, places and loan words are a known cause of wrong cuts (RESULTS.md of the speed
benchmark: "cut: word with a syllable we never saw"). Does adding a list of proper nouns help?

**Source tried.** The words tagged `PROPN` in botok-data (cleared for use on 2026-12-03):
`entry_data_TiDC_corpus.tsv` (2019), `tsikchen.tsv`, `exceptions.tsv`, `uncompound_lexicon.tsv`.
4,012 proper nouns; 763 are already in our dictionary; 3,224 multi-syllable ones were added as extra
words with `withWords`, at four costs.

| | Nanhai dev F1 | Nanhai test F1 |
|---|---|---|
| No names (today) | 90.39 | 90.27 |
| Names added, cost 8 | 90.27 | 90.06 |
| Names added, cost 10 | 90.35 | 90.15 |
| Names added, cost 12 (default for added words) | 90.39 | 90.21 |
| Names added, cost 14 | 90.42 | 90.23 |

**Result: no gain; at most +0.03 on dev and a small loss on test.** Not used.

**Why.** The list is mostly classical and religious names (deities, scriptures, historical figures,
monasteries), not the people, places and organisations that Yigly users and Nanhai's modern prose
mention. Where Nanhai does contain such a name, its gold often cuts it into parts, so a one-word name
scores as an error.

**Next, if we try again.** A modern list (people, places, organisations, countries) with Tibetan labels
from Wikidata (CC0), measured on the real-text sheet of step 3a, not on Nanhai: Nanhai cannot show a
gain for names its gold splits. Nothing was downloaded for this.
