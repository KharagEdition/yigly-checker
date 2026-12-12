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
| In-app purchase + invite card | Price page with Google Play Billing (#437) and invite card (#440), open PRs | Price page with StoreKit 2 (`App/Plans/PlansView.swift`) and invite card, behind `AppConfig.inAppPurchasesEnabled` = false (2026-12-09, uncompiled until a Mac build) | ≈ same page, rules in YiglyCore `PlanOffers` (tested on Linux) | — | ⏭ turn the iOS flag on after App Store Connect products + `/v1/billing/apple/verify` (docs/billing/APP-STORE-BILLING.md); iOS invite link is the server's Play link (server should return an App Store link for iOS) |
| "Get Yigly on your computer" card (Copy link, Share; Windows) | ✅ Settings, under Account (2026-12-07, H4) | ❌ | ❌ iOS | — | ⏭ iOS: same card in Settings with `ShareLink` and `UIPasteboard`; same strings (`cc_*`) |
| Feedback: 👍 / 👎, Wrong suggestion, Report a problem | ✅ | ✅ | ✅ Same topic chips (Grammar, Rewrite, Humanize, Translate, Write, Keyboard, Something else) | ✅ | — |
| Help: contact, website, privacy, terms | ✅ Help and feedback screen | ✅ Settings › About | ✅ | 🛠 Android Help moved from the old blue style to the Settings style. Email subject is now "Yigly Checker for Android" (iOS: "… for iOS") | — |
| FAQ | ✅ 3 questions + 5 Premium and payment questions and a Contact support row (2026-12-07, H3) | 3 questions in Settings (en + bo); ❌ no Premium questions | ≈ iOS lacks the Premium questions | ≈ native disclosure rows | ⏭ iOS: add the Premium questions once StoreKit purchase exists (answers say "App Store" instead of "Google Play") |
| Guides page (Try it here + guide videos, en/bo) | ✅ Settings › Writing › Guides (2026-12-07, H2); videos hidden until recorded | ✅ Settings › Writing › Guides (2026-12-09): same video list in YiglyCore `Guides` (tested on Linux), en/bo link choice, https only; "Try it here" opens the Home tab's try box (Swift UI uncompiled until a Mac build) | ≈ iOS "Try it here" is the Home box, not a hands-on tutorial | — | ⏭ F11 for a real iOS tutorial; when a video is recorded, add its link to both `Guides.kt` and `Guides.swift` |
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
| Layouts: English QWERTY + 123 + #+=, Tibetan standard (the Monlam keyboard's key positions since 2026-12-12: ྄ stack key, ་ bar, Shift page, ༡༢༣ and #+= pages, its long-press lists), Wylie with live preview | ✅ | ✅ | ✅ `shared/keyboard-fixtures` (both suites pass) | ≈ key colours copy each platform's stock keyboard (on purpose) | — |
| Suggestions: English (LatinIME port), Tibetan n-gram + error model, verbatim in quotes | ✅ | ✅ (UITextChecker fallback) | ✅ Same fixtures | ✅ | — |
| Long-press alternates | ✅ | ✅ | ✅ Same table | — | — |
| Clipboard: keep time and limit from Settings (K3), pin, remove, clear | ✅ | ✅ | ✅ | ✅ | — |
| Size and fit (K2): height slider 80–130 % (Short/Normal/Tall migrate to 88/100/112), separate landscape height, key text size 80–140 %, borderless letter keys, live preview row | ✅ Keyboard settings › Size (2026-12-07) | ✅ Settings › Size (2026-12-09, Swift UI uncompiled) | ✅ Same keys (`keyboardHeight` as a number, `keyboardHeightLandscape`, `keyTextSize`, `borderlessKeys`), ranges and steps; old names rewritten as 88/100/112; landscape follows portrait until set | ≈ iOS keeps its 60 % screen cap for the ✨ panel instead of Android's half-screen landscape cap | ⏭ Mac build: check the sliders, the preview row, borderless keys and the landscape switch (`viewWillLayoutSubviews`) on a device |
| Clipboard choices (K3): keep for 1 hour / 1 day / until deleted, keep 10 / 25 / 50, Clear all (pinned too) | ✅ Keyboard settings (2026-12-07) | ✅ Settings › Keyboard layout (2026-12-09, Swift UI uncompiled) | ✅ Same keys (`clipboardKeep` = `hour`/`day`/`forever`, `clipboardLimit`), same defaults (1 hour, 25 unpinned); `ClipboardHistory` reads them on each access and prunes on change | — | ⏭ Mac build: check the rows and the Clear all dialog in `SettingsView` |
| Emoji: Recent + 9 categories | ✅ | ✅ | ✅ | ✅ | — |
| Paste what you copied (K5): chip at the start of the bar for 1 minute after a copy, first 16 characters, once per copy; never in password, incognito or number fields, never for sensitive clips, only with clipboard history on | ✅ (2026-12-07) | ✅ `PasteOffer` + `CopyWatch` (YiglyCore, tested), chip in `KeyboardRootView`, watcher in `KeyboardViewController` (2026-12-09, uncompiled) | ≈ Same rules; iOS has no copy time, so the minute counts from the earliest the copy can have been (last look, or when the keys went away); needs Full Access; a concealed clip or one that `detectPatterns` finds is only a number counts as sensitive and is not read | ≈ capsule chip | ⏭ Mac build: check no paste banner shows and the chip appears after copying in another app |
| Emoji skin tone (K6): long-press a hand or person emoji for six tones; one remembered choice for all; recents keep one copy per emoji | ✅ (2026-12-07) | ✅ (2026-12-09, Swift UI uncompiled) | ✅ Same key (`emojiSkinTone`) and values, same `Emoji_Modifier_Base` list (`EmojiSkinTone.swift`), recents replace the same emoji in another tone | — | ⏭ Mac build: check the long press doesn't block scrolling the grid and the strip's VoiceOver action |
| ✨ assistant panel: Review · Rewrite · Reply · Humanize · Translate · More (iOS tabs scroll sideways when they don't fit) | ✅ | ✅ | ✅ (Translate differs, see F4) | ✅ | — |
| Settings: open with script, Wylie, autocorrect, sound, vibration / haptic, number row, height, landscape height, key text size and borderless keys (K2), key preview, clipboard history | ✅ | ✅ | ✅ Autocap, double-space full stop and backspace undo are switches in both (K4); no "suggestions off" switch in either; Android also has a vibration strength (2026-12-12), iOS follows with the key sound work | ≈ "Check while typing" is under Keyboard on iOS and under "Assistant in other apps" on Android | — |
| Keyboard colour themes (COLORS.md "Keyboard themes": 7 themes × light/dark token sets; Settings › Keyboard › Theme picker) | ✅ `KeyboardColorTheme` tokens, `KeyboardThemeScreen` (2026-12-07) | ✅ Same token table in YiglyCore `KeyboardColorTheme` (tested on Linux), saved as `keyboardTheme` in the App Group; `KeyboardRootView` colours read only the tokens; Settings › Keyboard layout › Keyboard theme picker with preview (2026-12-09, Swift UI uncompiled until a Mac build) | ≈ iOS keyboard shows Paper without Allow Full Access (no App Group) | — | ✅ F14 done; ⏭ Mac build + device check |
| "Use my photo" keyboard background (L2, Premium; dimming 0–80 %, at least 70 % with borderless keys) | ✅ Settings › Keyboard › Theme › Use my photo (2026-12-07); copy in `filesDir/keyboard/`, ≤ 1600 px | ✅ Settings › Keyboard theme › Use my photo (2026-12-09): system photo picker (no Photos permission), copy cut to 3:2 and ≤ 1200 px wide in the App Group `Library/Application Support/Keyboard/`, metadata dropped, excluded from backup; rules in YiglyCore `KeyboardPhoto` (tested on Linux); Swift UI uncompiled until a Mac build | ≈ iOS needs Allow Full Access to show it (App Group); smaller copy for the extension memory limit; Premium read from the plan last seen (`keyboardPlanPremium`) | — | ⏭ Mac build + device memory check with a photo; borderless keys on iOS (K2) will raise the dimming automatically (`borderlessKeys` key already read) |
| Private / password fields | Off | Off | ✅ | — | — |
| One-tap AI buttons (K1): Check · Rewrite · Translate at the start of the suggestion bar (no second row); names when the bar is empty, icons when words show; a tap opens ✨ on that tab, nothing sent before; hidden in password, incognito and number fields and while typing Wylie (since 2026-12-12 they show in no-suggestion fields such as game chat boxes, where nothing is sent without a tap) | ✅ (2026-12-07) | ✅ `AiBar` (YiglyCore, tested), buttons in `KeyboardRootView`, `aiBarButtons` key (2026-12-09, uncompiled) | ≈ Same rules and defaults; on iOS only Review starts on the tap, Rewrite and Translate wait for a style or Translate tap as their tabs always do | ≈ SF Symbols; 28 wide on both, from the bar's edge, so the words get the width (2026-12-12) | ⏭ Mac build: check the bar on a device |
| Choose your AI buttons (A3): Keyboard settings › AI buttons; "In the bar" (drag handles, screen-reader move up / down, remove) and "More actions" (add, up to 3); the same order leads the ✨ panel tabs | ✅ (2026-12-07) | ✅ Settings › AI buttons (`AiButtonsView`: `List` in edit mode with `.onMove` / delete, VoiceOver Move up / Move down / Remove, ⊕ under More actions); panel tabs in that order (2026-12-09, uncompiled) | ✅ Same rules (`AiBar`, tested) and `aiBarButtons` key | ≈ iOS list style | ⏭ Mac build: check drag and ⊕ in edit mode |
| Undo key (K7): ↶ in the bar after the ✨ panel changed the text; undoes the run of AI changes back to what was written; only while the field is exactly as the panel left it | ✅ (2026-12-07) | ✅ `AiUndo` (YiglyCore, tested) in `AssistantModel`, ↶ in `KeyboardRootView` (2026-12-09, uncompiled) | ≈ Same rules; a replaced selection is checked by the text before the cursor (iOS gives no cursor position) | — | ⏭ F3 (Undo / Redo chip after Accept) is still separate; Mac build: check ↶ in several apps |
| Voice key (K7): 🎤 in the bar switches to the phone's voice keyboard; hidden when there is none and in password fields | ✅ (2026-12-07) | ≈ 🎤 shows a hint to the system 🎤 under the keys (`VoiceHint`, tested; 2026-12-09, uncompiled) | ≈ An iOS keyboard extension cannot start dictation or switch to it, so only a hint; hidden in password fields and while words show | — | ⏭ Decide with B1 (Tibetan voice) |
| Typing switches (K4): double space adds a full stop, backspace undoes autocorrect, capitalise the first word (all on by default) | ✅ Keyboard settings (2026-12-07) | ✅ Settings › Writing (2026-12-09, Swift UI uncompiled) | ✅ Same keys (`doubleSpacePeriod`, `backspaceUndoesAutocorrect`, `autoCapitalize`) and defaults; `TypingEngine` reads them on each key | — | ⏭ Mac build: check the three rows in `SettingsView` |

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
| F6 | iOS sign-in header: same headline and subtitle as Android ("Write Tibetan with confidence") and the preview card | iOS | **S** + Mac | Strings exist in Android en/bo. **Done (uncompiled):** headline, subtitle and the animated preview card (Reduce Motion: no animation) on Sign in; Create account / Forgot password keep their subtitles. Check on a Mac |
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
