# Candidate grammar prompts (English)

Each file is one prompt version ("arm") for `benchmark/scripts/grammar-quality.mjs run --prompt file:<path>`.
They export final text (no LangChain `{{ }}` escaping); `{text}` in `human` is the user's text.
The winner is moved into `backend/src/modules/grammar/grammar.prompt.en.ts` and re-run as `tree:grammar` /
`tree:clarity` to confirm the app sends the same prompt. Results: `docs/engineering/GRAMMAR-QUALITY.md`.

| File | Mode | Idea | Result |
|---|---|---|---|
| `g1-minimal.mjs` | grammar | Shortest: fix errors with the smallest edit, keep everything else | lower recall |
| `g2-kinds.mjs` | grammar | g1 + the kinds of error to look for | close |
| `g3-kinds-examples.mjs` | grammar | g2 + three tiny examples | no gain from examples |
| `g4-kinds-runons.mjs` | grammar | g2 + word order, double negatives, comma splices, run-ons | **shipped** (`ENGLISH_GRAMMAR_PROMPT`) |
| `g5-main-english.mjs` | grammar | Today's wording, English only, 504 chars | just behind g4 |
| `g6-splices-pronouns.mjs` | grammar | g4 + explicit splice and pronoun-case rules | Ling changed 22% of correct texts |
| `c1-short.mjs` | clarity | Fix errors + clarity rules + do-not list | changes facts on Ling |
| `c2-light.mjs` | clarity | c1 + "lightest edits"; leave clear sentences alone | **shipped** (`ENGLISH_CLARITY_PROMPT`) |
| `c3-minimal.mjs` | clarity | Shortest clarity prompt | changes facts, rewrites clear texts |
| `c4-light-keep.mjs` | clarity | c2 + keep hedges and who does what | no gain over c2 |
