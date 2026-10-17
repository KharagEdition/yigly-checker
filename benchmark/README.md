# Yigly Checker Benchmark

Test sets for measuring how well Yigly Checker's four AI features work, in **English and Tibetan**:

- **Grammar** — does it find and fix real mistakes, and leave correct text alone?
- **Translation** — English → Tibetan and Tibetan → English
- **Tone** — does the rewrite match the requested tone and keep the facts?
- **Humanize** — does AI-sounding text come out natural, in the chosen voice, with nothing lost or invented?

The goal is to compare models and prompt versions on the same fixed data, so a change can be shown to make things better or worse, not just feel better.

> **Status: data only.** No benchmark run has been done yet. Runs will happen once the candidate models are chosen.

## What's here

```
benchmark/
├── README.md            this file
├── SCHEMA.md            the exact format of every test case (read this before editing data)
├── manifest.json        list of datasets and their expected sizes
├── data/
│   ├── grammar/
│   │   ├── en.jsonl     110 cases: 100 with errors + 10 already-correct controls
│   │   └── bo.jsonl     220 cases: 200 with errors + 20 already-correct controls
│   ├── translation/
│   │   ├── en-bo.jsonl  100 English → Tibetan
│   │   └── bo-en.jsonl  100 Tibetan → English
│   ├── tone/
│   │   ├── en.jsonl     100 (all 7 tones)
│   │   └── bo.jsonl     100 (all 7 tones)
│   └── humanize/
│       ├── en.jsonl     100 (all 5 voices, incl. "My voice" samples)
│       └── bo.jsonl     100 (all 5 voices)
├── scripts/
│   └── validate.mjs     checks every file against SCHEMA.md
└── results/             benchmark run outputs go here (one folder per run)
```

**930 test cases in total.** Each line of a `.jsonl` file is one case.

### Tibetan grammar set (200 error cases)

Built around the mistakes Tibetan writers actually make, with each correction following standard grammar rules:

| Category | What's wrong |
|---|---|
| Ergative / genitive / la-don / connective / concessive allomorphs | The particle doesn't match the final letter of the previous syllable (e.g. བཀྲ་ཤིས་**གྱིས** → བཀྲ་ཤིས་**ཀྱིས**) |
| Missing ergative | The agent of a transitive past verb has no ergative (ང་ → ངས་) |
| Final / question particles | Wrong ending letter (ཡིན་**དོ** → ཡིན་**ནོ**) |
| Missing tsheg, shad | Syllables run together; sentence not closed; tsheg dropped before shad after ང |
| Honorifics | Ordinary words used for an honorific subject (ཁྱེད་རང་ … འགྲོ → ཕེབས) |
| Spelling | Common misspellings of everyday words |

Every case lists each error with its type, the exact wrong and right text, and a one-line explanation, using the same issue types the app shows (`spelling`, `grammar`, `punctuation`, `honorific`, `word_choice`).

## Check the data

```bash
node benchmark/scripts/validate.mjs
```

This checks formats, counts, ids, duplicates, scripts (Tibetan vs. English), that "must keep" items really appear, and, for grammar, that applying the listed fixes to the input gives exactly the expected text. Run it after any edit. To check one file, pass its path, e.g. `node benchmark/scripts/validate.mjs benchmark/data/grammar/bo.jsonl`.

## Review by native speakers (needed before trusting Tibetan results)

All cases were written synthetically and start as `"review_status": "unreviewed"`. **The Tibetan data must be checked by native speakers** before its scores mean anything.

For each case a reviewer:
1. Checks the Tibetan is natural and the "correct" version really is correct.
2. Fixes the case if needed, keeping the format.
3. Sets `review_status` to `reviewed`, or `rejected` if it should not be used, and adds a `notes` line if something is worth recording.
4. Runs the validator.

Benchmark runs should report scores on **reviewed cases only**, with the unreviewed count shown, until review is complete.

### Where to start reviewing

The particle-agreement grammar cases were generated from the standard rules and checked by script, so they are lower risk. Review these first:

- **Honorifics everywhere:** grammar `honorific_mismatch` cases, `formal` / `academic` tone references, and translations addressed to lamas, teachers or elders. Is the honorific level right and natural?
- **Register:** many cases mix modern colloquial endings (སོང, བྱུང, པ་རེད, གི་ཡོད) with literary ones (བྲིས་སོ, ཡིན་ནོ, ཡིན་ནམ). Decide which register the app should treat as correct, and adjust.
- **New or uncommon terms:** laptop, cloud backup, server, projector, carbon emissions, company (ཀུང་སི), litre, ticket. These are marked in `notes` where the term isn't settled.
- **Tibetan humour** in `funny` tone cases, and informal "My voice" samples in humanize: do they read like real Tibetan, not translated English?
- **Orthography convention:** sentences ending in ག have no shad (standard practice), and a tsheg stays before the shad after ང. Confirm this is the house style.
- **Dates:** a month written without ཕྱི་ could be read as a Tibetan lunar month; affected cases have notes.
- **English grammar:** two minor judgement calls are worth a look: `grammar-en-048` ("many homeworks" → "a lot of homework") and `grammar-en-103` (comma before "but").

## How a benchmark run will work (planned)

1. Send every `input` to the feature (the backend API, or a model with the app's prompt), recording the output, model, prompt version and time taken.
2. Save outputs to `results/<date>-<model>/<task>-<lang>.jsonl`, one line per case id.
3. Score them:

| Task | Automatic metrics | Judged (human or LLM judge) |
|---|---|---|
| Grammar | Exact match with `expected`; error detection precision / recall / F1 (each listed fix found and applied); false-positive rate on clean controls | Explanation quality |
| Translation | chrF against `reference`; `must_preserve` items kept; output in the right script | Adequacy and fluency (1–5) |
| Tone | `must_preserve` kept; same language as input | Tone match and meaning preserved, against `criteria` |
| Humanize | AI patterns from `ai_patterns` gone (e.g. stock words); `must_preserve` kept; same language | Naturalness, voice match, nothing invented |

4. Break results down by language, difficulty, error subtype / tone / voice, to see exactly where a model is weak.

## Adding or changing cases

- Follow `SCHEMA.md`; keep ids sequential (`…-001`, `…-002` in line order) and update `count` in `manifest.json` if the size changes.
- New cases start as `unreviewed`.
- Run the validator before committing.
- Don't reuse benchmark sentences in prompts or examples given to the model, or the benchmark stops measuring anything.
