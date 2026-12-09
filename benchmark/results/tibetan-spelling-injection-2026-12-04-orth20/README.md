# Spelling injection test: ORTH-20 (a possible syllable no dictionary uses)

Run 2026-12-04 with `benchmark/scripts/tibetan-spelling-injection-test.mjs` (added in PR #384) on the Esukhia
Nanhai corpus (CC-BY-4.0 © Esukhia; the corpus is not in this repository). One letter typo and one deleted tsheg
per clean piece, seeded. "Before" is main at d548f73d (rules 2026-12-04b), from #384's baseline; "after" is this
branch (rules 2026-12-04c). This runs the rules as the apps' bundle does: without the server's word-pair ranking.

```
node benchmark/scripts/tibetan-spelling-injection-test.mjs --dir <Nanhai/CORPUS_TEXT_UTF8SIG> --skip 4000 --limit 3000 --out <name>/heldout
node benchmark/scripts/tibetan-spelling-injection-test.mjs --dir <Nanhai/CORPUS_TEXT_UTF8SIG> --limit 3000 --out <name>/dev
```

## Held-out pieces (never looked at while building)

| Mistake | Count | Card with the right form, before → after | Card, wrong form | Missed, before → after |
|---|---|---|---|---|
| Letter typo that makes a non-word | 2,250 | 183 (8.1%) → **561 (24.9%)** | 91 → 251 | 1,898 (84.4%) → **1,360 (60.4%)** |
| Letter typo that makes another real word | 746 | 1 → 1 | 2 → 2 | 700 → 700 |
| Tsheg deleted, non-word | 2,922 | 251 (8.6%) → 267 (9.1%) | 0 → 35 | 105 (3.6%) → **54 (1.8%)** |
| Tsheg deleted, real word | 78 | 13 → 13 | 0 → 2 | 40 → 38 |

Restored automatically: unchanged (ORTH-20 never changes text).

**False alarms** on the same pieces without injected mistakes: 1.02 → **1.28 spelling findings per 1,000 words**
(cards 0.66 → 0.93; automatic changes unchanged at 0.36).

## Dev pieces (used while building)

| Mistake | Count | Card with the right form, before → after | Missed, before → after |
|---|---|---|---|
| Letter typo, non-word | 2,226 | 160 (7.2%) → 573 (25.7%) | 1,906 (85.6%) → 1,336 (60.0%) |
| Tsheg deleted, non-word | 2,928 | 213 → 219 | 102 → 73 |

False alarms: 3.69 → 3.95 per 1,000 words.

## Reading the numbers

- A typo that gives a **possible** syllable was almost never seen before; now a quarter get the right card and
  "missed" drops by 24 points. "Card, wrong form" also grows: the rule points at the typo but none of its three
  options is the intended syllable.
- A typo that gives **another attested syllable** (most of the 60% still missed, and all "real word" rows) cannot be
  seen by a syllable list. It needs the words around it: the segmenter on the server, next step.
- The extra false-alarm cards (+0.27 per 1,000 words) are mostly real rare words and names the lists lack.
