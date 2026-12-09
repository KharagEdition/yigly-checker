# A real-text test set for the Tibetan segmenter

The segmenter is measured on Nanhai, which is published prose (F1 90.3). Yigly users write posts, school
work and messages. This tool builds a test set from that kind of text, so we can see how well the
segmenter does for users, and whether any later change (a convention, a name list, a model) helps them.

Three steps: **make** a sheet → a reviewer **corrects** it (only spaces) → **score** it.

## 1. Make the sheet (owner, on your own computer)

Sources, any mix:

- **Yigly texts with research consent.** Export them first with `npm run texts:export` (see
  `docs/privacy/TEXT-ENCRYPTION.md`). Add `--with-uid` if you want the "at most 20 sentences per user"
  cap. User ids are never written to the sheet.
- **Public text** you may use (news, school books, posts): one paragraph per line in a `.txt` file,
  with a source name for each file.

```bash
cd backend
node -r ts-node/register/transpile-only ../tools/tibetan-segmenter/real-text-sheet.ts make \
  --export D:/yigly-private/texts-2026-12.jsonl \
  --text D:/yigly-private/news.txt --source news \
  --text D:/yigly-private/school.txt --source school \
  --per-source 500 --out D:/yigly-private/segmenter-sheet.csv
```

What it does:

| Step | Rule |
|---|---|
| Rows from the export | Only `research_ok = true` and not under 18 (checked again here). `--field input` (default: what the user typed) or `output` |
| Sentences | Split at shad, `?`, `!` and line breaks. Keep 4–60 syllables, at least 80% Tibetan |
| Privacy | Drop any sentence with an e-mail, a link, an @handle or a number of 7+ digits (phone, ID, account) |
| Duplicates | Removed (same text without spaces) |
| Sampling | The same number from each source (`--per-source`), at most `--per-user` (20) from one user, seeded (`--seed`), so the same inputs give the same sheet |
| Pre-cut | Our segmenter's cut, a space between words, so the reviewer only fixes what is wrong |

**Before user texts go to a reviewer (owner's decision, not settled yet).** The research consent says
texts are "used to train/improve Yigly, never sold or shared with third parties", and
`docs/privacy/TEXT-ENCRYPTION.md` does not yet say that a person may read them. A reviewer who works
for Yigly under a written confidentiality agreement is normally not a "third party", but decide this
first, and say in the privacy policy that people working for Yigly may read texts to improve it. Until
then, make sheets from public text only (`--text`).

The sheet holds real user text. The tool refuses to write it inside a git repository or a synced cloud
folder (OneDrive, Dropbox, Google Drive, iCloud). It prints counts only, never text. Before sending the
sheet to the reviewer, skim it: the filter cannot catch a name or an address written in Tibetan.

**About 1,500–2,000 sentences** is enough to see a change of 1 F1 point. At 500–1,000 words an hour that
is 20–30 reviewer hours. Start with 300 to try the guide.

## 2. Correct the sheet (reviewer)

Open the CSV in Excel or Google Sheets. Work only in the **words** column. Save as **CSV UTF-8**.

- The **words** column is the sentence with a space between words, as our segmenter cut it.
- **Only move, add or remove spaces.** Do not change letters, tshegs or punctuation. If the sentence has
  a spelling mistake, leave it; the score ignores spelling.
- **check_these** lists the words the segmenter guessed (not in its dictionary). Look at them first.
- Write `skip` in **note** for a row that is not real Tibetan writing or cannot be cut (broken text,
  mostly English, a list of names). Any other note is welcome too.

How to cut (our suggested rules; if you disagree, write the rule you use in the note of the first row
where it comes up, and use it everywhere):

| Kind | Our suggestion | Example |
|---|---|---|
| Case and clause particles | Their own word | བོད **ཀྱི** སྐད་ཡིག · སློབ་གྲྭ **ལ** · ཁང་པ **ནང** **དུ** · བྱས **ནས** |
| Fused particles (འི ས ར འམ འང འོ) | Stay on their word | ངའི · ཁོས · ཁོར (you may also split them, the score treats both the same) |
| Negation + verb | Together | མི་འདུག · མ་རེད · མི་ཤེས |
| Plural ཚོ | With its word | ང་ཚོ · སློབ་ཕྲུག་ཚོ |
| Verb + auxiliary | Apart | འགྲོ **གི** **ཡོད** · ཉོས **སོང** |
| Fixed words that look like word + particle | Together | ཡང་ན "or" · དེ་ནས "then" · འོན་ཀྱང "but" |
| Names, places, loan words | One word | བཀྲ་ཤིས་བདེ་ལེགས · ལྷ་ས · ཀམ་པུ་ཊར |

These rules are not settled yet; the reviewer's choices on the first sheet become the written
convention (step 3b).

## 3. Score it (owner)

```bash
node -r ts-node/register/transpile-only ../tools/tibetan-segmenter/real-text-sheet.ts score \
  --sheet D:/yigly-private/segmenter-sheet-corrected.csv --out D:/yigly-private/segmenter-score.json
```

It prints precision, recall, F1, whole sentences right, F1 with particles normalised, and F1 by source.
Rows whose letters changed are left out and counted. The `--out` file (outside the repo) also lists the
200 most frequent places where the reviewer and the segmenter cut differently, for example
`gold: ཆེད དུ · ours: ཆེད་དུ`. Those are what to fix next.

Scores and counts may be shared and committed; the sheet, the export and the `--out` file may not.

## Checked

On 2,000 Nanhai test sentences with the Nanhai gold filled in as the "reviewer" cut, `score` gives
the same numbers as `nanhai-eval.ts` on the same 1,925 whole sentences: F1 90.0 (89.95), precision
89.6, recall 90.4, whole sentences right 53.7%. An unchanged sheet scores 100%.
