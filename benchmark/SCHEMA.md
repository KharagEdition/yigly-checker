# Benchmark data format

Every dataset is a **JSONL** file: one JSON object (one test case) per line, UTF-8, no blank lines.
`scripts/validate.mjs` checks every rule on this page.

## Fields shared by all tasks

| Field | Type | Rule |
|---|---|---|
| `id` | string | `<task>-<lang>-NNN` (translation: `translation-<src>-<tgt>-NNN`), 3-digit, sequential from `001` in line order |
| `task` | string | `grammar` · `translation` · `tone` · `humanize` |
| `input` | string | The text sent to the feature. Must be in the dataset's (source) language script. Unique within the file |
| `difficulty` | string | `easy` · `medium` · `hard` |
| `tags` | string[] | Optional. Free labels for slicing results (e.g. `"daily"`, `"honorific"`) |
| `must_preserve` | string[] | Optional. Exact substrings (names, numbers, dates, terms) that a correct output must still contain. Each must appear in `input` (and in `reference`, when present) |
| `review_status` | string | `unreviewed` · `reviewed` · `rejected`. Everything starts `unreviewed`; a native speaker changes it |
| `notes` | string | Optional. Anything a reviewer or scorer should know |

`language` (`en` or `bo`) is required on grammar, tone and humanize cases. Translation uses `source_lang` / `target_lang`.

---

## Grammar — `data/grammar/{en,bo}.jsonl`

```json
{"id":"grammar-bo-001","task":"grammar","language":"bo","input":"བཀྲ་ཤིས་གྱིས་ཡི་གེ་བྲིས་པ་རེད།","expected":"བཀྲ་ཤིས་ཀྱིས་ཡི་གེ་བྲིས་པ་རེད།","errors":[{"type":"grammar","subtype":"ergative_allomorph","wrong":"གྱིས","right":"ཀྱིས","explanation":"After a final ས the ergative particle is ཀྱིས, not གྱིས."}],"difficulty":"easy","tags":["particles"],"review_status":"unreviewed"}
```

| Field | Rule |
|---|---|
| `expected` | The fully corrected text |
| `errors` | One entry per mistake, in the order they appear. Empty array = a **clean control** (`input` must equal `expected`) |
| `errors[].type` | The app's issue types: `spelling` · `grammar` · `punctuation` · `honorific` · `word_choice` |
| `errors[].subtype` | Finer category for analysis (e.g. `missing_tsheg`, `ergative_allomorph`, `subject_verb_agreement`) |
| `errors[].wrong` / `right` | Exact substrings. **Applying each fix to the first occurrence, in order, must turn `input` into `expected`** (the validator checks this) |
| `errors[].explanation` | One plain sentence, the kind of reason the app should show |

Clean controls measure false positives: a good checker changes nothing.

## Translation — `data/translation/{en-bo,bo-en}.jsonl`

```json
{"id":"translation-en-bo-001","task":"translation","source_lang":"en","target_lang":"bo","input":"Good morning, how are you?","reference":"ཞོགས་པ་བདེ་ལེགས། ཁྱེད་རང་སྐུ་གཟུགས་བདེ་པོ་ཡིན་པས།","domain":"greeting","difficulty":"easy","review_status":"unreviewed"}
```

| Field | Rule |
|---|---|
| `source_lang` / `target_lang` | `en`/`bo` or `bo`/`en`, matching the file |
| `reference` | One good human translation, in the target script. Other wordings can be right too, so score with a metric that allows that (chrF + a judge), not exact match |
| `domain` | `greeting` · `daily` · `family` · `education` · `travel` · `health` · `food` · `work` · `culture` · `religion` · `technology` · `news` · `weather` · `numbers_dates` |

## Tone — `data/tone/{en,bo}.jsonl`

```json
{"id":"tone-en-001","task":"tone","language":"en","input":"hey, can u send me the report by friday?","tone":"formal","criteria":"Polite, professional request; no slang; keeps the Friday deadline.","must_preserve":["Friday"],"reference":"Could you please send me the report by Friday?","difficulty":"easy","review_status":"unreviewed"}
```

| Field | Rule |
|---|---|
| `tone` | The API's tones: `formal` · `simple` · `standard` · `friendly` · `longer` · `shorter` · `academic` · `funny` |
| `criteria` | What a correct rewrite must do, for a human or LLM judge |
| `reference` | Optional. One acceptable rewrite (an example, not the only answer) |

## Humanize — `data/humanize/{en,bo}.jsonl`

```json
{"id":"humanize-en-001","task":"humanize","language":"en","input":"In today's fast-paced world, learning a language plays a pivotal role in personal growth.","voice":"natural","ai_patterns":["inflated_significance","stock_vocabulary"],"must_preserve":[],"reference":"Learning a language helps you grow as a person.","difficulty":"easy","review_status":"unreviewed"}
```

| Field | Rule |
|---|---|
| `input` | Text written in typical AI style |
| `voice` | The API's voices: `natural` · `scholar` · `storyteller` · `concise` · `custom` |
| `voice_sample` | Required only for `custom`: 50–1500 characters of "the user's own writing" whose style should be copied |
| `ai_patterns` | The patterns present in `input`, from: `inflated_significance` · `stock_vocabulary` · `filler_connector` · `staged_contrast` · `reflexive_triad` · `dramatic_dash` · `vague_authority` · `summary_ending` · `chatbot_wrapper` · `prose_formatting` · `uniform_rhythm` · `translationese` |
| `reference` | Optional. One natural rewrite in the requested voice |

Scoring idea: the AI patterns should be gone, every `must_preserve` item kept, the language unchanged, and a judge rates naturalness and meaning preservation.
