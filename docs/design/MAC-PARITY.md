# Yigly Desktop for macOS: parity table and build plan

Status: **design + plan, nothing built** (2026-11-30). Clickable design:
[`Desktop/design/mac/index.html`](../../Desktop/design/mac/index.html) (screenshots in
`Desktop/design/mac/screenshots/`). Windows app today: `Desktop/` (Tauri 2 + React), design in
[`docs/desktop/DESKTOP-DESIGN.md`](../desktop/DESKTOP-DESIGN.md).

Goal from the owner: the Mac version has **the same features and the same design logic** as Windows.
Only what macOS conventions or macOS rules force is different.

## 1. Decisions (proposed)

| # | Decision | Why |
|---|---|---|
| D1 | One codebase: same Tauri app, same React windows, same `styles.css`. Per-OS code only in Rust, behind `cfg(target_os)`, in `text_access/` and one new `platform/` module. | One design; fixes land on both OSes. |
| D2 | Ship outside the Mac App Store: a signed, notarized, **universal** (arm64 + x86_64) `.dmg` from the website, like the Windows installer. | The App Store sandbox forbids reading other apps' text (Accessibility). Transparent windows also need Tauri's `macos-private-api`, which the App Store refuses. |
| D3 | Minimum **macOS 13 Ventura**. | "System Settings" naming and layout the design uses; `SMAppService` login items; covers Macs from 2017 on. |
| D4 | Ask only for **Accessibility**. Input Monitoring only if a real-Mac test proves Escape detection needs it, and then optional. | Every extra permission prompt loses users. |
| D5 | Menu-bar icon (template image) replaces the tray; click opens the menu; no Dock icon (`ActivationPolicy::Accessory`). | macOS menu-bar convention. |
| D6 | Pill, card, underlines, selection button and popup are **non-activating panels** (`NSPanel` + `NSWindowStyleMaskNonactivatingPanel`). | Otherwise a click on the pill makes Yigly the active app, the text app loses its caret and selection, and writes fail. |
| D7 | Settings window: native title bar (traffic lights), the four tabs as a **toolbar with icons**, window title = tab name; content unchanged. | macOS settings-window convention (Safari, Mail). |

## 2. Parity table

Effort = working days for one developer who has a Mac, including tests. **S** = shared code (all OSes),
**M** = macOS-only code. "Same" means no change.

| Windows feature (where today) | How it works on macOS | What must be written | S / M | Effort |
|---|---|---|---|---|
| **Tray icon + menu** (Open / Pause / Quit; left-click opens Settings) — `lib.rs create_tray`, `ui_language.rs tray_labels` | Menu-bar extra via the same Tauri tray API: `icon_as_template(true)`, `show_menu_on_left_click(true)`; two grey status rows (on/paused, signed-in name); "Open Yigly ⌘,", "Pause Yigly" (✓), "Quit Yigly ⌘Q"; orange dot + "Allow Accessibility access…" row when not trusted | 18 pt monochrome template PNG (@1x/@2x); `cfg` for click behaviour; status rows; relabel on language change (already done for 3 items) | S (mostly) + M (icon, click) | 1 |
| **No Dock / taskbar entry** — `skip_taskbar(true)` | `app.set_activation_policy(Accessory)`; `LSUIElement` in Info.plist | config | M | 0.25 |
| **Single instance** — `tauri-plugin-single-instance` | Same plugin works on macOS | test | S | 0.25 |
| **First-run permission** — none on Windows | Yigly's own permission window (design §2), then `AXIsProcessTrustedWithOptions(prompt)`; poll `AXIsProcessTrusted()` every 1 s while it is open; on grant → close, open Settings → Account. Also when trust is revoked later (menu row). | New React window `PermissionWindow` (shared CSS), Rust `platform::macos::accessibility_trusted()`, deep link `x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility` | S (UI) + M | 2 |
| **Pill / card / marks / selection windows** — transparent, always on top, `focused(false)` — `lib.rs` | Same builders + convert each to a non-activating `NSPanel` (level floating/status, `collectionBehavior = canJoinAllSpaces \| fullScreenAuxiliary \| stationary`, `hidesOnDeactivate = NO`). Card becomes key only while the feedback form / language search needs the keyboard (`set_card_focusable`, `set_keyboard`). `tauri` feature `macos-private-api` for transparency. Marks window: `set_ignore_cursor_events(true)` works. | `platform/macos.rs` panel conversion (via `tauri-nspanel`, MIT/Apache-2.0 — check licence before use — or `objc2-app-kit` directly); key-window toggling | M | 3–4 |
| **Read the focused field** — UI Automation `focused_field` (`text_access/windows.rs`) | `AXUIElementCreateSystemWide` → `kAXFocusedUIElementAttribute`; editable if role `AXTextField`/`AXTextArea`/`AXComboBox` or `AXEditable`/web `contenteditable`; text `kAXValueAttribute` (or `AXStringForRange` around the caret for long docs, like `check_window`); caret `kAXSelectedTextRangeAttribute`; caret rect `kAXBoundsForRangeParameterizedAttribute`; field rect `AXPosition`+`AXSize`; app = pid → `NSRunningApplication` bundle id + localized name. Field key = pid + window + element hash (`CFHash`/`CFEqual`). | `text_access/macos.rs` `focused_field` with the same `Focus` results; AX ↔ physical pixel conversion (§4 risk 3) | M | 5–7 |
| **Chromium / Electron apps** (Chrome, Edge, Brave, Slack, Teams, Discord, Notion, VS Code) — UIA works out of the box | Their web content is hidden from AX until asked: set `AXManualAccessibility = true` on the app element once per pid (fallback `AXEnhancedUserInterface`, which can break window animations in some window managers). | per-app enable + cache; measure CPU cost | M | 1–2 |
| **Secret fields never read** — UIA `IsPassword`, `privacy.rs is_sensitive_field` | Subrole `AXSecureTextField` → `Focus::Blocked`; also `IsSecureEventInputEnabled()` (any app in secure input) → Blocked. Same name heuristics (`is_sensitive_field`) on `AXIdentifier`/`AXDescription`. | macOS checks; reuse shared heuristics | S + M | 0.5 |
| **Deny-list** (terminals, password managers, remote desktops, system tools, bank pages in browsers) — `privacy.rs`, exe names | Same rules, keyed by bundle id: `com.apple.Terminal`, `com.googlecode.iterm2`, `dev.warp.Warp-Stable`, `net.kovidgoyal.kitty`, `org.alacritty`, `com.mitchellh.ghostty`, `com.1password.1password`, `com.bitwarden.desktop`, `org.keepassxc.keepassxc`, `com.apple.keychainaccess`, `com.apple.Passwords`, `com.microsoft.rdc.macos`, `com.vmware.fusion`, `com.parallels.desktop.console`, `com.apple.ScreenSharing`, `com.apple.systempreferences`, `com.apple.SecurityAgent`, `com.apple.loginwindow`… Browsers: `com.apple.Safari`, `com.google.Chrome`, `com.microsoft.edgemac`, `org.mozilla.firefox`, `com.brave.Browser`, `company.thebrowser.Browser`, `com.operasoftware.Opera`, `com.vivaldi.Vivaldi`; window title from `AXTitle` of `AXFocusedWindow` | per-OS tables in `privacy.rs` + tests | S (logic) + M (table) | 1 |
| **Write a fix** — SetValue → typed `SendInput` → clipboard paste; `PASTE_APPS`; verify by re-read — `windows.rs replace` | 1. **Native:** set `kAXSelectedTextRangeAttribute` to the range, then `kAXSelectedTextAttribute` to the fix (`WriteMethod::Native`, already in the enum) — works in Cocoa text views, most WebKit/Chromium fields. 2. **Typed:** `CGEventKeyboardSetUnicodeString` key events (≤20 UTF-16 units per event). 3. **Clipboard:** `NSPasteboard` save all items/types → put fix (marked `org.nspasteboard.TransientType` + `ConcealedType` so clipboard managers skip it) → ⌘V → restore after it lands. Same "re-read and verify", `after_failure`, `Partial`, `Unwritable` rules. | `replace` in `macos.rs`; the write planner (`plan_edits`, `touches_marker`, `split_lines`, `widen`…) moved to shared code first (§5 item 1) | S (planner) + M | 5–7 |
| **App's own Undo** — Ctrl+Z — `undo_last` | ⌘Z via CGEvent, same verification | small | M | 0.5 |
| **Underlines** — `locate` → rects per line; marks window | `kAXBoundsForRangeParameterizedAttribute` per spot; multi-line spots split with `AXLineForIndex`/`AXRangeForLine` (some apps return one union box); visible-area clip with the field rect | `locate` | M | 2–3 |
| **Hover cards** — mouse polling `hover.rs`, `cursor_pos`, `mouse_button_down` | `CGEventGetLocation(CGEventCreate(NULL))` (top-left global points → pixels); `CGEventSourceButtonState(CombinedSessionState, left)` | 2 helpers; `hover.rs` unchanged | S + M | 0.5 |
| **Selection assist** — `selection`, `selection_at`, selection watcher, `popup.rs` | `kAXSelectedTextRangeAttribute` + `kAXSelectedTextAttribute` + bounds per line; never copies to find the selection (same rule) | 2 trait methods | M | 2 |
| **Escape closes the popup** — `escape_down` (`GetAsyncKeyState`) | `CGEventSourceKeyState(CombinedSessionState, kVK_Escape)`; if macOS gates it behind Input Monitoring, use an `NSEvent` global key-down monitor (Accessibility is enough) | helper | M | 0.5 |
| **Give focus back** — `foreground_window` / `restore_foreground` | `NSWorkspace.frontmostApplication` pid; `NSRunningApplication.activate()` only if Yigly is still front | helpers (opaque handle instead of `isize` HWND) | S + M | 0.5 |
| **Copy (tools tabs)** — `copy_text` | `NSPasteboard.generalPasteboard` `setString` (ordinary copy, kept in history) | helper | M | 0.25 |
| **Placement / docking** — `placement.rs`, `keep_size` | Same maths. Use each monitor's work area (below the menu bar, beside the Dock) and its scale factor; macOS screens can sit above/below each other and have negative coordinates. `keep_size`: `setContentSize` or not needed (no DPI-change resize bug). | tests with mac-like layouts | S | 2 |
| **Session, checks, Accept / Accept all, Undo/Redo, keep results, fair use** — `session.rs`, `issue.rs`, `offsets.rs`, `api.rs` | Same. AX ranges are UTF-16 (`CFRange` on `NSString`), the unit the session already uses — simpler than UIA, which counts a Tibetan stack as one character. | none | S | 0 |
| **Instant rules** (Harper wasm + Tibetan) in a hidden webview — `Rules.tsx` | WKWebView runs WebAssembly; CSP `wasm-unsafe-eval` is supported by WebKit. Check memory (Harper ≈ 340 MB on Windows). | test | S | 0.5 |
| **Sign-in** — browser + loopback port, refresh token in the credential store — `auth.rs` | Same flow; `listen_exclusive` non-Windows branch already exists; `keyring` `apple-native` = Keychain. A **signed** build is needed so the Keychain item's access is not re-asked after each update. | test | S | 0.5 |
| **Start at login** — `tauri-plugin-autostart` (`MacosLauncher::LaunchAgent` already configured) | Works; macOS 13+ shows "Background item added" once. Consider `SMAppService` later. Label "Open Yigly at login". | string variant | S | 0.25 |
| **App language Automatic** — `ui_language.rs system_is_tibetan` (non-Windows branch reads `LANG`, which GUI apps on macOS don't get) | `CFLocaleCopyPreferredLanguages` first entry starts with `bo` | macOS branch | M | 0.25 |
| **Words that name Windows** — `set.language.hint` ("…else the Windows language… the tray"), `set.atLogin` | macOS variants (design §10). App passes `os` in `app_info`; i18n picks `key.mac` when present. Tibetan = AI draft, native review. | i18n + `app_info.os` + tests | S | 0.5 |
| **Settings window** — plain window, underline tabs — `SettingsWindow.tsx` | `TitleBarStyle::Overlay` (traffic lights) + React toolbar tabs with icons when `os === "macos"`; same tab list and content; ⌘W closes. Apps list: app name bold + bundle id small + app icon (bundle ids are unreadable). | component branch + CSS under `html[data-os="macos"]` | S | 1.5 |
| **Fonts** | `html[data-os="macos"]`: `-apple-system` (SF Pro) 13 px; bundled Noto Serif Tibetan as on Windows (macOS's own Kailasa stays the fallback). Follow `docs/design/TIBETAN-TYPOGRAPHY.md` once it lands on `main` (in progress in another session). | CSS | S | 0.25 |
| **Scrollbars** (always drawn on Windows) | `::-webkit-scrollbar` styling works in WKWebView; keep it (same look) | none | S | 0 |
| **Version line** "Yigly Desktop x.y.z · Updated <date>" | Same footer (being added for Windows in another session) | none | S | 0 |
| **Installer** — NSIS `.exe` | `.dmg` with the `.app`; `bundle.targets` per OS via `tauri.macos.conf.json` / `tauri.windows.conf.json` (`minimumSystemVersion: "13.0"`, `macOSPrivateApi: true`) | config | M | 0.5 |
| **Universal binary** | `rustup target add aarch64-apple-darwin x86_64-apple-darwin`; `tauri build --target universal-apple-darwin` | build script | M | 0.5 |
| **Code signing + notarization** | Developer ID Application certificate; hardened runtime; `notarytool` (App Store Connect API key) + staple. Secrets only in CI / the Mac's keychain, never in chat or `.env`. **Same Team ID forever**: Accessibility permission is tied to the signature; a new identity makes every user grant it again. | signing config, `scripts/deploy-local/build-mac.sh` | M | 2–3 |
| **CI** | `macos-14` runner (Apple silicon) builds + `cargo test`; the macOS-only tests run there. Note: macOS minutes cost ~10× Linux, and Actions billing is blocked today (local Mac build as fallback, as for Windows). | workflow | M | 1–2 |
| **Website download** — `DesktopAppSection` (`/downloads/Yigly-Setup-x64.exe`) | Add the `.dmg` ("Download for Mac", Apple silicon + Intel) next to Windows; detect macOS | web PR | S | 0.5 |
| **Auto-update** | Not on Windows either today. When added (`tauri-plugin-updater`), the Mac uses the same signed feed. | later | S | — |
| **Manual test matrix** on a real Mac (apps below, light/dark, English/Tibetan, 2 screens) + TESTING-PLAYBOOK §2.5 row | — | — | — | 3 |

**Total ≈ 40–48 developer days** (8–10 weeks for one developer), plus Apple enrolment lead time
(D-U-N-S for an organisation account can take 1–2 weeks).

## 3. Which apps will work (expected; verify on a Mac)

| App | Read | Underlines | Write | Notes |
|---|---|---|---|---|
| Notes, TextEdit, Pages, Messages, Telegram, other native Cocoa apps | ✅ | ✅ | ✅ Native | Best case: `NSTextView` AX is complete |
| Mail (compose) | ✅ | ✅ | ✅ Native or paste | WebKit editor |
| Safari (inputs, textareas, Gmail/Outlook web) | ✅ | ✅ | ✅ | WebKit exposes `contenteditable` |
| Chrome / Edge / Brave / Arc | ✅ after `AXManualAccessibility` | ✅ | ✅ | Bank/payment pages skipped by title, as on Windows |
| Slack, Discord, Teams, Notion, WhatsApp (Electron/Catalyst) | ✅ after `AXManualAccessibility` | ⚠️ test | ✅ paste likely | On Windows Slack needed phrase grouping (#191); same diff applies |
| Microsoft Word / Outlook for Mac | ⚠️ partial | ⚠️ | ⚠️ paste | Office AX is slower; long docs use the caret window |
| VS Code, Obsidian (Electron, code editors) | ⚠️ Monaco/CodeMirror expose little | ❌ | ⚠️ | Same as Windows; acceptable |
| Google Docs (in any browser) | ❌ canvas | ❌ | ❌ | Same as Windows; needs Docs' screen-reader mode |
| JetBrains IDEs (Java) | ❌ | ❌ | ❌ | Java AX bridge is poor |
| Terminal, iTerm, Warp, password managers, Keychain, Screen Sharing, System Settings | — never read (deny-list) | | | |
| Password fields anywhere, apps in **Secure Input** | — never read | | | Secure Input also blocks typed/pasted writes |

## 4. Top risks

1. **Focus stealing.** If the pill/card are ordinary windows, clicking them activates Yigly and the
   text app loses caret/selection; Accept then writes nowhere. Needs non-activating `NSPanel`s (D6).
   *Spike this first (week 1).*
2. **Chromium/Electron accessibility.** Turning on `AXManualAccessibility` builds the full AX tree
   (CPU and memory in big Slack/Chrome sessions); `AXEnhancedUserInterface` has visible side effects.
   Measure before shipping.
3. **Coordinates.** AX gives global top-left **points**; Tauri windows take physical pixels per monitor.
   Mixed Retina/non-Retina screens and screens above/left of the main one (negative coordinates) will
   misplace the pill/underlines if converted once globally. Convert per screen; test with 2 screens.
4. **Permission UX.** Users who click "Deny" or never return from System Settings get a dead pill.
   The menu-bar warning + permission window must make the state obvious. Re-signing with another
   identity resets the grant for everyone (keep one Team ID).
5. **Write reliability per app.** Native `AXSelectedText` sometimes reports success without changing
   the text (some Electron apps). The verify-by-re-read rule must stay; fallbacks as on Windows.
6. **Secure Input** (1Password, some terminals, login fields) blocks synthetic typing/paste system-wide
   while active: Yigly must detect it and say so instead of failing silently.
7. **Cost and access.** No Mac today; Actions billing is blocked; macOS CI minutes are expensive.

## 5. Small changes that make the shared code portable now (not done in this PR)

Each is a separate, behaviour-neutral refactor PR that can be done and tested on Windows today:

1. **Move the write planner out of `windows.rs`** into `text_access/plan.rs`: `findable`, `is_break`,
   `is_marker`, `marker_len`, `line_start`, `content_start`, `touches_marker`, `split_lines`,
   `to_clusters`, `widen`, `with_neighbour`, `occurrences_before`, `plan_edits`, `back_to_front`,
   `write_mode`, `clip`, `shows_expected`, `poll_until` (pure functions on UTF-16 + `Edit`). Their
   tests move with them and then run on every OS. The macOS adapter reuses them unchanged.
2. **Move the OS helpers out of `text_access/mod.rs`** (`cursor_pos`, `mouse_button_down`,
   `escape_down`, `foreground_window`, `restore_foreground`, `copy_text`) into each adapter module
   behind one `pub use` per OS, so `mod.rs` has no `cfg` blocks and `macos.rs` slots in.
   Replace the `isize` HWND with an opaque `WindowHandle`.
3. **Per-OS tables in `privacy.rs`**: keep the matching logic shared, put the exe-name lists under
   `cfg(windows)` and add the bundle-id lists under `cfg(target_os = "macos")` (tests per table).
4. **`ui_language::system_is_tibetan`**: the non-Windows branch reads `LANG`, which macOS GUI apps
   don't get; add a `cfg(target_os = "macos")` branch (CoreFoundation preferred languages).
5. **`app_info` returns `os`**; `main.tsx` sets `html[data-os]`; i18n supports `key.mac` variants.
   Then the 2–3 Windows-worded strings get Mac variants without touching the Windows text.
6. **Split `tauri.conf.json`** into shared + `tauri.windows.conf.json` (NSIS) so the macOS bundle
   config can be added without touching the Windows build.
7. **Tray behaviour behind `cfg`**: `show_menu_on_left_click(false)` + left-click-opens-Settings is
   Windows behaviour; isolate it in `create_tray` so macOS can differ in one place.
8. Document in `text_access/mod.rs` that `Rect` is physical pixels and that the macOS adapter converts
   from AX points per screen.

## 6. Build order

| Step | What | Ends with | Days |
|---|---|---|---|
| 0 | §5 refactors 1–3, 5–7 (on Windows, now) | shared planner + helpers, Windows unchanged | 3 |
| 1 | Mac skeleton: builds on Mac, menu-bar icon, accessory app, Settings opens, sign-in + Keychain | signed-in app on the Mac, no pill | 3 |
| 2 | **Spike: non-activating panels** + permission window | pill shows at a fixed spot, clicks don't steal focus | 4 |
| 3 | `focused_field` + coordinates (Notes, TextEdit, Safari) | pill follows the caret, card opens, checks run | 6 |
| 4 | `replace` (Native → typed → paste) + `undo_last` | Accept / Accept all / Undo in Notes, Mail, Safari | 6 |
| 5 | Chromium/Electron enablement | Chrome, Slack work | 2 |
| 6 | `locate` (underlines) + hover | underlines + word cards | 3 |
| 7 | Selection assist + Escape | popup works | 2.5 |
| 8 | Privacy tables, Secure Input, strings, Settings toolbar, fonts | parity with Windows | 3 |
| 9 | Universal build, signing, notarization, DMG, CI, website download | downloadable notarized DMG | 4 |
| 10 | Test matrix on Mac (+ Intel if available), TESTING-PLAYBOOK row | release | 3 |

## 7. What Tashi needs to buy / prepare

- **A Mac with Apple silicon.** Minimum: any M1 with 8 GB RAM / 256 GB (works, slow Rust builds).
  Recommended: **Mac mini M4, 16 GB RAM, 512 GB** (Rust `target/` dirs + Xcode take 30–50 GB).
  macOS 15 on it. An Intel Mac for one test pass is optional (borrow one, or a rented cloud Mac).
- **Apple Developer Program, $99/year.** As an *organisation* (shows "Kharag Edition" as the
  developer; needs a free D-U-N-S number, 1–2 weeks) or as an *individual* (faster, shows your own
  name). Then create a **Developer ID Application** certificate and an **App Store Connect API key**
  for notarization; keep them in the Mac's keychain / CI secrets only.
- **Xcode** (free, App Store) and its command-line tools on the Mac.
- Test accounts/apps on the Mac: a Slack workspace, Microsoft Word (Microsoft 365), Chrome.
- A second screen for coordinate tests (any external monitor).

## 8. Keeping one design

- All windows are the shared React components and `Desktop/src/styles.css` (COLORS.md tokens).
  Mac differences in the UI are only: `html[data-os="macos"]` font rules, the Settings frame
  (toolbar tabs), the new permission window, and the `.mac` string variants.
- Rust: `cfg(target_os)` only in `text_access/{windows,macos}.rs`, `platform/{windows,macos}.rs`
  (window chrome, tray click, accessibility trust) and the per-OS tables; `assistant.rs`,
  `session.rs`, `popup.rs`, `placement.rs`, `hover.rs` stay shared.
- The design page `Desktop/design/mac/index.html` loads the real `styles.css`, so a token change on
  Windows shows there too; its words are copied from `src/lib/i18n.tsx` (refresh when they change).
