# Injection test, round 2 (2026-12-04)

Same test as [`../tibetan-injection-2026-12-04`](../tibetan-injection-2026-12-04/README.md): one particle of a
published, hand-segmented Esukhia Nanhai piece (CC-BY-4.0 © Esukhia) is swapped for another form of the same
particle, and the rules must give the published form back. The corpus is not copied here: only counts and snippets.

"Before" is the rules of PR #380 (`2026-12-04`); "after" is this round (`2026-12-04b`).

- `dev-before`, `dev-after`: the first 3,000 clean pieces. The gaps were found and fixed here.
- `heldout-after`: 3,000 clean pieces after the first 4,000, never looked at while fixing. Its "before" is
  `../tibetan-injection-2026-12-04/heldout-after`.
- `sweep-heldout-after`: the rules on 3,000 unchanged published pieces (after the first 6,000). Its "before" is
  `../tibetan-injection-2026-12-04/sweep-heldout-after`. The two reports are identical: no new change, no new card.

The reports now also list the words before each missed mistake ("Words before a missed / other mistake").

## Held-out pieces (9,597 injected mistakes)

| | Before | After |
|---|---|---|
| Restored to the published form | 7,875 (82.1%) | 7,916 (82.5%) |
| Card with the right form | 1,103 (11.5%) | 1,109 (11.6%) |
| Changed to something else | 72 (0.8%) | 69 (0.7%) |
| Missed | 547 (5.7%) | **503 (5.2%)** |

| Particle | Missed before | Missed after |
|---|---|---|
| Ergative (ཀྱིས གྱིས གིས) | 30 of 1,178 | 12 |
| Sentence-final (གོ ངོ … སོ) | 50 of 216 | 26 |
| Question (གམ ངམ … སམ) | 11 of 34 | 9 |
| The rest | unchanged | unchanged |

## What is left, and why it stays

- དེ written for ཏེ / སྟེ (235 missed): in published modern prose a past verb + དེ is the normal spoken connective
  (ཡོད་དེ 205 times, བརྒྱུད་དེ 91, མཛད་དེ 80, བསྡད་དེ 66 in the whole corpus). A bigger verb list would turn these
  correct sentences into cards, so this stays with the AI.
- la-don after ཆེ / མཐོ (most of the la-don "misses"): the rules write ཆེར where the book has ཆེ་རུ. Both are right;
  the test only counts the book's form.
- ཅིག / ཞིག / ཤིག: cards by design (the form depends on meaning).
