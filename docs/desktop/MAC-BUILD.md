# Building, signing and testing Yigly Desktop on a Mac

For the team with the Mac. Plan and decisions: [`docs/design/MAC-PARITY.md`](../design/MAC-PARITY.md)
(D2: a signed, notarized, **universal** `.dmg` from the website, not the App Store). Design:
[`Desktop/design/mac/index.html`](../../Desktop/design/mac/index.html). Script:
[`scripts/deploy-local/build-mac.sh`](../../scripts/deploy-local/build-mac.sh).

## 1. Prerequisites (once per Mac)

| What | How |
|---|---|
| macOS 13 Ventura or newer (the app's minimum); Apple silicon recommended | |
| Xcode command-line tools (`clang`, `codesign`, `lipo`, `hdiutil`, `notarytool`, `stapler`) | `xcode-select --install`, or Xcode from the App Store |
| Rust via rustup, both Mac targets | `curl https://sh.rustup.rs -sSf \| sh`, then `rustup target add aarch64-apple-darwin x86_64-apple-darwin` (the script adds missing targets itself) |
| Node.js 20 or newer | `brew install node` or nodejs.org |
| The repo | `git clone` as usual; no `.env` is needed (release builds ignore `Desktop/.env`) |

About 30–50 GB free disk for Rust `target/` folders and Xcode.

## 2. Build

```bash
scripts/deploy-local/build-mac.sh              # this checkout, ad-hoc signed, tests first
scripts/deploy-local/build-mac.sh --skip-tests # faster, when you just ran them
scripts/deploy-local/build-mac.sh --help
```

The script checks the tools, runs `npm ci`, `npm test` and `cargo test` (on the Mac, so the macOS-only
tests run too), then `npx tauri build --ci --target universal-apple-darwin --bundles app,dmg`. It checks
that the binary holds both `arm64` and `x86_64` and that the signature verifies, then copies the DMG to
`~/Downloads/yigly-desktop-<version>-<commit>/Yigly-<version>-universal-<kind>.dmg` with a `.sha256` file
next to it, and prints the path, SHA-256 and size.

Building from a branch that is not merged yet is fine for testing. Only a **notarized** build is meant to
leave the team, and the script refuses one from a commit that is not on `origin/main` unless you add
`--internal` (then the file name says `internal`: never publish it).

## 3. Signing

Three levels:

| Build | Needs | Accessibility grant survives a rebuild? | Other Macs |
|---|---|---|---|
| **Ad-hoc** (default, no `APPLE_SIGNING_IDENTITY`) | nothing | **No**: every build is a new signature, so remove Yigly from the Accessibility list (−) and allow it again | Gatekeeper blocks the first open (see §5) |
| **Apple Development** (free Apple ID: Xcode → Settings → Accounts → add your Apple ID → Manage Certificates → +) | `APPLE_SIGNING_IDENTITY="Apple Development: <name> (<ID>)"` | Yes, as long as the same certificate signs | Gatekeeper blocks; cannot be notarized |
| **Developer ID Application** (paid Apple Developer Program, $99/year) | `APPLE_SIGNING_IDENTITY="Developer ID Application: <name> (<TEAMID>)"` | Yes | Opens without warnings once notarized |

```bash
security find-identity -v -p codesigning        # lists the identities in your keychain (names only)
export APPLE_SIGNING_IDENTITY="Developer ID Application: <name> (<TEAMID>)"
export YIGLY_APPLE_TEAM_ID=<TEAMID>             # optional: the build fails if another team signed it
scripts/deploy-local/build-mac.sh
```

- **Hardened runtime** is on (Tauri's default, `bundle.macOS.hardenedRuntime`); the script checks the
  `runtime` flag on signed builds, because notarization refuses an app without it.
- **No entitlements file.** Yigly is not sandboxed (D2), so it needs none:
  - Accessibility (reading and writing other apps' text, `AXIsProcessTrusted`) is a privacy permission
    the user grants in System Settings; there is no entitlement for it.
  - Synthetic ⌘V / ⌘Z / typing (`CGEvent`) is covered by the same Accessibility grant.
  - The web view (WKWebView) runs JavaScript and WebAssembly in WebKit's own processes, so the app needs
    no `allow-jit` or `allow-unsigned-executable-memory`.
  - Keychain (sign-in refresh token) and network access need no entitlement outside the sandbox.
  - Add `com.apple.security.automation.apple-events` (with an `NSAppleEventsUsageDescription` string) only
    if Yigly ever sends Apple Events (AppleScript) to other apps; it does not today.
- **Same Team ID forever.** macOS ties the Accessibility grant (and the Keychain item's access) to the
  app's signature. A build signed by another team, or re-signed with a new identity, makes every user
  grant Accessibility again and may ask for the Keychain again. Pick the developer account once (MAC-PARITY
  §7: organisation "Kharag Edition" or an individual) and never change it; set `YIGLY_APPLE_TEAM_ID` on
  the build Mac so a wrong certificate stops the build.

Secrets: certificates live in the Mac's keychain. Never put a `.p12`, `.p8`, password or API key in the
repo, an `.env` file, a script or a chat.

## 4. Notarization

Once per Mac, store App Store Connect API credentials in the keychain (App Store Connect → Users and
Access → Integrations → Keys → a key with the *Developer* role; download the `AuthKey_<id>.p8` once):

```bash
xcrun notarytool store-credentials yigly-notary --key ~/path/AuthKey_<id>.p8 --key-id <id> --issuer <issuer-uuid>
# then delete or lock away the .p8: the keychain holds it now
```

Then:

```bash
APPLE_SIGNING_IDENTITY="Developer ID Application: <name> (<TEAMID>)" scripts/deploy-local/build-mac.sh --notarize
```

The script submits the DMG with `notarytool submit --wait`, stops unless Apple answers `Accepted`,
staples the ticket (`stapler staple`), and checks it with `spctl`. Another profile name:
`YIGLY_NOTARY_PROFILE=<name>`. In CI (later) the same can come from `APPLE_API_KEY_PATH`,
`APPLE_API_KEY` and `APPLE_API_ISSUER` in the environment; nothing is printed. If Apple rejects it:
`xcrun notarytool log <submission id> --keychain-profile yigly-notary` (the id is in
`Desktop/src-tauri/target/universal-apple-darwin/release/bundle/notary-result.plist`).

## 5. Install

1. Open the DMG, drag **Yigly** to **Applications**, eject the DMG.
2. Open Yigly **from Applications** (not from the DMG: a grant given to the copy inside the DMG is lost).
3. Not notarized and copied from another Mac (AirDrop, download)? Gatekeeper blocks it:
   - macOS 13–14: right-click Yigly → **Open** → **Open**.
   - macOS 15 and later: open it once, then System Settings → Privacy & Security → **Open Anyway**.
   A build made on the same Mac is not quarantined and opens directly.
4. Yigly has no Dock icon: look for the **Y** in the menu bar.

## 6. Grant Accessibility

On first start Yigly shows its permission window. Click **Open System Settings**, turn on **Yigly** under
Privacy & Security → **Accessibility**, come back: Yigly starts by itself. Without it the menu shows
"Allow Accessibility access…". After an ad-hoc rebuild, select Yigly in that list, remove it (−) and allow
the new build (the old switch stays on but no longer applies). Reset everything for a clean first-run
test: `tccutil reset Accessibility com.kharagedition.yigly.desktop`.

## 7. What to test

Record results in the PR you are testing (and, once the app ships, the TESTING-PLAYBOOK row).

**The build itself**
- [ ] The script ends with `OK`, "Universal binary: x86_64 arm64", and the DMG path + SHA-256.
- [ ] Signed build: `codesign -dv --verbose=2 /Applications/Yigly.app` shows your TeamIdentifier and `runtime`.
- [ ] Notarized build: `spctl -a -vv /Applications/Yigly.app` says `accepted`, `source=Notarized Developer ID`.
- [ ] On an Intel Mac too, if one can be borrowed (`arch` prints `i386`).

**App shell (#445)**
- [ ] Menu-bar **Y** (light and dark menu bar), no Dock icon; click opens the menu: status rows (on/paused,
      signed-in name), Open Yigly ⌘,, Pause Yigly (✓), Quit Yigly ⌘Q.
- [ ] Settings opens; sign-in in the browser; quit and reopen: still signed in (Keychain).
- [ ] App language Automatic with macOS set to Tibetan; English and Tibetan by hand.
- [ ] Open Yigly at login: on, log out and in, Yigly is in the menu bar ("Background item added" once).

**Pill and panels (#446)**
- [ ] Type in TextEdit, click the pill, keep typing: the letters go on into TextEdit, and TextEdit's
      menu stays in the menu bar (the pill never takes focus).
- [ ] The card's feedback form and language search take the keyboard while open, and give it back.

**Reading and writing other apps (#447 "not yet done", MAC-PARITY §3)**
- [ ] Grant Accessibility (§6), then in **TextEdit, Notes, Pages, Messages**: pill follows the caret,
      check runs, underlines line up, Accept / Accept all / Undo work.
- [ ] **Mail** compose, **Safari** (textarea, Gmail or Outlook web), **Chrome / Edge / Brave / Arc**
      (after `AXManualAccessibility`), **Slack, Discord, Teams, Notion, WhatsApp**: read, underlines, write.
- [ ] Microsoft Word / Outlook for Mac: partial support expected; note what works.
- [ ] Never read: a **password field** (Safari login), **Terminal / iTerm**, 1Password, Keychain Access,
      System Settings, a bank page in a browser; an app in **Secure Input** (e.g. 1Password unlocked):
      Yigly says so, never fails silently.
- [ ] Google Docs, JetBrains IDEs: not supported (same as Windows); nothing breaks.

**Look (MAC-PARITY §2 "Settings window", "Fonts", "Words")**
- [ ] Settings: traffic lights, the four tabs as a toolbar with icons, the title is the tab's name, ⌘W
      closes; Apps list shows the app name with the bundle id small under it.
- [ ] SF Pro 13 pt everywhere; Tibetan in the bundled Noto Serif Tibetan, never tiny; light and dark.
- [ ] Words say "menu bar", "macOS language", "Open Yigly at login", "⌘Z" (never "tray", "Windows", "Ctrl").

**Screens**
- [ ] Two screens (one above or left of the main one, mixed Retina and non-Retina): pill, card and
      underlines land on the right screen and the right spot; docking at the screen edge.

## 8. Not done yet

- CI on a `macos-14` runner (needs a `.github` workflow and the `gate-change` label; GitHub Actions
  billing is blocked today, so builds are local).
- Website "Download for Mac" button: added when the first notarized DMG exists.
- Auto-update: not on Windows either.
