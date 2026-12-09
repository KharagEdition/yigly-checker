# Android ↔ iOS parity (2026-11-30)

What each mobile app has, where they differ, what was aligned in this round (Android + docs: #346, iOS: #345) and what is left.
The shared look both follow: [`MOBILE-DESIGN.md`](MOBILE-DESIGN.md).

**How this was checked.**
- **Android:** read the code (`Android/YiglyChecker/app/src/main`) and ran a debug build on the emulator (Medium Phone API 37), signed in, in English and Tibetan, light and dark. The screenshots are in [`mobile-parity/`](mobile-parity/).
- **iOS:** read the SwiftUI code only (`iOS/App`, `iOS/Keyboard`, `iOS/Shared`, `iOS/Packages/YiglyCore`). **Nothing on iOS has been compiled or run.** There is no Mac yet, and only YiglyCore's tests run (Docker `swift:6.0`).

Legend:
- ✅ means the same on both.
- ≈ means the same feature with a different look or small behaviour differences.
- ❌ means missing on one side.
- 🛠 means fixed in this round (PR for this doc).
- ⏭ means a follow-up, listed in §3.

## 1. Parity table

### App

| Area | Android | iOS | Behaviour | Look | Action |
|---|---|---|---|---|---|
| Navigation | One scrolling Home; avatar opens Settings; system back | Tab bar: Home · History · Account · Settings | — | ≈ native (MOBILE-DESIGN §6) | Keep native. ⏭ F5: iOS Account + Settings into the one Settings structure (Writing / App / Account) |
| Sign-in: email, Google, forgot password, check inbox | ✅ `LoginScreen` | ✅ `SignInView`, `CheckInboxView` | ✅ Same modes, 8-character password, neutral reset message, 60 s resend | ≈ Android: preview card + "Write Tibetan with confidence". iOS: "YC" tile + "Yigly Checker" | ⏭ F6: iOS header copy and preview |
| Sign in with Apple | Off (`APPLE_SIGN_IN_ENABLED=false`) | Off (`appleSignInEnabled=false`) | ✅ | — | Turn on together when ready |
| EN / བོད་ toggle on sign-in | ✅ | ✅ | ✅ | ✅ | — |
| Home | Greeting, assistant card, keyboard card, write box, 4 quick actions (Check, Tone, Translate, Humanize), usage row, recent drafts | Keyboard setup steps, "Try it here" text box, Report a problem | ❌ iOS cannot check text in the app | ❌ | ⏭ F1 (L) |
| Documents / editor | ✅ `DocumentScreen`: title, body with red underlines, N suggestions, Check / Tone / Translate / Humanize bar, save | Read-only "Saved documents" list in History | ❌ | — | ⏭ F1 |
| History of checks (on device) | ❌ | ✅ `HistoryView` (Check / Tone / Translate / Humanize, swipe to delete, Clear) | ❌ Android | — | ⏭ F2 (M) |
| Grammar check (AI): review cards, Accept, Dismiss, Accept all, "Wrong suggestion?", Add to dictionary, "you often keep X" after 3 dismissals | ✅ app sheet, pill, keyboard ✨ | ✅ keyboard ✨ only | ✅ Same states: checking, N suggestions, All done, write first, error + Try again | ≈ Android cards expand one at a time with a category label (Spelling, Grammar…). iOS shows every card open with a one-line reason | ⏭ F7 (S): pick one card style |
| Undo after Accept | ✅ Undo / Redo chip (pill, 5 s) | ❌ (Undo only after "Added to dictionary") | ❌ iOS | — | ⏭ F3 (S/M) |
| Instant rules (Tibetan, on device) | ✅ QuickJS, after 300 ms, when "Check while I type" is on | ✅ JavaScriptCore, same gate, badge on ✨ | ✅ Same bundle (`shared/rules-bundle`) | — | — |
| English instant rules (Harper) | ❌ | ❌ | ✅ (server only) | — | ⏭ (TESTING-PLAYBOOK gap, not mobile parity) |
| "Basic check" label (rules-only result) | ❌ No label; AI-down notice only | ❌ Same | ✅ | ✅ | — |
| Rewrite (tone) | ✅ 9 modes, 3 versions, "3 more", Use | ✅ Same 9 modes, same flow | ✅ | ≈ Material icons vs SF Symbols with the same meanings | — |
| Humanize | ✅ Natural, Scholar, Storyteller, Concise, My voice (50+ characters); Premium | ✅ Same | ✅ | ✅ | — |
| Reply (A1) | ⏳ Android PR (feat-ai-actions) | ✅ keyboard ✨ Reply tab: selection or Paste (on tap), Positive / Neutral / Decline politely / Respectful, 3 replies, 3 more, Use (uncompiled) | ⏳ check when both land | — | iOS has no intent box (keyboard can't type into its own fields) |
| More: Summary, Continue writing, Explain, Honorific (A2) | ⏳ Android PR (feat-ai-actions) | ✅ keyboard ✨ More tab (uncompiled); Honorific only when the server's capabilities say so | ⏳ check when both land | — | — |
| My tones + grammar notes, My assistants (A4, A5, Premium) | ⏳ Android PR (feat-ai-actions) | ≈ keyboard runs them (My tones chips in Rewrite, My assistants chips in More; uncompiled). ❌ no settings screen to edit them yet | ⏳ | — | ⏭ iOS settings screen (view/edit/delete tones, grammar notes, assistants from presets; Premium edits; after Premium ends: read-only + Upgrade + Delete all with a confirm, `DELETE /v1/user/ai-preferences`) |
| Translate | Two language chips + swap + searchable picker (96 languages, "Suggested") | "To" chips: English, བོད་ཡིག, + the account's language | ❌ iOS has no picker or swap | — | ⏭ F4 (M): use `shared/languages/languages.json` |
| Personal dictionary | ✅ Was hidden under "Language and theme". 🛠 Now its own **Settings › App › Your dictionary** screen | ✅ Settings › App › Your dictionary | ✅ Add, search, remove, count n / 1000, sync | 🛠 Android now uses the Settings card style, Ink "Add" button | — |
| Plan & usage, Upgrade, Compare plans | ✅ Stat cards; Upgrade opens the website `#pricing` | ✅ Same | ✅ | ✅ | — |
| Usage on Home | ✅ Usage row | ❌ | — | — | Covered by F1 |
| In-app purchase | ❌ (website) | Dormant StoreKit code, not started | ✅ (both use the website) | — | — |
| "Get Yigly on your computer" card (Copy link, Share; Windows) | ✅ Settings, under Account (2026-12-07, H4) | ❌ | ❌ iOS | — | ⏭ iOS: same card in Settings with `ShareLink` and `UIPasteboard`; same strings (`cc_*`) |
| Feedback: 👍 / 👎, Wrong suggestion, Report a problem | ✅ | ✅ | ✅ Same topic chips (Grammar, Rewrite, Humanize, Translate, Write, Keyboard, Something else) | ✅ | — |
| Help: contact, website, privacy, terms | ✅ Help and feedback screen | ✅ Settings › About | ✅ | 🛠 Android Help moved from the old blue style to the Settings style. Email subject is now "Yigly Checker for Android" (iOS: "… for iOS") | — |
| FAQ | ✅ 3 questions + 5 Premium and payment questions and a Contact support row (2026-12-07, H3) | 3 questions in Settings (en + bo); ❌ no Premium questions | ≈ iOS lacks the Premium questions | ≈ native disclosure rows | ⏭ iOS: add the Premium questions once StoreKit purchase exists (answers say "App Store" instead of "Google Play") |
| Guides page (Try it here + guide videos, en/bo) | ✅ Settings › Writing › Guides (2026-12-07, H2); videos hidden until recorded | ❌ | ❌ iOS | — | ⏭ iOS: Guides list from the same video links (copy `Guides.kt` entries), after F11 for the demo |
| **Version + "last updated"** | 🛠 Added: "Version 1.60 (60) · Updated 2026-11-30" at the end of Help and feedback | 🛠 Same line in Settings › About (was "Version 1.0 (1)") | ✅ The date is the commit date at build time, not the phone clock | ✅ | Mac check (§4) |
| Interface language | Language and theme: English / Tibetan / **Hindi**; Writing preferences chips; sign-in toggle | Profile chips English / བོད་ཡིག; sign-in toggle | ≈ Hindi only on Android (fr strings exist but can't be chosen) | 🛠 Android "Language and theme" moved to the Settings style | ⏭ F8: decision for Tashi, keep Hindi on Android only or drop it |
| Theme (System / Light / Dark) | ✅ Setting | Follows the system | — | Native (MOBILE-DESIGN §6) | — |
| Notifications | Topic switches only; no messaging service in the app, so nothing arrives | ❌ | — | — | ⏭ F10 (XS): hide the Android row until push exists |
| About you, privacy consents, your devices, download my data, delete account (type DELETE) | ✅ | ✅ | ✅ | ✅ | — |
| Onboarding | Setup questions (what you write, Tibetan layout, AI help first, Rewrite style; 2026-12-07, H1) + Accessibility + "ready" card with Change, then Tutorial "Try it here" with the real pill | Keyboard setup steps only | ≈ platform; ❌ iOS has no setup questions | — | ⏭ F11 (M): iOS tutorial for the keyboard ✨. ⏭ iOS: the same questions writing the App Group keys `script`, `wylie`, `aiHelpFocus` and the account `rewriteStyle` |
| Floating button over other apps | ✅ Accessibility pill, drag, block per app | Not possible on iOS | Native | — | — |

### Keyboard

| Area | Android | iOS | Behaviour | Look | Action |
|---|---|---|---|---|---|
| Layouts: English QWERTY + 123 + #+=, Tibetan standard (Windows "Tibetan (PRC) – Updated", ◌ྐ stack key, Shift page), ༡༢༣ page, Wylie with live preview | ✅ | ✅ | ✅ `shared/keyboard-fixtures` (both suites pass) | ≈ key colours copy each platform's stock keyboard (on purpose) | — |
| Suggestions: English (LatinIME port), Tibetan n-gram + error model, verbatim in quotes | ✅ | ✅ (UITextChecker fallback) | ✅ Same fixtures | ✅ | — |
| Long-press alternates | ✅ | ✅ | ✅ Same table | — | — |
| Clipboard: 1 hour, pin, remove, clear | ✅ | ✅ | ✅ | ✅ | — |
| Size and fit (K2): height slider 80–130 % (Short/Normal/Tall migrate to 88/100/112), separate landscape height, key text size 80–140 %, borderless letter keys, live preview row | ✅ Keyboard settings › Size (2026-12-07) | ❌ Short / Normal / Tall only | ≈ Android saves the height as a number in `keyboardHeight`; iOS still reads the old names | — | ⏭ iOS gap: read a number from `keyboardHeight` (keep the old names as 88/100/112), add `keyboardHeightLandscape`, `keyTextSize`, `borderlessKeys`; sliders in `SettingsView` |
| Clipboard choices (K3): keep for 1 hour / 1 day / until deleted, keep 10 / 25 / 50, Clear all (pinned too) | ✅ Keyboard settings (2026-12-07) | ❌ fixed 1 hour | ≈ Same default (1 hour); Android keeps 25 unpinned by default (was 20) | — | ⏭ iOS gap: `clipboardKeep` (`hour`/`day`/`forever`) and `clipboardLimit` keys in `KeyboardSettings.swift`, read by the clipboard store, rows in `SettingsView` |
| Emoji: Recent + 9 categories | ✅ | ✅ | ✅ | ✅ | — |
| Paste what you copied (K5): chip at the start of the bar for 1 minute after a copy, first 16 characters, once per copy; never in password, incognito or number fields, never for sensitive clips, only with clipboard history on | ✅ (2026-12-07) | ❌ | — | — | ⏭ iOS gap: port `PasteOffer.kt` (iOS reads `UIPasteboard` only with Full Access and shows the system paste banner; check `UIPasteboard.detectPatterns` before reading) |
| Emoji skin tone (K6): long-press a hand or person emoji for six tones; one remembered choice for all; recents keep one copy per emoji | ✅ (2026-12-07) | ❌ | — | — | ⏭ iOS gap: `emojiSkinTone` key, same `Emoji_Modifier_Base` list as `EmojiSkinTone.kt`, long-press strip in the emoji page |
| ✨ assistant panel: Review · Rewrite · Reply · Humanize · Translate · More (iOS tabs scroll sideways when they don't fit) | ✅ | ✅ | ✅ (Translate differs, see F4) | ✅ | — |
| Settings: open with script, Wylie, autocorrect, sound, vibration / haptic, number row, height (Short / Normal / Tall), key preview, clipboard history | ✅ | ✅ | ✅ Autocap always on in both; no "suggestions off" switch in either | ≈ "Check while typing" is under Keyboard on iOS and under "Assistant in other apps" on Android | — |
| Keyboard colour themes (COLORS.md "Keyboard themes": 7 themes × light/dark token sets; Settings › Keyboard › Theme picker) | ✅ `KeyboardColorTheme` tokens, `KeyboardThemeScreen` (2026-12-07) | ❌ Colours are fixed in `KeyboardRootView.swift` (`Color.keyboardBackground`, `characterKey`, …), no theme setting | ❌ iOS | — | ⏭ F14 |
| Private / password fields | Off | Off | ✅ | — | — |
| One-tap AI buttons (K1): Check · Rewrite · Translate at the start of the suggestion bar (no second row); names when the bar is empty, icons when words show; a tap opens ✨ on that tab, nothing sent before; hidden in password, incognito, no-suggestion and number fields and while typing Wylie | ✅ (2026-12-07) | ❌ ✨ button only | — | ≈ muted icons, 40 dp | ⏭ iOS gap: port `AiBar.kt` (`aiBarButtons` key), buttons in `KeyboardRootView`'s bar, `AssistantModel` opened on a tab |
| Choose your AI buttons (A3): Keyboard settings › AI buttons; "In the bar" (drag handles, screen-reader move up / down, remove) and "More actions" (add, up to 3); the same order leads the ✨ panel tabs | ✅ (2026-12-07) | ❌ | — | — | ⏭ iOS gap: same `aiBarButtons` list in `SettingsView` (SwiftUI `List` with `.onMove`), panel tabs in that order |
| Undo key (K7): ↶ in the bar after the ✨ panel changed the text; undoes the run of AI changes back to what was written; only while the field is exactly as the panel left it | ✅ (2026-12-07) | ❌ (Undo only after "Added to dictionary") | — | — | ⏭ iOS gap: port `AiUndo.kt` into `AssistantModel`; overlaps F3 |
| Voice key (K7): 🎤 in the bar switches to the phone's voice keyboard; hidden when there is none and in password fields | ✅ (2026-12-07) | ❌ | — | — | ⏭ iOS gap: a keyboard extension cannot switch to dictation; the iOS answer is the system 🎤 under the keys, so only a hint is possible. Decide with B1 (Tibetan voice) |
| Typing switches (K4): double space adds a full stop, backspace undoes autocorrect, capitalise the first word (all on by default) | ✅ Keyboard settings (2026-12-07) | ❌ always on | ≈ Same defaults; iOS has no switches | — | ⏭ iOS gap: same three keys (`doubleSpacePeriod`, `backspaceUndoesAutocorrect`, `autoCapitalize`) in `KeyboardSettings.swift`, read in `TypingEngine.swift`, rows in `SettingsView` |

### Design tokens

| Token | Android | iOS | Action |
|---|---|---|---|
| Palette | `Theme.kt` + `BlackWhite.kt` | `Palette.swift` | 🛠 Android dark Ink was `#ECEDEF`; now `#ECEEF1` like COLORS.md and iOS |
| Group headers | Settings: grey UPPERCASE. Help, Language and theme, Keyboard, Assistant, Notifications: blue Title Case | Native grey UPPERCASE `Section` headers | 🛠 Help + Language and theme + Dictionary moved to grey. ⏭ F12 (S): `SectionLabel` (Keyboard setup, Assistant in other apps) and Notifications |
| Cards | 14 corners + Line border (old screens: 12 + shadow) | 14 + Line border | 🛠 for the three screens above |
| Inputs / buttons corner | 10 | 8 | 🛠 iOS app inputs and buttons set to 10 |
| Tibetan font | Noto Serif Tibetan (system serif), ×1.15, line ≈ 2× | System Tibetan (Kailasa), one step larger, +6 line spacing | ⏭ F9 (M): bundle Noto Serif Tibetan in iOS |

## 2. Screenshots (Android emulator, 2026-11-30)

| Before | After |
|---|---|
| ![Help before](mobile-parity/android-help-before-en.jpg) | ![Help after](mobile-parity/android-help-en.jpg) |
| ![Language before](mobile-parity/android-language-before-en.jpg) | ![Language and theme after](mobile-parity/android-language-theme-en.jpg) |

| Tibetan | Dark | Settings › App | Your dictionary |
|---|---|---|---|
| ![Help bo](mobile-parity/android-help-bo.jpg) | ![Help dark](mobile-parity/android-help-en-dark.jpg) | ![Settings app group](mobile-parity/android-settings-app-group-en.jpg) | ![Dictionary](mobile-parity/android-dictionary-en.jpg) |

| Keyboard, English | Keyboard, Tibetan |
|---|---|
| ![Keyboard en](mobile-parity/android-keyboard-en.jpg) | ![Keyboard bo](mobile-parity/android-keyboard-bo.jpg) |

**iOS (from the code, not seen).**
- **Settings:** an inset-grouped `List`.
  - Writing: script, Wylie, Autocorrect, Key sound, Haptic, Check while typing, Keyboard setup.
  - Keyboard layout: number row, height, key preview, clipboard history.
  - App: Profile, Your dictionary, history.
  - Frequently Asked Questions (new).
  - About: Privacy, Terms, Contact support, then the version line (new).
  - Account: signed in as, Sign out, Delete account.
- **Keyboard:** a 44 pt top bar with the Ink ✨ square, the suggestion strip, clipboard, emoji and ⚙. The key grid matches Android's (same layout fixtures).

## 3. Follow-ups (one PR each; not half-built here)

| # | What | Platform | Effort | Notes |
|---|---|---|---|---|
| F1 | In-app checking on iOS: Home write box + document editor (list, edit, save, Check / Tone / Translate / Humanize sheet) using the keyboard's `AssistantModel` | iOS | **L** (3–5 days + Mac) | Biggest gap. Reuses YiglyCore `ReviewSession`, `DocumentEditor`, `/v1/documents`. Also brings the usage row to Home. **Step 1 done:** YiglyCore `DocumentSession` / `DocumentList` (editor and list rules as Android's view models), `APIClient` get/create/update document, `TextBuffer` (Accept on the editor's text), `HomeUsage` (Android `UsageRow`), tested. **Step 2 done (uncompiled until a Mac build):** the editor (`DocumentEditorView`: title, text, Save, "Save your changes?", tool bar) and its Check / Tone / Translate / Humanize sheet (`EditorAssistant`, `EditorAssistantSheet`); History's saved documents open in it. **Step 3 done (uncompiled):** Home write box (new draft), Check grammar / Change tone / Translate / Humanize tiles (open the editor on that tool; lock on Tone/Translate when the Free extras are used up), usage row (`HomeUsage`), five recent drafts (open, swipe or long-press to delete with confirmation), reloaded when coming back from the editor. Needs a Mac build and a device pass |
| F2 | History of checks on Android (local, opt-out, Clear) like iOS `HistoryStore` | Android | **M** (1–2 days) | Settings › App › "Keep history on this phone". Privacy note: text stays on the device |
| F3 | Undo after Accept / Accept all in the iOS keyboard panel | iOS | **S–M** | `ReviewFixes` already keeps the old text; needs a chip like Android's `UndoChip` |
| F4 | iOS Translate: from/to chips, swap, searchable picker from `shared/languages/languages.json` | iOS | **M** | Android's `LanguageRepository` should also be checked against that file (TESTING-PLAYBOOK gap). **Step 1 done:** YiglyCore `TranslationLanguages` (the 95 of `languages.json`, checked against the file by a test; suggested first; search on English and native names) and `TranslatePair` (opening pair, pick from/to, swap; Android `AssistantController` rules), tested. **Step 2 done (uncompiled until a Mac build):** from/to chips, swap and the searchable `LanguagePickerView` in the in-app editor's Translate. The keyboard panel's Translate still has fixed chips (keyboard sessions; it can reuse the same YiglyCore types) |
| F5 | iOS Settings structure: one Settings with Writing / App / Account like Android and COLORS.md; Account tab becomes the profile header | iOS | **M** + Mac | Keep the tab bar; move rows |
| F6 | iOS sign-in header: same headline and subtitle as Android ("Write Tibetan with confidence") and the preview card | iOS | **S** + Mac | Strings exist in Android en/bo |
| F7 | One review-card style (expandable with a category label, or flat) on both | both | **S** | Design decision first |
| F8 | Hindi interface language: Android only today. Decide whether to keep it, add it to iOS, or drop it | both | **XS** decision | French strings exist on Android but can't be selected |
| F9 | Bundle Noto Serif Tibetan in the iOS app + keyboard (`UIAppFonts`), apply it like Android `textStyleFor` | iOS | **M** + Mac | OFL 1.1; keyboard extension memory to check |
| F10 | Android Notifications: hide the row (no FCM service or `POST_NOTIFICATIONS`, so switches do nothing) or build push | Android | **XS** to hide | Product decision |
| F11 | iOS first-run tutorial ("Try it here" with the ✨ panel) like Android's Tutorial | iOS | **M** + Mac | |
| F12 | Android `SectionLabel` (Keyboard setup, Assistant in other apps) and Notifications to the grey group style | Android | **S** | Pure restyle, emulator screenshots |
| F13 | Android bug: deleting a recent draft shows a literal `"%s"` (`HomeScreen.kt:212` calls `delete_document_message` without the title) | Android | **XS** | Found during this audit; not a parity item |
| F14 | iOS keyboard themes: copy the token table from COLORS.md "Keyboard themes" into a `KeyboardColorTheme` in `iOS/Shared` (same raw values: `paper`, `night`, …; saved under the same key `keyboardTheme` in the app group), make `KeyboardRootView` read only those tokens instead of its fixed `Color.keyboardBackground`/`characterKey`/`functionKey`, add the picker to Settings › Keyboard layout, and port `KeyboardColorThemeTest` to YiglyCore (testable on Linux if the table lives there) | iOS | **M** + Mac | No theme hook in the iOS keyboard today, so not added to `Palette.swift`. "Use my photo" (Premium) after that |

## 4. iOS items that need a Mac

Everything in the iOS column is unverified until it is built. For this round:

1. **`project.yml` "Stamp build date" post-build script.**
   - Run `xcodegen`, build, and check that `YiglyBuildDate` is in the built `Info.plist` (`plutil -p …/YiglyChecker.app/Info.plist`).
   - Check that the app is still signed afterwards. The script runs before code signing.
   - `ENABLE_USER_SCRIPT_SANDBOXING: NO` is set on the app target so `git` can read the repository.
2. **`App/Info.plist` and `Keyboard/Info.plist`** now use `$(MARKETING_VERSION)` / `$(CURRENT_PROJECT_VERSION)` (0.1.0 / 1 in `project.yml`). Before this they were hard-coded 1.0 / 1. Confirm that the app and the keyboard show the same version (App Store requirement).
3. **Settings:** the version line text (en + bo) and the FAQ disclosure rows.
4. **Inputs and buttons at corner radius 10** (sign-in, profile, report a problem, delete account).
5. Everything in the i18n hand-over for #337 (`AppLanguage.swift`, bundle override) is still unbuilt.
