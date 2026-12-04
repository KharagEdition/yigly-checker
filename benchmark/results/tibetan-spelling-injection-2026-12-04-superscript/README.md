# Spelling injection test: superscript typos as one key press

Run 2026-12-04 with `benchmark/scripts/tibetan-spelling-injection-test.mjs` on the Esukhia Nanhai corpus
(CC-BY-4.0 © Esukhia; not in this repository). Rules version 2026-12-04e.

```
node benchmark/scripts/tibetan-spelling-injection-test.mjs --dir <Nanhai/CORPUS_TEXT_UTF8SIG> --limit 3000 --out <name>/dev --server
node benchmark/scripts/tibetan-spelling-injection-test.mjs --dir <Nanhai/CORPUS_TEXT_UTF8SIG> --skip 4000 --limit 3000 --out <name>/heldout --server
node benchmark/scripts/tibetan-spelling-injection-test.mjs --dir <Nanhai/CORPUS_TEXT_UTF8SIG> --skip 4000 --limit 3000 --out <name>/heldout-apps
```

## What changed

ORTH-20 and ORTH-21 suggest attested syllables "one key press away". A superscript ར ལ ས added or left out
(ཀད for སྐད, རྐྱི for ཀྱི) changes two code points (ར + ྐ ↔ ཀ), so it was not in that set. In the 2026-12-04 run,
superscript typos got a card at the right place 202 times out of 529, but the right form was offered **0** times.

## Held-out pieces (3,000 clean pieces after the first 4,000)

| Letter typo that makes a non-word (2,250) | Right card before | Right card now | False alarms per 1,000 words |
|---|---|---|---|
| Server (`--server`) | 620 (27.6%) | **795 (35.3%)** | 1.33 → 1.33 |
| Apps' bundle | 561 (24.9%) | **685 (30.4%)** | 1.28 → 1.28 |

By kind, server:

| Kind | Right card before | Right card now |
|---|---|---|
| Superscript left out (270) | 0 | **98 (36.3%)** |
| Superscript added (259) | 0 | **77 (29.7%)** |

Missed (no card at all) hardly moves (55.1% → 54.9%): this change fixes the *options* of cards that already
pointed at the typo. Cards with only wrong options fell from 312 to 142.

## Setting (dev pieces only)

| Superscript slip score | Right card, non-word typos | False alarms per 1,000 words |
|---|---|---|
| before (not a candidate) | 28.8% | 4.01 |
| 1 (like a subjoined letter) | 37.1% | 4.01 |
| **2 (like a sound slip, shipped)** | **37.4%** | 4.01 |
