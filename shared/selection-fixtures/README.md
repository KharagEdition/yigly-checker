# Selection fixtures

Test vectors for **selection assist**: a grammar check that answers for one selected part of the
text (`POST /v1/grammar/check-v2` with `selection`). Contract and client plans:
[`docs/engineering/SELECTION-ASSIST.md`](../../docs/engineering/SELECTION-ASSIST.md).

The server is the reference: the expected values are what
`backend/src/utils/selection-range.ts` returns, and `backend/tests/unit/selection-range.test.ts`
runs every case. A client never has to grow a range or filter fixes itself (the server does both
and returns the range it used), but it must:

- compute its selection as **UTF-16 code-unit offsets** into the text it sends, and
- expect the returned range to be the same or larger, and place the popup, the highlight and
  "Accept all" on the **returned** range.

So each client (website, extension, Windows, later Mac) should load these files in a unit test and
check that its own offset code produces the `input.selection` it thinks it does for the given text
(for example: the text after an emoji, a decomposed letter, a Tibetan stack), and that applying
`expected` to its text model gives `expected.corrected`.

## Format

Each file is a JSON array of `{ "name", "input", "expected" }`, as in `shared/review-fixtures`.
All offsets are UTF-16 code units. The files are ASCII: every other character is a `\uXXXX`
escape, so no editor or tool can normalise the text (several cases depend on text that is not NFC).
Keep them that way (`json.dumps(..., ensure_ascii=True)` or the same in your language).

| File | Rule | `input` | `expected` |
|---|---|---|---|
| `snap.json` | The range the server uses: the requested range grown outward so it never cuts a word (letters, marks, digits, `'`, `’`, `-`), a Tibetan syllable, a letter and its combining marks, or a surrogate pair. It never shrinks; whitespace and punctuation at the edges stay. | `text`, `selection` `{start, end}` | `start`, `end` |
| `filter.json` | Which fixes of the whole-text check are returned. A replacement or deletion: only if all of it is inside the used range. An insertion (`start_index == end_index`): if its point is inside the range, or right before the first / right after the last selected non-whitespace character. | `text`, `selection`, `corrections` (`start_index`, `end_index`, `original`, `replacement`) | `kept` (indexes into `corrections`), `selection` `{start, end, original, corrected}` as the response has it, `corrected` (the whole text with only the kept fixes applied) |

## Adding a case

Add the input, run `npx jest tests/unit/selection-range.test.ts` in `backend/`, and take the
expected value from the server code, never from a client port. If a client disagrees with a case,
the server behaviour is the reference unless the case shows a server bug; then fix the server and
the case in one PR.
