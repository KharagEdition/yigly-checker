# Yigly Checker for iOS

An iPhone app plus a **custom keyboard** (the iOS equivalent of the Android
floating button). iOS doesn't let apps read other apps' text, so the Grammarly-style
features live inside our keyboard, the same way Grammarly does it on iPhone.

| Target | What it is |
|---|---|
| `YiglyChecker` (`App/`) | Containing app: sign-in (Google, email + password), keyboard setup guide, a field to try the keyboard, Profile & plan. |
| `YiglyKeyboard` (`Keyboard/`) | The keyboard extension: Tibetan (standard layout + Wylie) and English typing, English suggestions and autocorrect, and the ✨ panel (Check, Rewrite, Humanize, Translate). |
| `YiglyCore` (`Packages/YiglyCore`) | Shared Swift package, no UIKit: API client, shared-Keychain tokens, correction locating/applying, Tibetan rules, Wylie converter, the ✨ panel's Rewrite/Humanize rules, sign-in validation and error messages. Tested with `swift test`. |
| `Shared/` | SwiftUI/UIKit code compiled into both targets (`Palette`, the black-and-white colour tokens). |

## What the keyboard does

**Tibetan, standard layout** — adapted from the Unicode CLDR "Tibetan (PRC) -
Updated" layout (see `THIRD_PARTY_NOTICES.md`):
- **Stack key** (`◌ྐ`): tap, then a consonant → subjoined form (སྒྲ = ས, Stack, ག, Stack, ར).
  Double-tap keeps stacking until a vowel or tsheg. Ignored when there's nothing to stack under.
- **Space** types a tsheg (་) after a syllable; a second space turns it into a real space.
- **Shad** follows orthography: ང་། keeps the tsheg, ཀ་ + ། → ཀ།.
- **Shift** (one-shot): Sanskrit letters and marks. **༡༢༣**: Tibetan digits and punctuation.

**Tibetan, Wylie mode** (`wylie` key): type Extended Wylie on Latin keys
(`bkra shis` → བཀྲ་ཤིས). A live preview shows in the bar; space commits the
syllable with a tsheg, `/` commits with a shad. `'` is a-chung, `.` stops
stacking (`g.yag` → གཡག).

**English**: QWERTY, auto-capitals, double-space for a period, autocorrect on
space with **backspace to undo** (the word is then learned), and a three-slot
suggestion bar.

**✨ Yigly panel** — built to `docs/design/ASSISTANT.md` (black and white, light/dark);
needs *Allow Full Access* and a signed-in app. Tabs: **Check · Rewrite · Humanize · Translate**.
- **Check**: tap *Check* (`/v1/grammar/check-v2`), then *Accept* / *Dismiss* each card or *Fix all*.
- **Rewrite**: 4 × 2 tiles — Improve, Formal, Simple, Shorter / Longer, Academic, Funny, Standard.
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
  with a notice card and *Upgrade* (opens the website's pricing). The panel reads
  `GET /v1/user/quota` once each time it opens; nothing else is sent until a tap.
- Works on the selection if there is one, otherwise on the text the keyboard can see.
  Results scroll inside the panel (it keeps the keyboard's height).

Typing and English suggestions work offline and without Full Access.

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

Core tests (no simulator needed): `cd iOS/Packages/YiglyCore && swift test`.
They also run on Windows/Linux with Docker (YiglyCore has no UIKit):

```bash
docker run --rm -v "$PWD/iOS/Packages/YiglyCore:/pkg" -w /pkg swift:6.0 swift test
```

57 tests cover the API client (token refresh, error mapping), correction
locating and applying, the Tibetan rules, all 210 EWTS Wylie vectors, and the
`TypingEngine` key-by-key behaviour (Stack, tsheg/shad, Wylie commit,
autocorrect + undo). They pass on Swift 6.0 (Linux). `ProfileTests` (16 more)
cover the profile models, the one-field `PUT` bodies, the plan cards per plan and
the shared preferences; `AssistantTests` (17 more) cover the `fresh` and
`voiceSample` request bodies, the `details.scope` extras error, the Rewrite tile order and tone
mapping, and `AssistantRewriteState` (no request on open, tap runs, per-style results,
"3 more", extras lock); `EmailAuthTests` (14 more) cover sign-in validation, the Firebase
error table, the 60 s resend cooldown and the login body's optional `name`. These were written without a toolchain at hand and have
**not been run yet**. The keyboard and app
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
- Apple's own Tibetan layout, for comparison (screenshots of every layer).

## Next steps

- **English suggestions v2:** port the AOSP LatinIME suggestion core (C++,
  Apache-2.0 — never from the GPL forks HeliBoard/OpenBoard) behind
  `SuggestionEngine`: keyboard-proximity typo correction, next-word prediction,
  user dictionary. v1 uses Apple's `UITextChecker`.
- **Tibetan suggestions and autocorrect:** later (needs licensed data; see the
  research notes on Monlam and OpenPecha).
- Sign in with Apple (App Store review usually expects it next to Google; see "Sign in" above).
- Acknowledgements screen in the app for `THIRD_PARTY_NOTICES.md`.
- App icon (`App/Assets.xcassets/AppIcon.appiconset` is empty).
