# English speed screen (2026-10-23)

A quick screening run that picked the shortlist for the English benchmark: every non-translation model in `models.json` (42 at the time) on 18 English cases (6 each from grammar, tone and humanize), 756 answers, about $0.32.

- **What it measured:** answer time, cost and whether the answer was in the right format. The quality columns are the automatic checks only; the cases are too few to rank quality, and nothing here was judged.
- **What it led to:** the 16 fast, cheap models in `../en-fast-2026-10-23`, the full English run that was judged. Use that run for rankings.
- `report.md` and `summary.json` come from the report script of the day (before the three-score judging), so their layout differs from newer runs.
