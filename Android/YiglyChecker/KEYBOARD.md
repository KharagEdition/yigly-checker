# The Yigly keyboard on Android

An input method (`InputMethodService`) inside the Yigly Checker app, the Android twin of the iOS
keyboard extension (`iOS/README.md` describes the design; this file only says what differs). One
APK, one sign-in: the floating pill (accessibility service) keeps working, the keyboard is another
way in, sharing the API client, tokens, plan limits and events.

## Where the code is

| Package (`com.kharagedition.yiglychecker.keyboard`) | iOS counterpart | What it is |
|---|---|---|
| `core` | `YiglyCore/Suggest`, `Typing`, `Settings` | `Suggestion`, `TypingContext`, `SuggestionEngine`, `TypingEngine`, `KeyAction`, `TextDocument` + `DocumentEditor`, long-press alternates and strip math, `KeyboardSettings` over a `KeyValueStore` |
| `core.tibetan` | `YiglyCore/Tibetan` | Script rules, syllable checks (eroux rules, CC0), `TibetanText` normalization/context, the EWTS `WylieConverter` (buda-base/ewts-converter, Apache-2.0) |
| `core.predict` | `YiglyCore/Predict` | `.ylm` reader, error model + key grid, `TibetanSuggestionEngine`, `PersonalLexicon` |
| `core.english` | `YiglyEnglish` | `.ygld` reader, `TrieBuilder`, key geometry, the LatinIME typing search, `LatinEnglishEngine`, `LearnedWords` |
| `layout` | `Keyboard/Layout` | `EnglishLayout`, `TibetanLayout` (the Monlam keyboard's key positions: letters, Shift, ༡༢༣, #+=; and Wylie) |
| `ime` | `Keyboard/*.swift`, `Views` | `YiglyInputMethodService`, `InputConnectionDocument`, `KeyboardModel` + `KeyPressState`, the Compose keyboard, `KeyboardAssistant` (the ✨ panel) and `KeyboardEngines` (models and preferences) |

The models are the iOS files, read as assets through Gradle (`app/build.gradle.kts`, `sourceSets`):
`tibetan.ylm` (11 MB) and `en_US.ygld` (7.7 MB), memory-mapped uncompressed from the APK.
Preferences live in the `yigly_keyboard` shared preferences with the same keys as the iOS App
Group defaults (`script`, `wylie`, `autocorrect`, `soundEnabled`, `hapticsEnabled`).

## Setup in the app

Home shows a *Yigly keyboard* card (on/off) that opens the setup screen
(`presentation/screens/keyboard/KeyboardSetupScreen.kt`): the enable step (opens the system
keyboard settings), the choose step (opens the keyboard picker), a field to try it, and the
switches. The manifest registers the service with `android.view.InputMethod` and `res/xml/method.xml`.

First-run setup (`presentation/screens/setup/SetupScreen.kt`, H1) also writes keyboard settings:
what you write sets `script` (English → `english`; Tibetan or both → `tibetan`), the layout question
sets `wylie`, and "What do you want help with most?" sets **`aiHelpFocus`** = `spelling` | `tone` |
`translate` (`keyboard/core/HelpFocus.kt`; absent = no answer). The one-tap AI buttons in the
suggestion bar (K1) put that button first. The key stays on the phone.

## Options (Android first)

Added after comparing with Gboard, SwiftKey and Samsung Keyboard. The settings use keys the iOS
keyboard can read too (`numberRow`, `keyboardHeight`, `keyPreview`, `recentEmoji`), but iOS does not
have these options yet.

- **Number row**: 1–0 above the letters (Tibetan ༡–༠ on the standard layout).
- **Keyboard height**: Short, Normal or Tall.
- **Landscape layout**: full width, split (the default) or split with a number pad; *Space between
  the halves* sets the gap (4–40 % of the width, 16 % by default).
- **Key preview**: the balloon over a pressed key can be turned off (long-press alternates still open).
- **Emoji page**: 🙂 in the bar; Recent plus eight categories, only emoji the phone can draw.
- **Space-bar slide**: slide a finger on space (or the Tibetan letters' wide ་ bar) to move the cursor.
- **⚙ in the bar**: opens these settings in the app (signed in or not).

Not yet: clipboard history, one-handed mode, themes and key borders, glide typing, voice input.

## Behaviour that differs from iOS (on purpose or by platform)

- **Backspace deletes one code point** (a vowel sign or a subjoined letter on its own), through
  `InputConnection.deleteSurroundingText`. iOS deletes whatever the host app's proxy deletes.
  `TypingEngine` is unaffected: it asks the document how many deletes a word takes.
- **Return performs the field's action** (Search, Send, Go, Done, Next) when the field has one and
  is single-line; otherwise it inserts a line break as on iOS.
- **No Full Access notion.** The ✨ panel needs only the app to be signed in. Typing and
  suggestions never leave the phone.
- **The ✨ panel reuses the Android assistant** (`AssistantController`, `CheckSession`, the Review /
  Rewrite / Humanize / Translate tabs of the pill's sheet) over the field's text, instead of a port of
  the iOS `AssistantModel`. Tab names follow the Android app ("Review" where iOS says "Check").
  Review runs as soon as the panel opens with text in the field, as the pill's sheet does; the
  other tabs run on a tap. Plan facts come from the app's cached quota, not a fresh `GET /v1/user/quota`.
- **No 👍/👎 in the panel yet**: the Android feedback sheet has a comment box the keyboard cannot
  type into (iOS has a chips-only form). The results still send the same events.
- **Theme** follows the app's Appearance setting (System / Light / Dark), as the pill does; Android
  fields don't request a keyboard appearance.
- **🌐** appears when the system says another keyboard is available (`shouldOfferSwitchingToNextInputMethod`).

## Tests

```bash
./gradlew :app:testDebugUnitTest --tests "com.kharagedition.yiglychecker.keyboard.*"
```

These run the shared fixtures in `shared/keyboard-fixtures` (see its README), the same files the
Swift tests run, plus the Python-reference parity of the model reader and the real English
dictionary. Running the keyboard on an emulator:

```bash
adb install -r app/build/outputs/apk/debug/app-debug.apk
adb shell ime enable com.kharagedition.yiglychecker/.keyboard.ime.YiglyInputMethodService
adb shell ime set com.kharagedition.yiglychecker/.keyboard.ime.YiglyInputMethodService
adb shell am start -n com.kharagedition.yiglychecker/.DemoFieldActivity   # debug builds: a plain field
```

## Screenshots (emulator, Medium Phone API 37)

`docs/keyboard/`: `tibetan-layout.png` (standard layout with sentence-start predictions),
`tibetan-prediction-legs.png` (བཀྲ་ཤིས་བདེ་ → ལེགས first), `tibetan-completion-leg.png` (ལེག offers ལེགས,
no autocorrect), `english-layout.png`, `english-prediction-you.png` ("how are " → you),
`wylie-preview.png` (live EWTS preview in the bar), `assistant-panel.png` (the ✨ panel's tabs).
