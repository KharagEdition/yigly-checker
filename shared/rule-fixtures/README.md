# Rule fixtures shared by every client

The instant ("basic") check runs two rule engines on the device: Harper for English and the Tibetan
rule engine for Tibetan. Each engine must read only its own script, on every client. These files are
the language-neutral contract, so the extension (TypeScript) today, and the web app, desktop app,
backend, Android (Kotlin) and iOS (Swift) later, give the same answers. A case that fails on one
client is a client bug to fix, never a fixture to edit on one side only.

| File | What it fixes | Code | Test |
|---|---|---|---|
| `script-split.json` | Which parts of a text are Tibetan, which are Latin (English), and which are in no run (other scripts, spaces, emoji, digits between scripts) | `shared/basic-check/split.ts` | `Extension/tests/unit/shared/split.test.ts`, Android `TibetanRulesTest` (through the bundle) |
| `tibetan-quick-check.json` | What the Tibetan rules answer on the Tibetan runs of a text (156 cases: every 5th reviewed benchmark text plus mixed-script cases). **Generated**, do not edit: expected answers come from the extension's `basicCheck` with no English linter | `shared/basic-check/quick.ts` → `shared/rules-bundle/yigly-rules.min.js` | Android `TibetanRulesTest` (real QuickJS on the JVM) |

How the split is used: Tibetan runs go to the Tibetan engine, Latin runs to Harper, results are moved
back to offsets in the whole text, and results that overlap are dropped. In a text that also has
Tibetan, a Latin run of fewer than 3 words is not checked (a name or brand, not a sentence).

Run: `cd Extension && npx vitest run tests/unit/shared`; Android: `cd Android/YiglyChecker && ./gradlew :app:testDebugUnitTest --tests '*TibetanRulesTest'`.

## The phones' rules bundle

The phones cannot run TypeScript, so `tools/rules-bundle/build.mjs` (esbuild) bundles `quick.ts` and
`split.ts` (with the backend's Tibetan engine they import) into one JS file,
`shared/rules-bundle/yigly-rules.min.js` (no host APIs; JSON in, JSON out through `globalThis.YiglyRules`),
and writes `tibetan-quick-check.json`. Before writing, it proves the fresh bundle in a bare JS context
against `script-split.json` and against `basicCheck` on all 734 reviewed Tibetan benchmark texts. Both
files are committed; CI runs `node build.mjs --check` in the Android job and fails when either no longer
matches a fresh build. After changing a Tibetan rule or anything in `shared/basic-check/`:

```sh
cd tools/rules-bundle && npm ci && node build.mjs   # then commit both files
```
