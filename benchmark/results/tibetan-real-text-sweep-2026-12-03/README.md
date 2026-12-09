# Tibetan rules on published text (2026-12-03)

The rules were tuned on the benchmark and the rule cases. To see what they do on writing they never saw, they
were run on published, edited Tibetan: the **Nanhai** corpus from [Esukhia/Corpora](https://github.com/Esukhia/Corpora)
(CC-BY-4.0, © Esukhia), with its word split undone. The corpus files are not in this repository; the reports
keep only rule ids, counts and snippets of at most 40 characters.

    node benchmark/scripts/tibetan-real-text-sweep.mjs --dir <Nanhai/CORPUS_TEXT_UTF8SIG> --segmented --limit 3000 [--skip 3000] --out <name>

Published text is mostly correct, so every automatic change is read as a possible false alarm.

| Set | Rules | Pieces with an automatic change | Pieces with a card |
|---|---|---|---|
| First 3,000 pieces (the false alarms were found here) | 2026-12-03 (round 4) | 381 (12.7%) | 235 (7.8%) |
| | 2026-12-03b (this fix) | 236 (7.9%) | 357 (11.9%) |
| Next 3,000 pieces (held out: not looked at while fixing) | 2026-12-03 (round 4) | 327 (10.9%) | 216 (7.2%) |
| | 2026-12-03b (this fix) | 190 (6.3%) | 314 (10.5%) |

What changed on the held-out set: 13 wrong particle fixes on པེ་ཅིང Beijing / ཏུང་ཅིང Tokyo are gone; ཅིག "a"
after a vowel, the regional ordinal (ལྔ་བ, 81) and ལོ་སར (47) are now cards, not changes; 11 Chinese names
(ཚའེ, ཧུའེ) are no longer split. The reviewed benchmark output is identical (same fingerprint).

Most automatic fixes that remain are real typos in the corpus (ཐབས་ཡང → ཀྱང, ཡིན་སྟེ → ཏེ, ཕྱོགས་གྱི → ཀྱི, བྱུང་པའི →
བའི). A native speaker has not reviewed these lists yet.

**WebCrawl** (the other Esukhia corpus) is not used: it splits joined particles off with plain spaces (ཡ་ལ འི), so
undoing the split creates errors that are not in the text.
