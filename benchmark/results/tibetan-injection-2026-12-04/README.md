# Injected particle mistakes in published Tibetan (2026-12-04)

A test of the Tibetan rules that no model has seen. Script: `benchmark/scripts/tibetan-injection-test.mjs`.

**Text:** the Esukhia Nanhai corpus (published, edited Tibetan; CC-BY-4.0 © Esukhia). The corpus is not copied
here: only counts and snippets of at most 40 characters.

**Method:** in each piece, one particle is swapped for another form of the same particle (ཀྱི → གི, ཅིང → ཞིང,
ཏུ → དུ, སོ། → ངོ། …). The hand-made word split of the corpus says which tokens are particles. The right answer
is the published form, so nobody has to judge it. A piece is used only when the rules leave the published text
alone.

- `dev-before`, `dev-after`: the first 3,000 clean pieces. The gaps were found and fixed here.
- `heldout-before`, `heldout-after`: 3,000 clean pieces after the first 4,000. Never looked at while fixing.
- `sweep-heldout-before`, `sweep-heldout-after`: the rules on 3,000 unchanged published pieces (after the first
  6,000), to count new false alarms.

## Result on the held-out pieces (9,597 injected mistakes)

| | Before | After |
|---|---|---|
| Restored to the published form | 7,842 (81.7%) | 7,875 (82.1%) |
| Card with the right form | 965 (10.1%) | 1,103 (11.5%) |
| Changed to something else | 77 (0.8%) | 72 (0.8%) |
| Missed | 713 (7.4%) | 547 (5.7%) |

| Particle | Missed before | Missed after |
|---|---|---|
| Sentence-final (གོ ངོ … སོ) | 76 of 216 | 50 |
| Question (གམ ངམ … སམ) | 13 of 34 | 11 |
| Continuative (ཏེ / སྟེ written དེ) | 373 of 802 | 235 (138 more get a card) |
| La-don (ཏུ དུ སུ རུ) | 114 of 1,959 | 114 (5 wrong repairs of ཤིན་ཏུ now right) |
| Genitive, ergative, ཀྱང, ཅིང, ཅེས, ཅིག | unchanged | unchanged |

On unchanged published text (3,000 held-out pieces): pieces with an automatic change 250 → 250; pieces with a
card 288 → 289 (two new cards for a past verb + དེ).

## What is still missed, and why

- **དེ for ཏེ / སྟེ in the middle of a clause** after a verb that is also a noun or a present stem. Only the
  meaning tells them apart; this is work for the model step.
- **Sentence-final and question particles after a word the rules do not know as a verb.** The verb table has 201
  verbs; a bigger verb list (the word segmenter's dictionary) is the next step.
- **ཅིག / ཞིག / ཤིག:** about half are cards by design (spoken ཅིག is not changed automatically; the reviewer is
  asked).
- **སུ written for དུ / ཏུ:** a card or nothing, because སུ is also "who".
- **Names and fixed words** before a genitive or ergative (0.3–2.5%).
