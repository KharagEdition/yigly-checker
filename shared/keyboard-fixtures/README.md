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
| `typing.json` | `TypingEngine` key by key (shift, the ྄ stack key, tsheg, Wylie commit, autocorrect + undo), `TypingContext`, word case, edit distance | `TypingFixtureTests` | `TypingFixtureTest` |
| `tibetan-fixture.ylm` + `tibetan-fixture-parity.json` | A 2,500-syllable test model and the Python reference's log-probabilities and top-3 lists | `TibetanPredictionTests` | `TibetanPredictFixtureTest` |
| `tibetan-predict.json` | Prediction, completion, correction, autocorrect decisions, personal learning | `TibetanPredictFixtureTests` | `TibetanPredictFixtureTest` |
| `english.json` | The LatinIME engine on the real `en_US.ygld`: typos, completions, next word, learned words, key geometry, user dictionary | `EnglishFixtureTests` | `EnglishFixtureTest` |
| `alternates.json` | Long-press tables (whole), labels, strip slide math, theme switch | `AlternatesFixtureTests` | `AlternatesFixtureTest` |
| `layout.json` | Every key of every page (label, action, width, style) | `LayoutFixtureTests` (the Tibetan letter grid and QWERTY geometry, the parts YiglyCore holds) | `LayoutFixtureTest` (all pages) |
| `number-pad.json` | The number pad for number, PIN, phone and date fields: the key rows of each field kind, when the 123 ⇄ ༡༢༣ key shows and when Tibetan digits are typed; Android's `inputType` → pad | not yet (the iOS pad is being built; it must produce these rows) | `NumberPadTest` |
| `split-layout.json` | The landscape split keyboard: every page of `layout.json` cut into a left and a right half, the rule of the cut, the width shares, and the number pad in the middle | not yet (the iOS split must produce these halves) | `SplitLayoutTest` |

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
  `switchScript`, `toggleWylie`, `return`; `{"text": "..."}` types text that would
  clash with those; `{"key": "shift", "after": 0.1}` sets the seconds the clock advances after
  the key (default 1; the double-tap window is 0.35). `{"choose": "...", "kind": "..."}` taps a
  suggestion, `{"chooseFirstSuggestion": true}` the first one on the bar.
- `layout.json` is generated from the Kotlin layouts (`LayoutFixtureTest` with
  `YIGLY_WRITE_FIXTURES=1`) after they are changed to match `iOS/Keyboard/Layout`; review the diff.
- `number-pad.json` is generated from the Kotlin pad (`NumberPadTest` with `YIGLY_WRITE_FIXTURES=1`).
- `split-layout.json` is generated from the Kotlin cut (`SplitLayoutTest` with `YIGLY_WRITE_FIXTURES=1`). `rule` says how a row is cut (a key goes left when its centre is at or before the middle of its row, the wide bar, space or the Tibetan letters' ་, is cut in two, each half-row is then stretched to widths that add up to 10). `shares`: `gapPercent` is the user's "Space between the halves" in percent of the keyboard's width (`min`, `max`, `step`, `default`; with the middle number pad at least `minWithNumberPad`) and each half gets half of the rest, `centredNumberPad` is a numeric field's pad. `pages.english.{letters,numbers,symbols}` and `pages.tibetan.{letters,shifted,numbers,symbols,wylie}` are `layout.json`'s pages (globe shown, return label `return`) as `{left, right}`, each a list of rows of keys in `layout.json`'s key format, widths rounded to six decimals. `noGlobe.{englishLetters,tibetanLetters}` are Android's letter pages (no globe key). `middlePad` lists `{keyboardTibetan, tibetanDigits, rows}`: three keys of width 10/3 per row; `tibetanDigits` starts equal to `keyboardTibetan` and the `toggleDigits` key flips it; action `none` with style `spacer` is an empty slot.
  `pads` is a list of cases. Each case gives the field (`kind`: `number`, `pin`, `phone` or
  `datetime`; `signed` and `decimal`, which only matter for `number`), the keyboard's language
  (`keyboardTibetan`) and the digits chosen now (`tibetanDigitsChosen`), then what must follow:
  `defaultTibetan` (what `tibetanDigitsChosen` starts as when such a field opens: true only for
  `number` and `datetime` on a Tibetan keyboard, i.e. "Open with: Tibetan"; the toggle key flips
  it for that field), `showsDigitToggle`, `typesTibetanDigits` and `rows`. A row is a list of keys in `layout.json`'s
  format (`label`, `action`, `text` for a text key, `width` in tenths of the row, `style`), with two
  additions: action `toggleDigits` (the 123 ⇄ ༡༢༣ key; its label names the digits it switches to)
  and action `none` with style `spacer` (an empty slot: nothing drawn, nothing pressed, it keeps
  the digits in their columns). The return label is `return`. The rule the cases encode: Tibetan
  digits are typed only on a Tibetan keyboard and only in number and date fields, where the pad opens
  on them and the key switches to 123. A PIN field has the toggle on every keyboard and opens on 123;
  ༡༢༣ changes its labels only, the keys still type 0–9. A phone field has no toggle. `androidInputTypes` is
  Android only (`EditorInfo.inputType` → field, `null` = the usual keyboard); iOS maps its own
  keyboard types to the same four kinds.
- Expected English results come from the real dictionary; if the dictionary is rebuilt
  (`iOS/Tools/EnglishDictionary`), re-check `english.json` on both platforms.
