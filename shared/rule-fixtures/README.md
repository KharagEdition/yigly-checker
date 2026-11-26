# Rule fixtures shared by every client

The instant ("basic") check runs two rule engines on the device: Harper for English and the Tibetan
rule engine for Tibetan. Each engine must read only its own script, on every client. These files are
the language-neutral contract, so the extension (TypeScript) today, and the web app, desktop app,
backend, Android (Kotlin) and iOS (Swift) later, give the same answers. A case that fails on one
client is a client bug to fix, never a fixture to edit on one side only.

| File | What it fixes | Code | Test |
|---|---|---|---|
| `script-split.json` | Which parts of a text are Tibetan, which are Latin (English), and which are in no run (other scripts, spaces, emoji, digits between scripts) | `shared/basic-check/split.ts` | `Extension/tests/unit/shared/split.test.ts` |
| `dictionary.json` | The personal dictionary: which words can be added, where they occur (English case and possessives, Tibetan whole syllables and joined particles), which suggestions touch them, list add/remove, and when to offer to add a word the user keeps dismissing ([plan](../../docs/engineering/PERSONAL-DICTIONARY-PLAN.md)) | `backend/src/utils/basic-check/dictionary.ts` | `backend/tests/unit/dictionary.test.ts` |

How the split is used (only when the text has Tibetan; English-only text goes to Harper whole): a
Latin run of 3 words or more is an English sentence and goes to Harper (at most 20 per check); a
shorter one is a name or brand and is not checked by Harper. The Tibetan engine reads the whole text,
so the end of a Tibetan run is not taken for the end of the text, and only its results inside a
Tibetan stretch are kept: from the first to the last Tibetan run between two English sentences, short
Latin runs included. Punctuation where a Tibetan word meets English belongs to the English (no PUNCT-11
on an English full stop). Harper's results are moved back to offsets in the whole text, and results
that overlap are dropped.

Run: `cd Extension && npx vitest run tests/unit/shared`.
