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

## Second try: Wikidata (CC0), 2026-12-06 — measured, not used

Script: `wikidata.ts`. Result: `wikidata-result.json`. The data was downloaded with the owner's OK
(2026-12-06) from query.wikidata.org; it is not in the repo. Only queries were sent, no user data.

**Source.** Two SPARQL queries:

- every item with a Tibetan Wikipedia article (13,956 titles):
  `SELECT ?item ?name (GROUP_CONCAT(DISTINCT ?cls; separator="|") AS ?classes) WHERE { ?a schema:isPartOf <https://bo.wikipedia.org/> ; schema:about ?item ; schema:name ?name . OPTIONAL { ?item wdt:P31 ?cls } } GROUP BY ?item ?name`
- every item with a Tibetan label inside a Tibetan-speaking region (P131+ of Tibet AR Q17269, Qinghai
  Q45833, Sichuan Q19770, Gansu Q42392, Nepal Q837, Bhutan Q917 and a few more; about 4,700 labels):
  `SELECT DISTINCT ?item ?l WHERE { ?item wdt:P131+ wd:<region> . ?item rdfs:label ?l . FILTER(LANG(?l)="bo") }`

A query for "every human with a Tibetan label" timed out on the public endpoint; people come from the
Wikipedia titles (P31 = human).

15,573 multi-syllable names after clean-up (981 people, 4,474 places, 10,118 other titles); 1,915 are
already in our dictionary.

| | Added | Times in test gold | Nanhai dev F1 | Nanhai test F1 |
|---|---|---|---|---|
| No names (today) | 0 | 0 | 90.39 | 90.27 |
| People + places, cost 8 | 5,105 | 53 | 90.33 | 90.20 |
| People + places, cost 14 | 5,105 | 53 | 90.35 | 90.23 |
| All Wikipedia titles, cost 8 | 13,658 | 191 | 90.07 | 89.80 |
| All Wikipedia titles, cost 14 | 13,658 | 191 | 90.15 | 89.90 |

**Result: no gain on Nanhai.** The 5,105 new people and places appear only 53 times in 129,401 test
gold words. Each one can at most fix one word, and a long name sometimes swallows a real word boundary
elsewhere. Adding all Wikipedia titles is worse: many titles are ordinary phrases.

**What is left.** Nanhai has too few modern names to show a gain. The list is kept outside the repo.
It should be measured again on the real-text sheet of step 3a (news and user writing), people +
places only, before any decision. Until then we don't use it.
