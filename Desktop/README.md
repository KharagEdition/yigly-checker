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
  session.rs              port of Android CheckSession: 3 s debounce, skip unchanged text, undo/redo
  issue.rs, offsets.rs    fixes in UTF-16 offsets, anchoring, NFC remap (ReviewIssue / ServerOffsets)
  api.rs                  /v1/grammar/check-v2, /v1/feedback, quota, token refresh
  auth.rs                 browser sign-in with loopback redirect, refresh token in the OS credential store
  assistant.rs            focus polling thread → session → pill / card windows
  placement.rs            where the pill and card go
  settings.rs             per-app off switch, check while typing, pause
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

## Privacy

Yigly reads only the focused field, twice a second, and sends its text only when the pill is clicked,
unless "Check while I type" is turned on in Settings (off by default). It never reads password or
secret fields (card, PIN, one-time code), terminals, password managers, remote desktops or system
tools (`src-tauri/src/privacy.rs`), or browser windows on bank and payment pages. Fixes pasted through
the clipboard are kept out of Clipboard History and Cloud Clipboard, and the user's clipboard is put back.
Open fixes for the last 10 fields are kept in memory for up to an hour, so going back to a field shows
them again without a new check; they are never written to disk and are forgotten on sign-out or quit.

## Sign-in

"Sign in with your browser" opens `https://yiglychecker.kharagedition.com/desktop-signin?port=…&state=…`
(Web/landing `app/desktop-signin`); the port is random in 49152–65535 and the page refuses any
other. After Google or email sign-in there, the page shows the account and, only when the user
clicks "Sign in to Yigly Desktop", POSTs the Firebase ID token with `state` in a form body to
`http://127.0.0.1:<port>/callback`. The app accepts only that POST, only with the website's
`Origin` and its own `state` (a token in a URL is refused), and exchanges the token at
`POST /v1/auth/login`. The refresh token is kept in Windows Credential Manager. The page and the app
change together: an app from before this change cannot sign in through the current page.

## Writing a fix back (Windows)

1. Read the field again; if the text changed since the check, write nothing.
2. Native Win32 / WinForms / WPF edit boxes: `ValuePattern.SetValue`.
3. Everything else (Notepad, browsers, Electron): find the words with `TextRange.FindText`, select
   them, type the fix as Unicode keystrokes (`SendInput`), wait until the field shows it.
4. Line breaks, or if typing fails: paste from the clipboard (the user's clipboard is restored).
5. Read again; if it is not the expected text, the card says so and the session goes back.
   Apps that reword what was typed (Word's AutoCorrect turns `'` into `’`) count as the same
   text, and the session then follows the app's version (`same_text`, `Session::set_text_at`).

Password fields (`IsPassword`) are never read. Documents longer than the server's 5000
characters are checked around the caret: the paragraph it is in plus whole neighbouring
paragraphs that fit (`session::check_window`); fixes land on the full text.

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
