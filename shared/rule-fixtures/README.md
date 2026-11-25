# Rule fixtures shared by every client

The instant ("basic") check runs two rule engines on the device: Harper for English and the Tibetan
rule engine for Tibetan. Each engine must read only its own script, on every client. These files are
the language-neutral contract, so the extension (TypeScript) today, and the web app, desktop app,
backend, Android (Kotlin) and iOS (Swift) later, give the same answers. A case that fails on one
client is a client bug to fix, never a fixture to edit on one side only.

| File | What it fixes | Code | Test |
|---|---|---|---|
| `script-split.json` | Which parts of a text are Tibetan, which are Latin (English), and which are in no run (other scripts, spaces, emoji, digits between scripts) | `shared/basic-check/split.ts` | `Extension/tests/unit/shared/split.test.ts` |

How the split is used: Tibetan runs go to the Tibetan engine, Latin runs to Harper, results are moved
back to offsets in the whole text, and results that overlap are dropped. In a text that also has
Tibetan, a Latin run of fewer than 3 words is not checked (a name or brand, not a sentence).

Run: `cd Extension && npx vitest run tests/unit/shared`.
