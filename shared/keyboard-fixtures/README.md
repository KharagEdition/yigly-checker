# Keyboard fixtures shared by iOS and Android

The Yigly keyboard exists twice: in Swift (`iOS/Packages/YiglyCore`, `iOS/Keyboard`) and in
Kotlin (`Android/YiglyChecker/app/src/main/java/com/kharagedition/yiglychecker/keyboard`). The
Kotlin files are ports of the Swift ones, class for class. This folder holds the language-neutral
test cases both run, so the two keyboards are tested as one product: a case that fails on one
platform and passes on the other is a platform difference to fix, never a fixture to edit on one
side only.

| File | What it checks | Swift test | Kotlin test |
|---|---|---|---|
| `ewts-test.txt` | All 210 jsewts EWTS vectors (Apache-2.0, `EWTS-TEST-LICENSE.txt`) | `WylieConverterTests` | `WylieFixtureTest` |
| `wylie-extra.json` | Extra Wylie cases, exact warnings, every-prefix safety | `WylieFixtureTests` | `WylieFixtureTest` |
| `tibetan-script.json` | Stack key forms, tsheg/shad rules, syllable checks, normalization, context parsing | `TibetanScriptFixtureTests` | `TibetanScriptFixtureTest` |
| `typing.json` | `TypingEngine` key by key (shift, stack, tsheg, Wylie commit, autocorrect + undo), `TypingContext`, word case, edit distance | `TypingFixtureTests` | `TypingFixtureTest` |
| `tibetan-fixture.ylm` + `tibetan-fixture-parity.json` | A 2,500-syllable test model and the Python reference's log-probabilities and top-3 lists | `TibetanPredictionTests` | `TibetanPredictFixtureTest` |
| `tibetan-predict.json` | Prediction, completion, correction, autocorrect decisions, personal learning | `TibetanPredictFixtureTests` | `TibetanPredictFixtureTest` |
| `english.json` | The LatinIME engine on the real `en_US.ygld`: typos, completions, next word, learned words, key geometry, user dictionary | `EnglishFixtureTests` | `EnglishFixtureTest` |
| `alternates.json` | Long-press tables (whole), labels, strip slide math, theme switch | `AlternatesFixtureTests` | `AlternatesFixtureTest` |
| `layout.json` | Every key of every page (label, action, width, style) | `LayoutFixtureTests` (the Tibetan letter grid and QWERTY geometry, the parts YiglyCore holds) | `LayoutFixtureTest` (all pages) |

The models the keyboards ship are not copied here: `iOS/Keyboard/Resources/tibetan.ylm` and
`iOS/Packages/YiglyCore/Sources/YiglyEnglish/Resources/en_US.ygld` are the one source of truth;
the Android build reads them as assets through Gradle source dirs (`app/build.gradle.kts`).

## Running

Swift (from the repository root, so the tests can find this folder by path):

```bash
docker run --rm -v "$PWD:/repo" -w /repo/iOS/Packages/YiglyCore swift:6.0 swift test
```

Kotlin:

```bash
cd Android/YiglyChecker && ./gradlew :app:testDebugUnitTest --tests "com.kharagedition.yiglychecker.keyboard.*"
```

## Editing

- Strings are exact code points. Use `\uXXXX` escapes where a precomposed and a decomposed form
  would look alike (U+0F73 vs U+0F71 U+0F72).
- `typing.json` keys: a plain string is a text key, except `space`, `backspace`, `shift`,
  `subjoin`, `switchScript`, `toggleWylie`, `return`; `{"text": "..."}` types text that would
  clash with those; `{"key": "shift", "after": 0.1}` sets the seconds the clock advances after
  the key (default 1; the double-tap window is 0.35). `{"choose": "...", "kind": "..."}` taps a
  suggestion, `{"chooseFirstSuggestion": true}` the first one on the bar.
- `layout.json` is generated from the Kotlin layouts (`LayoutFixtureTest` with
  `YIGLY_WRITE_FIXTURES=1`) after they are changed to match `iOS/Keyboard/Layout`; review the diff.
- Expected English results come from the real dictionary; if the dictionary is rebuilt
  (`iOS/Tools/EnglishDictionary`), re-check `english.json` on both platforms.
