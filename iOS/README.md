# Yigly Checker for iOS

An iPhone app plus a **custom keyboard** (the iOS equivalent of the Android
floating button). iOS doesn't let apps read other apps' text, so the Grammarly-style
features live inside our keyboard, the same way Grammarly does it on iPhone.

| Target | What it is |
|---|---|
| `YiglyChecker` (`App/`) | Containing app: sign-in (Google, email + password), then four tabs: Home (keyboard setup, a field to try it, Profile & plan via the avatar), History, Account (plan, usage, Premium), Settings. |
| `YiglyKeyboard` (`Keyboard/`) | The keyboard extension: Tibetan (standard layout + Wylie) and English typing, Tibetan and English suggestions and autocorrect, and the ✨ panel (Check, Rewrite, Humanize, Translate). |
| `YiglyCore` (`Packages/YiglyCore`) | Shared Swift package, no UIKit: API client, shared-Keychain tokens, keyboard settings and history in the App Group, correction locating/applying, Tibetan rules and prediction, Wylie converter, the ✨ panel's Rewrite/Humanize rules, sign-in validation and error messages. Tested with `swift test`. |
| `YiglyEnglish` (same package) | English suggestion engine: a Swift port of the AOSP LatinIME suggestion core plus its 7.7 MB dictionary. Only the keyboard links it. |
| `Shared/` | SwiftUI/UIKit code compiled into both targets (`Palette`, the black-and-white colour tokens). |

## What the keyboard does

**Tibetan, standard layout** — the key positions of the Monlam Tibetan keyboard
(own code and drawings; the same keys as Android, `shared/keyboard-fixtures/layout.json`):
- **Stack key** (`◌྄`, top left): types ྄, and the next consonant takes its place under the letter
  before it (སྒྲ = ས ྄ ག ྄ ར). With nothing to stack under, ྄ stays.
- **The wide bar** types a tsheg (་) and ends the syllable; **␣** beside it types a real space.
  Sliding along the bar moves the cursor.
- **Shad** follows orthography: ང་། keeps the tsheg, ཀ་ + ། → ཀ།.
- **Shift** (one letter; double-tap locks): ཁ ཆ ཐ ཕ ཚ ཞ ཤ ཨ…, Sanskrit letters and marks.
  **༡༢༣**: Tibetan digits and marks, then **#+=**: Latin symbols.
- **🌐** goes to English; held, it offers ABC or wylie. Where iOS needs its own 🌐 key, that takes
  the place and an ABC key sits beside it.

**Tibetan, Wylie mode** (`wylie` key): type Extended Wylie on Latin keys
(`bkra shis` → བཀྲ་ཤིས). A live preview shows in the bar; space commits the
syllable with a tsheg, `/` commits with a shad. `'` is a-chung, `.` stops
stacking (`g.yag` → གཡག).

**English**: QWERTY, auto-capitals, double-space for a period, autocorrect on
space with **backspace to undo** (the word is then learned), and a three-slot
suggestion bar. Suggestions come from `LatinEnglishEngine`, a Swift port of
the AOSP LatinIME suggestion core (Apache-2.0):
- typo correction that knows the key layout (`hwllo` → hello because w is
  next to e), plus swapped, missing and extra letters (`teh`, `becuase`,
  `acommodate`), apostrophes (`dont` → don't) and AOSP's shortcut list (`alot` → a lot);
- completions ranked by word frequency (`mornin` → morning);
- next-word prediction after a space (`How are ` → you), and the previous word
  re-ranks what you're typing (`I want to g` → go);
- learned words: tap your own word or backspace an autocorrection, and it is
  never corrected again and shows up as a completion.

Autocorrect uses LatinIME's "modest" threshold, and three safety rules on top:
a dictionary or learned word is never replaced, shortcuts only replace
non-words, and completions are only offered, never applied. If the dictionary
can't be loaded, the keyboard falls back to Apple's `UITextChecker`
(`SystemEnglishEngine`); `UITextChecker` also vouches for words that aren't in
our dictionary at all, such as names. Dictionary sources and how to rebuild it:
`Tools/EnglishDictionary/README.md`.

**Keys** (all layouts):
- **Preview**: a character key shows an enlarged balloon above it while pressed.
- **Hold for more**: hold a key, slide to a character, let go to type it. Slide
  well below the key to cancel. VoiceOver gets the same characters as actions.
  - English: accents (e → è é ê ë ē ė ę, a, c, i, l, n, o, s, u, y, z) and
    punctuation (- → – — •, . → …, ' → ’ ‘, " → “ ” „ « », $ → € £ ¥ ₹ ¢ ₩, ? → ¿, ! → ¡).
  - Tibetan (standard layout): Monlam's lists (། → ༎ ༏ ༐ ༑ ༒ ༓ ༔, ༄ → ༅ ༆ …, ག → གྷ, ༡ → 1…)
    and a few marks its pages leave out, on related keys (འ → ཱ, ི → ཱི ཱྀ, ུ → ཱུ, ཨ → ༀ). The
    key's own letter is in the strip, under the finger, so holding and letting go types it.
    Aspirated letters are typed decomposed (ག + ྷ), and after ྄ the first letter is stacked.
    Wylie mode has none. The table is `YiglyCore/Typing/LongPressAlternates.swift`.
- **Key sound and haptics** on key-down, following the app's switches (App Group
  `UserDefaults`, keys `soundEnabled` / `hapticsEnabled`, default on;
  `KeyFeedbackSettings` in YiglyCore). Without *Allow Full Access* the keyboard
  can't read the switches and iOS blocks haptics, so it skips both.
  **Three sounds** (`keySoundChoice`, `KeySound` in YiglyCore), the same on the
  English and Tibetan keys, each with a variant for delete and for
  space/return/Shift: *Soft click* (the iPhone keyboard's own clicks, system
  sounds 1104/1155/1156), *Typewriter* and *Pop* (our own ≤ 60 ms, ~5 KB WAV
  samples in `Shared/KeySounds`, made by `Tools/KeySounds/generate_key_sounds.py`;
  nothing recorded or downloaded). `Shared/KeySoundPlayer.swift` plays them with
  System Sound Services: no audio session and no player object in the keyboard's
  memory, the ring/silent switch and ringer volume are respected, music keeps
  playing. `UIDevice.playInputClick()` is no longer used: it stays silent while
  Keyboard Clicks is off in iOS Settings › Sounds & Haptics, even with the
  app's Key sound switch on.
- **Number pad** in number fields (`NumberPad` in YiglyCore, `Keyboard/Views/NumberPadView.swift`):
  `.numberPad`, `.asciiCapableNumberPad` and `.decimalPad` (and `.phonePad`, which iOS keeps
  for its own keyboard) show a phone-style pad in place of the bar and the keys, the same
  four-column grid as Android's: `1 2 3 ⌫` / `4 5 6` / `7 8 9 🌐` (when iOS asks for it) /
  `123⇄༡༢༣ 0 . return` ("." on the decimal pad only; the phone pad has `* 0 #` and `+ - , ;`).
  It has the letters' height (Settings › Size, portrait and landscape) and the theme's colours.
  The **123 ⇄ ༡༢༣** key switches the digits. The pad opens on the digits of the keyboard's
  default language (Settings › Default script: Tibetan → ༠–༩ with the key showing 123,
  English → 0–9 with the key showing ༡༢༣; on iOS that setting is also where the keyboard saves
  the script used last), and a switch lasts for one field. On
  `.asciiCapableNumberPad` and in password, PIN, one-time-code and card fields the pad opens on
  0–9 and ༡༢༣ changes only what the keys show: ༡ still types 1. The phone pad has no such key. No
  suggestions, ✨, 📋 or paste chip on the pad, and the field is not read for "Check while
  typing". `.numbersAndPunctuation` fields keep the full keyboard and open on its 123 page.
  iOS itself replaces every third-party keyboard with its own in secure text fields and for
  phone pads, so those mostly never reach this code.
- **Split keyboard in landscape** (`LandscapeLayout` and `SplitKeyboard` in YiglyCore,
  `SplitKeysView` in `Keyboard/Views/KeyboardRootView.swift`; App Group key `landscapeLayout`):
  Settings › Size › Landscape layout offers **Full width** (`full`), **Split** (`split`, the
  default) and **Split with number pad** (`splitPad`). In landscape on an iPhone the keys are
  two halves at the thumbs (38 % of the width each; 37 % with the pad) and the middle is empty
  or holds a pad `1 2 3 / 4 5 6 / 7 8 9 / 123⇄༡༢༣ 0 .` (22 %) that opens on the digits of the
  default language, as the number-field pad does. Portrait, iPad, the bar, the emoji and
  clipboard pages, the ✨ panel and the number-field pad stay full width. Every page splits by
  one rule: a row with a space bar splits at the space, which is on both halves; any other row
  splits at its middle (a key whose centre is at or before the middle goes left). English:
  `q w e r t | y u i o p`, `a s d f g | h j k l`, `⇧ z x c v | b n m ⌫`,
  `123 བོད , space | space . return`. Tibetan: `ཨ ཙ ཚ ཛ | ཝ ཧ ཞ །`, `ཅ ཆ ེ ར ཏ | ཡ ུ ི ོ ཕ`,
  `འ ས ད བ ང | མ ་ ག ལ`, `⇧ ཟ ཤ ཀ ཁ པ | ན ◌ྐ ཐ ཇ ཉ ⌫`, `༡༢༣ ABC wylie space | space return`.
  The keys, heights, theme, key sound, previews and long-press strips are the full-width
  keyboard's own.
- **Dark mode**: follows the text field's `keyboardAppearance`, otherwise the
  system setting. Brand accent `#1155CC` (dark `#8AB4F8`), as on Android.
- **Same options as Android** (App Group keys shared with Android's `KeyboardSettings`):
  **Number row** (`numberRow`: 1–0, or ༡–༠ on the Tibetan standard layout, 82 % of a row,
  letter pages only), **Keyboard height** (`keyboardHeight`: short 0.88 / normal / tall 1.12
  × 50 pt rows) and **Key preview** (`keyPreview`: off hides the balloon; the long-press strip
  still opens). Every page keeps the letter page's height, so 123 doesn't change the keyboard's
  shape. Heights are computed by `KeyboardSizing` (YiglyCore, tested), the same rules as Android.
- **Space-bar slide**: slide a finger along space to move the cursor (12 pt per character);
  the slide types no space.
- **🙂 Emoji page**: Recent (`recentEmoji`, 32, shared key with Android) and Smileys, People,
  Hearts, Animals, Food, Activity, Travel, Objects, Symbols (`EmojiCatalog`, the same Unicode
  blocks as Android; only what this iOS knows as emoji), an 8-column grid, ABC/ཀཁག and ⌫.
  Emoji typed in a password or private field are not added to Recent.
- **📋 Clipboard page**: what you copied in the last hour and pinned items (`ClipboardHistory`,
  20 items, 5,000 characters each, same rules as Android); tap to paste, pin, ×, Clear. iOS
  doesn't tell a keyboard when you copy, so the pasteboard is read only when you open 📋 (and
  only if its change count moved since the last read); items password managers mark concealed
  are skipped. Needs Full Access and *Clipboard history* on (`clipboardHistoryEnabled`, off
  clears the list). Stored like the check history: its own file in the App Group with
  complete data protection, not backed up, deleted on sign-out. In password, code, card, PIN
  and no-autocorrect fields (`FieldPrivacy.mayUseClipboard`) the pasteboard isn't read and the
  page shows no items.
- **⚙ in the bar** opens the app on Settings (`yiglychecker://keyboard-settings`,
  `AppDeepLink`). Keyboards can't call `UIApplication.open`, so it goes through the responder
  chain like other keyboards do.

**✨ Yigly panel** — built to `docs/design/ASSISTANT.md` (black and white, light/dark);
needs *Allow Full Access* and a signed-in app. Tabs: **Review · Rewrite · Humanize · Translate**.
- **Review** (as on Android): the panel opens on Review and checks the text straight away
  (`/v1/grammar/check-v2`, free; the one request the design lets run on open). Not again for the
  same text while the panel stays open; closing the panel resets it (`AssistantReview`, YiglyCore).
  "Review suggestions · N suggestions", the cards (*Accept* / *Dismiss*), *Accept all (N)* at the
  bottom; "All done" with *Close*; "Write something first" when the field is empty.
- **Rewrite**: 3 × 3 tiles — Improve, Formal, Simple / Friendly, Shorter, Longer / Academic, Funny, Standard.
  The saved *Default Rewrite style* is pre-selected but **not run** ("Tap a style to rewrite
  your text."); tapping a tile runs it. Improve = the grammar check's corrected text (free);
  the others call `/v1/tone/adjust` (`variations: 3`). Three cards (tap to choose; the first is
  chosen), "↻ 3 more {Style} versions" (`fresh: true`) and *Use*. Results are kept per style
  until the text changes. The rules live in `AssistantRewriteState` (YiglyCore, tested).
- **Humanize** (Premium): voice chips Natural, Scholar, Storyteller, Concise, My voice
  (`preferences.voiceSample`, at least 50 characters — otherwise the panel asks for one in
  Profile). Not Premium: chips greyed and a notice; no request.
- **Translate**: target chips (Translate to from preferences), *Translate*, then *Use* or *Copy*.
- **Free extras lock**: when `words.extras` is used up (quota, or a 429 with
  `details.scope = "extras"`), the Rewrite tiles (except Improve) and Translate are disabled
  with a notice card and *Upgrade* (opens the app's Account tab). The panel reads
  `GET /v1/user/quota` once each time it opens; apart from Review's check, nothing else is sent until a tap.
- Works on the selection if there is one, otherwise on the text the keyboard can see.
  The keyboard is 120 pt taller while the panel shows (that extra gives way to keep the keyboard
  within 60 % of the screen in landscape), and it closes when the keyboard hides. Each tab scrolls its own results between
  its controls and its buttons; there is no outer scroll view (on Android one measured the
  results at zero height, fixed in PR #153).

Typing and English suggestions work offline and without Full Access.

## What the app does

| Tab | What it shows | Backend |
|---|---|---|
| **Home** | Keyboard setup steps and a field to try the keyboard. | — |
| **History** | Results of Review, Tone, Translate and Humanize from the keyboard (input, result, date; copy, swipe to delete, clear). Below them, documents saved in the Android/web editor. | `GET /v1/documents`. There is no history endpoint, so `APIClient` records each successful result in `HistoryStore` (App Group `UserDefaults`, last 100, on the phone only). |
| **Account** | The "Profile & plan" screen (as on Android): account, Plan & usage (Free / Starter / Premium; words, characters per check; `PlanSummary`), about you, writing preferences, privacy. Upgrade / Compare plans show only with in-app purchases on; no website pricing link. | `GET /v1/user/me`, `GET /v1/user/quota` (`quota.words`), `GET`/`PUT /v1/user/profile` |
| **Settings** | Default script, Wylie, autocorrect (English and Tibetan), key sound, haptics, check while typing (Tibetan rules on the phone, off by default); keyboard layout (number row, keyboard height, key preview, clipboard history); keep history; keyboard setup; privacy policy, terms, support; sign out; delete account. | `POST /v1/auth/logout` |

**Premium**: the app sells nothing yet. The backend decides the plan and has **no
endpoint to verify App Store purchases**, so no purchase button is shown and
`App/PurchaseManager.swift` (StoreKit 2, `com.kharagedition.yiglychecker.premium.monthly` /
`.yearly`, posting to the proposed `POST /v1/billing/apple/verify`) is kept but not started.
Upgrade never opens the website's pricing (Apple's steering rule); it opens the Account tab. Proposal:
[`docs/ios-purchases.md`](docs/ios-purchases.md). Once the endpoint exists, start
`PurchaseManager` again from `MainTabView`. To test purchases in Xcode
before App Store Connect is set up, add a StoreKit Configuration file with those
two product IDs (File › New › File › StoreKit Configuration File) and select it
in the scheme's Run › Options.

**Keyboard settings** are stored by `KeyboardSettings` in the App Group
defaults, and the keyboard reads them: `TypingEngine` is built with
`KeyboardSettings.sharedDefaults`, so `script` and `wylie` choose how it opens
(it also saves the last script used there), and `autocorrect` is checked on
every space. The key sound and haptic switches use `soundEnabled` and
`hapticsEnabled`, the keys of the keyboard's `KeyFeedbackSettings` (from the
keyboard polish work); the chosen key sound is `keySoundChoice` (`soft`,
`typewriter` or `pop`). Without Full Access iOS gives the keyboard no shared
container, so it then falls back to its own defaults.
## Sign in (app)

Built to `docs/design/SIGN_IN.md` (same black-and-white design as web and Android):
**Continue with Google**, "or", then **Email + Password** (Show/Hide) and **Continue**;
*Forgot password?* (Send reset link, then the same neutral confirmation whether or not the
account exists) and *New here? Create an account* (Name, Email, Password ≥ 8).
- **Create account**: Firebase `createUser` → display name → `sendEmailVerification` →
  `POST /v1/auth/login { firebaseToken, name }` → **Check your inbox** (*I've verified* reloads
  the Firebase user; *Resend email* is disabled for 60 s after each send; *Use a different
  email* signs out; *Continue to the app*). Until verified, Home shows "Verify your email to
  keep your account safe." with *Resend*.
- Firebase errors map to the spec's messages in one notice line under the form.
  Validation, the error table (`AuthErrorCode` ints and `auth/…` / `ERROR_…` names), the
  resend cooldown and the optional `name` in the login body are in YiglyCore
  (`Auth/EmailAuth.swift`, tested in `EmailAuthTests`).
- Firebase console: *Authentication › Sign-in method* needs **Email/Password** turned on
  (Google is already on), and account linking set to "one account per email".
- **Sign in with Apple** is off: `AppConfig.appleSignInEnabled = false`, nothing on screen.
  Turning it on needs the paid Apple Developer Program, the **Apple** provider in Firebase
  Authentication (Services ID, key), and the *Sign in with Apple* capability on the
  `YiglyChecker` target (`com.apple.developer.applesignin` in `project.yml` entitlements).

## Profile & plan (app)

The avatar at the top of the home screen opens **Profile & plan**, built to
`docs/design/PROFILE.md` (same black-and-white design as web and Android):
Account, Plan & usage (`/v1/user/quota`: words left with bars, Free extras),
About you, Writing preferences, Privacy & data. Each change is saved on its own
(`PUT /v1/user/profile` with just that field); the section header shows
"Saving…" / "All changes saved" / "Couldn't save — check your connection" and the
value stays on screen. Download my data / Delete account open an email to
support until the server supports them. Colours are an asset-free `Palette`
(`Shared/Palette.swift`) with light/dark values. English only for now (the app has
no localization yet).

**Shared preferences:** the app copies `profile.preferences` into the App Group's
UserDefaults (`SharedPreferencesStore` in YiglyCore) on launch, when Profile
loads and after each save. The keyboard re-reads them each time it appears:
Rewrite opens on *Default Rewrite style* (Simple if unset, selected but not run) and Translate on
*Translate to* (Tibetan; English when the text is Tibetan; another language such
as Hindi gets its own chip). Reading the App Group from the keyboard needs Full
Access, which the ✨ features need anyway.

## Build on the Mac

1. Install **Xcode** (App Store) and open it once to install components.
2. Install XcodeGen: `brew install xcodegen` (Homebrew: https://brew.sh).
3. Clone the repo and check out `feat/ios-keyboard`.
4. Firebase (needed for sign-in): in the Firebase console, open the existing
   Yigly project → Project settings → *Add app* → iOS, bundle ID
   `com.kharagedition.yiglychecker`. Download `GoogleService-Info.plist` into
   `iOS/App/` (it's gitignored).
5. `cp iOS/Config/Secrets.example.xcconfig iOS/Config/Secrets.xcconfig` and fill in
   your Apple Team ID and `REVERSED_CLIENT_ID` from the plist.
6. `cd iOS && xcodegen` → opens as `YiglyChecker.xcodeproj`.
7. In Xcode, select the **YiglyChecker** scheme and a simulator or your iPhone, then Run.
   - Signing: both targets use automatic signing with your team. The App Group
     `group.com.kharagedition.yiglychecker` and the Keychain group are created
     from the entitlements; with a free Apple ID, App Groups may need a paid
     developer account.
8. Turn the keyboard on: Settings › General › Keyboard › Keyboards › Add New
   Keyboard › Yigly, then turn on *Allow Full Access* for the ✨ features.

### Package versions

`project.yml` pins Firebase and GoogleSignIn to exact versions, and the lock file
`YiglyChecker.xcodeproj/project.xcworkspace/xcshareddata/swiftpm/Package.resolved` is
committed (the only file of the generated project that is), so every build resolves the
same versions of their dependencies too. To upgrade: change the version in `project.yml`,
run `xcodegen`, *File › Packages › Update to Latest Package Versions* in Xcode, and commit
both files. If `xcodegen` ever removes the lock file, restore it with
`git checkout -- YiglyChecker.xcodeproj` before opening Xcode.

Core tests (no simulator needed): `cd iOS/Packages/YiglyCore && swift test`.
They also run on Windows/Linux with Docker (YiglyCore has no UIKit). Mount the
whole repository: the keyboard tests read `shared/keyboard-fixtures`, the test
vectors the Android keyboard's unit tests run too (see the README there):

```bash
docker run --rm -v "$PWD:/repo" -w /repo/iOS/Packages/YiglyCore swift:6.0 swift test
```

123 tests cover the API client (token refresh, error mapping, quota/stats/documents,
purchase verification, history recording), keyboard settings, correction
locating and applying, the Tibetan rules, all 210 EWTS Wylie vectors, Tibetan
prediction and autocorrect, the `TypingEngine` key-by-key behaviour (Stack,
tsheg/shad, Wylie commit, autocorrect + undo), the English engine against the
real dictionary (typos, completions, next word, learned words, key geometry,
memory), the long-press alternates table, the strip's slide-to-select math
(`AlternatesStrip`), and the feedback and theme switches.
(`Packages/YiglyCore/.gitattributes` keeps the Wylie vector file LF; with
`core.autocrlf=true` a CRLF copy fails to parse.) `ProfileTests` (16 more)
cover the profile models, the one-field `PUT` bodies, the plan cards per plan and
the shared preferences; `AssistantTests` (17 more) cover the `fresh` and
`voiceSample` request bodies, the `details.scope` extras error, the Rewrite tile order and tone
mapping, and `AssistantRewriteState` (no request on open, tap runs, per-style results,
"3 more", extras lock); `EmailAuthTests` (14 more) cover sign-in validation, the Firebase
error table, the 60 s resend cooldown and the login body's optional `name`. `TibetanRulesTests`
run the shared rule fixtures (`shared/rule-fixtures/tibetan-quick-check.json`) through the Swift
side of the on-device Tibetan rules. `JSCRulesEngineTests` run the real rules bundle in
JavaScriptCore; Linux has no JavaScriptCore, so they compile out there (and in CI). **Run
`swift test` on a Mac after changing `Sources/YiglyCore/Rules/`.** They pass on Swift 6.0 (Linux). The keyboard and app
targets (UIKit/SwiftUI) only build in Xcode; they were syntax-checked but not
type-checked, so the **first Xcode build may need small fixes**.

## Check on a real device

These behave differently per host app and can't be verified in code:
- How far `adjustTextPosition` moves and how much `deleteBackward()` removes for
  Tibetan stacks and emoji (Notes, Messages, WhatsApp). Adjust
  `ProxyDocument.cursorUnits` / `deleteUnits` if Apply hits the wrong spot.
- How much text `documentContextBeforeInput` exposes in each app.
- Reading the shared Keychain from the keyboard with Full Access on and off.
- The ✨ panel's *Upgrade* button uses SwiftUI `openURL`; keyboard extensions may not be
  allowed to open URLs. If it does nothing on a device, say "Upgrade in the Yigly app" instead.
- The ✨ panel at 243 pt: tiles, three result cards and the bottom row on the smallest iPhone.
- Memory: keyboards are killed silently above roughly 50–60 MB; profile with Instruments.
  The English engine measured on Linux: the 7.4 MB dictionary is memory-mapped
  (clean, file-backed pages, which iOS doesn't count against the limit),
  +0.6 MB heap after 132 queries, about 1 ms per query in a release build.
  Check the footprint and the speed of typing on an older iPhone.
- The on-device Tibetan rules (`TibetanRules`, one JavaScriptCore context, about 1–2 MB of JS
  heap measured on Android): in Instruments (Allocations + VM Tracker, the keyboard's process), note
  the dirty memory before the first Tibetan check, after it, and after a 1,000-character Tibetan
  check; then trigger a memory warning (Simulator › Debug) and check that it goes back down. In the
  Tibetan keyboard, the first check after loading should take well under a second (`loadMillis`).
- Review's instant fixes: open ✨ on Tibetan text with a mistake the rules know (for example
  `དཔེ་མཛོད་གི་ནང་ལ`). The rules' fixes should appear at once with "Checking with AI…" and be
  replaced by the AI's answer. Accept one while the AI is still checking: no second "Checking your
  text…" from scratch, and the network log (Charles/Proxyman) shows the first request finishing
  and then one request for the new text. In Airplane mode the fixes stay under the error.
- Check while typing (Settings, off by default): type Tibetan with a mistake, pause; ✨ shows a
  count within about a second, without any network request (Full Access and sign-in are still needed,
  because only Review can show the fixes). The count goes away in a password field and for English.
- English suggestions on the device: that `Bundle.module` finds `en_US.ygld`
  inside the keyboard extension (otherwise the `UITextChecker` fallback is used
  silently; a breakpoint in `EnglishEngineFactory.make` shows which one loaded).
- The Tibetan pages beside the Monlam keyboard on the same phone (key positions, spacing, the strips).
- Key polish:
  - The preview balloon and long-press strip on the top row: they rise into the
    suggestion bar and shrink to fit; check nothing is clipped.
  - Hold delay (0.4 s) and the cancel distance (one key height below the key) feel right.
  - Fast typing with two thumbs: the preview of one key and the tap of the next.
  - Tibetan alternates render correctly in the key font (stacked གྷ, ཱྀ, ༀ, ◌ྃ).
  - Key sound and haptic with Full Access on, nothing with it off; the app's switches
    take effect the next time the keyboard appears.
  - Key sound (never run on a device yet): Settings › Key sound shows three chips and each
    tap plays that sound in the app; in the keyboard each of Soft click, Typewriter and Pop
    is heard on letters, with a lower variant on ⌫ (also while it repeats) and on
    space/return/⇧/123, on the English and the Tibetan layout; silent with the ring/silent
    switch on silent and with Key sound off; plays with Keyboard Clicks off in iOS Settings;
    music from another app keeps playing; no lag on the first key or in fast two-thumb
    typing; the six `key_*.wav` files are in both the app and the `.appex` bundle
    (otherwise Typewriter and Pop fall back to the soft click); keyboard memory in
    Instruments is unchanged.
  - `KeyboardInputView` (a custom `UIInputView`) keeps the keyboard height and background.
  - Split landscape keyboard (never run on a device yet): turn an iPhone on its side in Notes:
    two halves with an empty middle, the bar full width; each row splits as listed above, on
    the English, Tibetan, Wylie, 123 and symbol pages and with the number row on; both space
    bars type a space and slide the cursor; ⇧, ⌫ repeat, the key preview and the long-press
    strip work on both halves and nothing is clipped at the inner edges; keys are a
    comfortable thumb size on a small and a large iPhone; Settings › Landscape layout: the
    drawing and the three chips (they wrap in Tibetan), Full width brings the old keyboard
    back, Split with number pad shows the pad in the middle, its digits follow Default script
    and its 123 ⇄ ༡༢༣ key switches them, no toggle in a password field; *Space between
    the halves* moves the two halves and the drawing; portrait and iPad are
    unchanged; rotating while the keyboard is up switches layout without a wrong height; the
    emoji, clipboard and ✨ pages stay full width; themes, dark mode, "Use my photo", the
    height slider for landscape and the key sound all apply.
  - Number pad (never run on a device yet): a `.numberPad` field (e.g. Calculator-style apps,
    a quantity field, Settings › a numeric field) shows the pad with no bar, big keys, the
    theme's colours, light and dark; `.decimalPad` adds "."; ⌫ deletes and repeats; return and
    🌐 work; the keyboard keeps the letters' height in portrait and landscape and with the
    height slider at 80 % and 130 %; moving between a text field and a number field swaps
    keys ⇄ pad without a jump; with Default script Tibetan the pad opens on ༠–༩ and the 123 key
    switches to 0–9 (and back), with English it opens on 0–9 and ༡༢༣ switches; a new field
    opens on the default again; in a one-time-code field and on `.asciiCapableNumberPad`
    it opens on 0–9, ༡༢༣ changes the labels and the field still gets 0–9; a `.numbersAndPunctuation` field opens
    the full keyboard on 123; which keyboard iOS shows for `.phonePad` and secure fields
    (expected: its own); VoiceOver reads each key.
  - Dark mode in a field with `keyboardAppearance = .dark` while the system is
    light (e.g. some password fields), and the reverse; the ✨ panel in both.
  - Number row, Keyboard height and Key preview from Settings take effect the next time the
    keyboard appears; the keyboard grows 120 pt with ✨ open and shrinks back.
  - Space-bar slide moves the cursor in Notes, Messages and Safari; ⚙ opens the app on Settings.
  - 🙂 page: Recent fills as you tap, categories scroll; 📋 page: copy in Safari, open 📋, the
    item shows; whether iOS shows an "Allow Paste" prompt to the keyboard; concealed items
    (a password copied from Passwords/1Password) are skipped.

## Next steps

- **English engine, next steps:** pass real touch coordinates from the key
  views (`TouchPoint` already takes them; LatinIME is much sharper with them);
  learn the user's word pairs (LatinIME's user-history dictionary); two-word
  context (trigrams: "Thank you very" → much); multi-word fixes ("ofthe" → of
  the); a setting for the autocorrect level.
- **Tibetan suggestions and autocorrect:** later (needs licensed data; see the
  research notes on Monlam and OpenPecha).
- Sign in with Apple (App Store review usually expects it next to Google; see "Sign in" above).
- Backend: App Store purchase verification, server notifications and
  `DELETE /v1/user` ([`docs/ios-purchases.md`](docs/ios-purchases.md)).
- Acknowledgements screen in the app for `THIRD_PARTY_NOTICES.md`.
- App icon (`App/Assets.xcassets/AppIcon.appiconset` is empty).
