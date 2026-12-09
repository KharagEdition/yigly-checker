# Review fixtures

Test vectors for the rules that put a server's fixes onto the user's text. The Desktop app
(Rust, `Desktop/src-tauri/src/`) and the browser extension (TypeScript, `Extension/src/core/`)
must give the same answers. Plan: `docs/extension/BROWSER-EXTENSION-PLAN.md` §5.5.

The expected values were produced by running Desktop's own Rust code (`issue.rs`, `offsets.rs`,
`check_window` in `session.rs`) on the inputs, not by the TypeScript port.

- The extension runs every file in `Extension/tests/unit/core/review-fixtures.test.ts`.
- **Follow-up:** Desktop's Rust tests should read the same files (a separate PR).

## Format

Each file is a JSON array of cases:

```json
{ "name": "what the case shows", "input": { ... }, "expected": { ... } }
```

All offsets are UTF-16 code units. Non-ASCII characters are written as `\uXXXX` escapes so that no
editor or tool can normalise them (several cases depend on text that is *not* NFC).

A **text** is a string, or an array of parts joined together, where a part is a string or
`{ "repeat": "word ", "times": 2000 }` (the string repeated). Long texts are written this way.

An **issue** is `{ "id", "type", "start", "end", "original", "replacement" }`.

## Files

| File | Rule | `input` | `expected` |
|---|---|---|---|
| `offsets.json` | A check's answer placed on the field: drop unsafe fixes and number the rest from 0, undo the server's trim and NFC normalisation, add the window start, then find each fix in the text and drop what is missing or overlaps | `text`; optional `windowStart` (the part sent is `text` from there to the end); `serverText` (the response's `original`); `corrections` (the response's, `error_type` … `end_index`) | `issues` |
| `safety-filters.json` | A server fix is dropped when the replacement is longer than max(200, 4 × original), adds a hidden or control character, removes a list bullet, or changes nothing | `original`, `replacement` | `acceptableReplacement`, `keepsListMarkers`, `kept` (all three rules and replacement ≠ original) |
| `windows.json` | The part of a long text sent for a check | `text`, `caret` (null = end of text), `maxChars` | `start`, `end` of the part |
| `follow-edits.json` | Fixes re-found after the user typed: each within 40 units of its old place, overlaps dropped, returned in id order | `text` (now), `issues` (offsets from before) | `issues` |

In `offsets.json` the TypeScript port undoes the trim explicitly while Desktop finds such fixes by
drift (within 40 units); both give the same results for these cases.

Desktop and the extension search away from the old offset only for an `original` of 3 units or more,
and only where it is whole words (Tibetan: between tsheg or shad). Android and iOS do not yet; every
case here holds for both rules, so add none that depends on the difference. When the text changes,
Desktop and the extension first move fixes through the change and drop the ones it overlaps
(`follow`), which these files do not cover.

## Adding a case

Add the input with `"expected": null`, compute the expected value with Desktop's Rust functions,
and never by copying the TypeScript output. If the two disagree, the Rust behaviour is the
reference unless the difference is a deliberate, commented deviation.
