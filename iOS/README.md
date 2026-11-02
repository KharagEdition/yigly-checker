# Yigly Checker for iOS

An iPhone app plus a **custom keyboard** (the iOS equivalent of the Android
floating button). iOS doesn't let apps read other apps' text, so the Grammarly-style
features live inside our keyboard, the same way Grammarly does it on iPhone.

| Target | What it is |
|---|---|
| `YiglyChecker` (`App/`) | Containing app: Google sign-in, keyboard setup guide, a field to try the keyboard, Profile & plan. |
| `YiglyKeyboard` (`Keyboard/`) | The keyboard extension: Tibetan (standard layout + Wylie) and English typing, English suggestions and autocorrect, and the ✨ panel (Check, Tone, Translate, Humanize). |
| `YiglyCore` (`Packages/YiglyCore`) | Shared Swift package, no UIKit: API client, shared-Keychain tokens, correction locating/applying, Tibetan rules, Wylie converter. Tested with `swift test`. |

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

**✨ Yigly panel** — needs *Allow Full Access* and a signed-in app:
- **Check**: `/v1/grammar/check-v2`, then *Apply* one correction or *Fix all*.
- **Tone**, **Translate** (→ English / → བོད་ཡིག), **Humanize** (Premium): pick a result and *Use* it.
- Works on the selection if there is one, otherwise on the text the keyboard can see.

Typing and English suggestions work offline and without Full Access.

## Profile & plan (app)

The avatar at the top of the home screen opens **Profile & plan**, built to
`docs/design/PROFILE.md` (same black-and-white design as web and Android):
Account, Plan & usage (`/v1/user/quota`: words left with bars, Free extras),
About you, Writing preferences, Privacy & data. Each change is saved on its own
(`PUT /v1/user/profile` with just that field); the section header shows
"Saving…" / "All changes saved" / "Couldn't save — check your connection" and the
value stays on screen. Download my data / Delete account open an email to
support until the server supports them. Colours are an asset-free `Palette`
(`App/Palette.swift`) with light/dark values. English only for now (the app has
no localization yet).

**Shared preferences:** the app copies `profile.preferences` into the App Group's
UserDefaults (`SharedPreferencesStore` in YiglyCore) on launch, when Profile
loads and after each save. The keyboard re-reads them each time it appears:
Tone opens on *Default Rewrite style* (Simple if unset) and Translate on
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
the shared preferences; they were written without a toolchain at hand and have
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
- Memory: keyboards are killed silently above roughly 50–60 MB; profile with Instruments.
- Apple's own Tibetan layout, for comparison (screenshots of every layer).

## Next steps

- **English suggestions v2:** port the AOSP LatinIME suggestion core (C++,
  Apache-2.0 — never from the GPL forks HeliBoard/OpenBoard) behind
  `SuggestionEngine`: keyboard-proximity typo correction, next-word prediction,
  user dictionary. v1 uses Apple's `UITextChecker`.
- **Tibetan suggestions and autocorrect:** later (needs licensed data; see the
  research notes on Monlam and OpenPecha).
- Sign in with Apple (App Store review usually expects it next to Google).
- Acknowledgements screen in the app for `THIRD_PARTY_NOTICES.md`.
- App icon (`App/Assets.xcassets/AppIcon.appiconset` is empty).
