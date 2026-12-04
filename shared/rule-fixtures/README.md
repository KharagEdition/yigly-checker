# Rule fixtures shared by every client

The instant ("basic") check runs two rule engines on the device: Harper for English and the Tibetan
rule engine for Tibetan. Each engine must read only its own script, on every client. These files are
the language-neutral contract, so the extension (TypeScript) today, and the web app, desktop app,
backend, Android (Kotlin) and iOS (Swift) later, give the same answers. A case that fails on one
client is a client bug to fix, never a fixture to edit on one side only.

| File | What it fixes | Code | Test |
|---|---|---|---|
| `script-split.json` | Which parts of a text are Tibetan, which are Latin (English), and which are in no run (other scripts, spaces, emoji, digits between scripts) | `shared/basic-check/split.ts` | `Extension/tests/unit/shared/split.test.ts`, Android `TibetanRulesTest` (through the bundle), iOS `JSCRulesEngineTests` (through the bundle, macOS only) |
| `tibetan-quick-check.json` | What the Tibetan rules answer on the Tibetan runs of a text (156 cases: every 5th reviewed benchmark text plus mixed-script cases). **Generated**, do not edit: expected answers come from the extension's `basicCheck` with no English linter | `shared/basic-check/quick.ts` → `shared/rules-bundle/yigly-rules.min.js` | Android `TibetanRulesTest` (real QuickJS on the JVM); iOS `TibetanRulesTests` (the Swift side, Linux and CI) and `JSCRulesEngineTests` (real JavaScriptCore, macOS only) |
| `english-basic-check.json` | The English basic check (and the whole check on mixed text): what Harper reads (`inputs`, `harperPlan`), what harper.js 3.2.0 answers for each input (`lints`, British, the Himalayan list and the case's `words` imported) and the extension's `basicCheck` answer. **Generated** from `tools/rules-bundle/english-cases.json`, do not edit | `shared/basic-check/basic.ts` (`basicCheckFromLints`, in the bundle) + `Android/harper-native` (native harper-core 3.2.0) | `Extension/tests/unit/shared/english-fixture.test.ts` (real harper.js), `tools/rules-bundle/build.mjs` (the bundle), Android `HarperParityTest` (native Harper built for the JVM + QuickJS) and `HarperDeviceParityTest` (the phone's `.so`, instrumentation) |
| `english-rules.json` | **iOS only.** The keyboard's own few English rules (layer 2 of its English checking; Harper does not fit in the keyboard): repeated word, a/an, capital after . ! ? and "I", spacing. Cases named `none-*` are false alarms that must never fire (other languages, Wylie, links, code, abbreviations, acronyms). Written by hand | `shared/basic-check/english-rules.ts` (`YiglyRules.englishRules` in the bundle) | `Extension/tests/unit/shared/english-rules.test.ts`, `tools/rules-bundle/build.mjs` (the bundle), iOS `EnglishRulesTests` (Swift half; real JavaScriptCore on a Mac). The web app, extension, desktop app and Android keep Harper and never call it |
| `dictionary.json` | The personal dictionary: which words can be added, where they occur (English case and possessives, Tibetan whole syllables and joined particles), which suggestions touch them, list add/remove, and when to offer to add a word the user keeps dismissing ([plan](../../docs/engineering/PERSONAL-DICTIONARY-PLAN.md)) | `backend/src/utils/basic-check/dictionary.ts` | `backend/tests/unit/dictionary.test.ts` |

How the split is used (only when the text has Tibetan; English-only text goes to Harper whole): a
Latin run of 3 words or more is an English sentence and goes to Harper (at most 20 per check); a
shorter one is a name or brand and is not checked by Harper. The Tibetan engine reads the whole text,
so the end of a Tibetan run is not taken for the end of the text, and only its results inside a
Tibetan stretch are kept: from the first to the last Tibetan run between two English sentences, short
Latin runs included. Punctuation where a Tibetan word meets English belongs to the English (no PUNCT-11
on an English full stop). Harper's results are moved back to offsets in the whole text, and results
that overlap are dropped.

Run: `cd Extension && npx vitest run tests/unit/shared`; Android: `cd Android/YiglyChecker && ./gradlew :app:testDebugUnitTest --tests '*TibetanRulesTest'`; iOS: `cd iOS/Packages/YiglyCore && swift test --filter 'TibetanRules|JSCRulesEngine'` (on a Mac for the JavaScriptCore half; on Linux those tests compile out).

## The phones' rules bundle

The phones cannot run TypeScript, so `tools/rules-bundle/build.mjs` (esbuild) bundles `quick.ts` and
`split.ts` (with the backend's Tibetan engine they import) into one JS file,
`shared/rules-bundle/yigly-rules.min.js` (no host APIs; JSON in, JSON out through `globalThis.YiglyRules`),
and writes `tibetan-quick-check.json` and `english-basic-check.json` (with harper.js, a dev dependency there). Before writing, it proves the fresh bundle in a bare JS context
against `script-split.json`, `dictionary.json` (the bundle also has the personal dictionary's functions;
`tibetanQuickCheck(text, words?)` takes the words as a JSON array; the API is listed in
`tools/rules-bundle/entry.ts`) and against `basicCheck`, with and without dictionary words, on all 734 reviewed Tibetan benchmark texts. Both
files are committed; CI runs `node build.mjs --check` in the Android job and fails when either no longer
matches a fresh build. After changing a Tibetan rule or anything in `shared/basic-check/`:

```sh
cd tools/rules-bundle && npm ci && node build.mjs   # then commit both files
```
