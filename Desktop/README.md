# Yigly Desktop

Tray app that shows the Yigly pill beside the text field you are typing in, in any app (Notepad,
Word, browsers, Slack, the Claude app…). Click the pill for the suggestion cards; Accept writes the
fix back into the app. Same backend and account as the phone apps. Design:
[docs/desktop/DESKTOP-DESIGN.md](../docs/desktop/DESKTOP-DESIGN.md).

Phase 1 (this folder today): Windows. macOS and Linux adapters are stubs behind the same trait.

## Layout

```
src-tauri/src/
  text_access/mod.rs      TextAccess trait (the only per-OS code)
  text_access/windows.rs  UI Automation: read text/caret/bounds, write back
  text_access/macos.rs    stub (phase 2, AXUIElement)
  text_access/linux.rs    stub (phase 3, AT-SPI2)
  session.rs              port of Android CheckSession: 5 s debounce, skip unchanged text, undo/redo
  issue.rs, offsets.rs    fixes in UTF-16 offsets, anchoring, NFC remap (ReviewIssue / ServerOffsets)
  api.rs                  /v1/grammar/check-v2, /v1/feedback, quota, token refresh
  auth.rs                 browser sign-in with loopback redirect, refresh token in the OS credential store
  assistant.rs            focus polling thread → session → pill / card windows; selection watcher
  selection.rs            selection assist rules: snapSelection port, in-range filter, Fix window
  popup.rs                selection popup: tabs, ranged Fix, apply / Undo plans, write executor
  placement.rs            where the pill and card go
  settings.rs             per-app off switch, check while typing, pause
  dictionary.rs           personal dictionary matcher: port of backend/src/utils/basic-check/dictionary.ts,
                          tested against every case of shared/rule-fixtures/dictionary.json
  dictionary_store.rs     the list on this computer (dictionary.json), sync with /v1/user/dictionary,
                          "you often keep this word" counts
src/                      React UI: Pill, CardWindow (cards, Accept / Accept all, Undo, thumbs,
                          "Report a problem with this check"), SettingsWindow
```

## Develop (Windows)

Needs Rust (rustup, MSVC toolchain), Visual Studio Build Tools with "Desktop development with C++",
Node 20+. WebView2 ships with Windows 11.

```bash
cd Desktop
npm install
npm run tauri dev        # app with hot reload
npm test                 # frontend tests (vitest)
cd src-tauri && cargo test   # Rust tests
npm run tauri build      # installer: src-tauri/target/release/bundle/nsis/Yigly_<version>_x64-setup.exe
```

Settings come from `Desktop/.env` (copy `.env.example`; never commit `.env`). Against a local
backend (`cd backend && npm run dev`, NODE_ENV=development) set `YIGLY_API_BASE_URL=http://127.0.0.1:3000`
and `YIGLY_DEV_SIGNIN=1` to get a "Dev sign-in" button that uses the backend's `/dev/token`.
`.env` and run-time `YIGLY_*` variables apply to debug builds only. A release build (`tauri build`)
ignores `.env`, never shows dev sign-in, ignores run-time overrides, and refuses an endpoint in the
build environment that is not `https://` on a public host.

## Releases

- **Windows:** the installer is built on a maintainer's PC and published with the website
  (`scripts/deploy-local/deploy-web.ps1 -WindowsInstaller`); CI carries it forward
  ([`.github/README.md`](../.github/README.md)).
- **Mac:** the **Release** workflow (`.github/workflows/_mac.yml`) builds one universal app (Apple
  silicon + Intel) on a GitHub macOS runner, signs it with the team's Developer ID certificate, has Apple
  notarize the app and the DMG, and attaches `Yigly-1.<n>.0-universal.dmg` and its SHA-256 to the GitHub
  Release `mac/v1.<n>.0`. A push to `main` that changes `Desktop/` makes a **draft** release; a manual
  run with `mac` = `publish` publishes it. The version is `1.<n>.0` (n = the newest `mac/v*` tag + 1),
  passed to `tauri build --config`; `tauri.conf.json` keeps `0.1.0` for local builds. DMG only, no Mac
  App Store (its sandbox forbids reading other apps' text). One-time setup:
  [`docs/engineering/STORE-RELEASE-SETUP.md` §C](../docs/engineering/STORE-RELEASE-SETUP.md#c-mac-signed-notarized-dmg).
  **Until the macOS adapter lands** (`text_access/macos.rs` is a stub), the DMG holds an app that signs
  in and opens its windows but cannot read or fix text in other apps: keep Mac releases as drafts until then.

## Privacy

Yigly reads only the focused field, twice a second, and sends its text only when the pill is clicked,
unless "Check while I type" is turned on in Settings (off by default). It never reads password or
secret fields (card, PIN, one-time code), terminals, password managers, remote desktops or system
tools (`src-tauri/src/privacy.rs`), or browser windows on bank and payment pages. Fixes pasted through
the clipboard are kept out of Clipboard History and Cloud Clipboard, and the user's clipboard is put back.
Open fixes for the last 10 fields are kept in memory for up to an hour, so going back to a field shows
them again without a new check; they are never written to disk and are forgotten on sign-out or quit.

**Personal dictionary** ([plan](../docs/engineering/PERSONAL-DICTIONARY-PLAN.md)). The words a user adds
("Add to dictionary" on a card, or Settings → Dictionary) are kept in `dictionary.json` in the app's
config folder and, when signed in, with the account (`GET`/`POST /v1/user/dictionary`; words added while
signed out join the account's list on sign-in). With a check, only the words that occur in the text
sent go with it (`dictionary`, at most 200). Every answer (AI, server rules, instant rules) is filtered
on the computer, so no suggestion changes one of the words. How often a word was dismissed (for "You
often keep X. Add it to your dictionary?") stays in the same file and never leaves the computer; it is
counted per field under a hash, never with the text. Sign-out clears the file. Words are never logged.
Only Settings and the hidden rules window can read the list (`dictionary_list` checks the window).

## Sign-in

"Sign in with your browser" opens `https://yigly.app/desktop-signin?port=…&state=…`
(Web/landing `app/desktop-signin`); the port is random in 49152–65535 and the page refuses any
other. After Google or email sign-in there, the page shows the account and, only when the user
clicks "Sign in to Yigly Desktop", POSTs the Firebase ID token with `state` in a form body to
`http://127.0.0.1:<port>/callback`. The app accepts only that POST, only with the website's
`Origin` (`https://yigly.app`, or the old `https://yiglychecker.kharagedition.com`, which keeps
serving `/desktop-signin` for apps installed before the move) and its own `state` (a token in a URL is refused), and exchanges the token at
`POST /v1/auth/login`. The refresh token is kept in Windows Credential Manager. The page and the app
change together: an app from before this change cannot sign in through the current page.

## Writing a fix back (Windows)

1. Read the field again; if the text changed since the check, write nothing.
2. Native Win32 / WinForms / WPF edit boxes: `ValuePattern.SetValue`.
3. Everything else (Notepad, browsers, Electron): find the words with `TextRange.FindText`, select
   them, type the fix as Unicode keystrokes (`SendInput`), wait until the field shows it.
   Several fixes on one line (Accept all, Undo) go in as **one paste** of the span from the first
   to the last, never across a line break; bold, italics or links inside that span are not kept.
   A span holding a picture or mention, or one the app won't select, is written fix by fix.
4. Line breaks, text over 256 characters, Notepad and Word (which garble or AutoCorrect typed
   keys), or if typing fails: paste from the clipboard (the user's clipboard is restored).
   A deletion is the Delete key everywhere.
5. Read again, waiting while the field is still changing (up to 2 s unchanged, bounded at
   about 10 s). If it is not the expected text, what went in is taken back from the text the field
   really shows (never over words Yigly did not put there); if that can't be done, the card says the
   text is partly changed and Undo takes the differences back one by one.
   Apps that reword what was typed (Word's AutoCorrect turns `'` into `’`) count as the same
   text, and the session then follows the app's version (`same_text`, `Session::set_text_at`).

Password fields (`IsPassword`) are never read. Documents longer than the server's 5000
characters are checked around the caret: the paragraph it is in plus whole neighbouring
paragraphs that fit (`session::check_window`); fixes land on the full text.

## Selection assist (Premium)

Select text in a field → a small Yigly button appears at the end of the selection (300 ms after it
stops changing) → click it for a popup with **Fix · Rewrite · Translate · Humanize** on the
selection only. Design and server contract: [docs/engineering/SELECTION-ASSIST.md](../docs/engineering/SELECTION-ASSIST.md).

- **Reading.** The selection comes from UI Automation `TextPattern.GetSelection()` in the field
  that has focus, checked first not to be a password or secret field (and again before every read
  and write). Its place is the length (UTF-16) of the text before it, like the caret's. Apps
  without a Text Pattern get no button; the selection is never copied with Ctrl+C. The selection's
  text is compared with the last one only to see when it stops changing: nothing is sent until the
  button is clicked.
- **Windows.** `selbtn` (28 px, always on top) and `selpopup` never take focus, so the app keeps
  its selection. Escape and outside clicks are watched by the core. The range is highlighted in
  the underline window while the popup is open.
- **Fix** sends the field's text (a window of at most 5 000 characters around the selection for a
  longer field, NFC like the server reads it) with `selection`; the answer is placed with the same
  code as a normal check, and the in-range rule is applied once more on the client.
  **Rewrite / Translate / Humanize** send the selection grown to whole words (`selection::snap`).
- **Apply** re-reads the field, follows edits outside the range, refuses if the range changed, and
  writes through the usual write-back. **Undo** uses the app's own Ctrl+Z only for a single paste
  with nothing changed since; otherwise it writes the old text back while the range still holds
  exactly what Yigly wrote.
- Free / Starter: a crown on the button and an upgrade view, no request. `403 PREMIUM_REQUIRED`
  shows the same view and refreshes the plan.
- Settings → General → "Close the selection popup when I click outside it" (off by default).

Tested 2026-11-20 against a local mock backend (screenshots in
[`docs/desktop/screenshots/selection-assist/`](../docs/desktop/screenshots/selection-assist)):
Notepad, Word, a Chrome textarea and input, and a password box.

## Tested on Windows 11 (2026-11-04, local backend)

| App | Pill | Accept / Accept all | Undo | Notes |
|---|---|---|---|---|
| Notepad | ✅ | ✅ | ✅ | also Tibetan text; 7 000-char file checked around the caret |
| Word (Office 2021) | ✅ | ✅ | ✅ | AutoCorrect's curly apostrophe handled |
| Chrome textarea / contenteditable | ✅ | ✅ | ✅ | |
| Edge input / textarea (InPrivate) | ✅ | ✅ | — | password field: no pill, never read |
| Claude desktop (Electron) | ✅ | ✅ | — | |
| Slack | ✅ | not tested | — | real workspace; Accept left for a test workspace |

Per-app switch (Settings → Apps) and Pause (tray) verified: the pill stays away.
