# Yigly Desktop — one app for Windows, macOS and Linux

Status: design (2026-11-03). Build happens in its own chat on branch `feat/desktop`.

## Goal

The same "pop up" assistant the Android app has (floating pill next to whatever you type in),
but on desktop: it works in **every** app — Word, Outlook, Notepad, browsers, Slack, the Claude
desktop app — without a separate extension per app. Same backend, same account, new UI.
This is the model Grammarly's current desktop app uses.

## How it is possible: the OS accessibility APIs

Every desktop OS exposes the text of the focused field to assistive tools (screen readers).
A writing assistant uses the same door:

| OS | API | Read text + caret | Position (for the pill) | Write the fix |
|---|---|---|---|---|
| Windows | UI Automation (UIA) | focused element → `TextPattern` / `TextPattern2` (document range, caret range) | `TextRange.GetBoundingRectangles` | `ValuePattern.SetValue` for simple fields; otherwise select the range (`TextRange.Select`) and type the replacement with `SendInput` (Unicode), clipboard paste as last resort |
| macOS | Accessibility (`AXUIElement`) | `kAXFocusedUIElement` → `kAXValue`, `kAXSelectedTextRange` | `kAXBoundsForRangeParameterizedAttribute` | set `kAXSelectedTextRange`, then `kAXSelectedText` |
| Linux | AT-SPI2 over D-Bus | `Text` interface (`GetText`, `CaretOffset`) | `GetRangeExtents` | `EditableText` (`DeleteText` + `InsertText`) |

Grammarly documents that, on Windows, a native field must support the **UIA Text Pattern** for it
to work, which confirms the approach. Chromium/Electron apps (Chrome, Edge, Slack, VS Code,
Claude desktop) expose UIA/AX trees as soon as an assistive client asks.

Never read password fields (UIA `IsPassword`, `AXSecureTextField`, AT-SPI `PASSWORD_TEXT`), and
keep a per-app off switch.

## Language / framework choice

The OS layer is unavoidably per-OS (three small adapters). Everything else should be one codebase.

| Option | Verdict |
|---|---|
| **Tauri 2 (Rust core + React/TypeScript UI)** | **Chosen.** Rust has bindings for all three APIs (`windows`/`uiautomation` crates, `axuielement`/`objc2` for macOS, `atspi` + `zbus` for Linux). Installer ~10 MB, low RAM — matters for an app that runs all day in the tray. Transparent, always-on-top, click-through windows and tray icons are built in. UI is React/TS, so the Web app's correction-card logic and API types can be reused. MIT/Apache licensed. |
| Electron | Works, but ~150 MB and heavy RAM for a background app, and still needs native addons for UIA/AX. |
| Kotlin Compose Desktop | Could share Kotlin with Android, but JVM memory, and calling UIA (COM) from the JVM is painful. |
| Flutter / .NET Avalonia | Weaker accessibility bindings outside Windows. |

Shape of the code:

```
Desktop/
  src-tauri/src/
    text_access/mod.rs      trait TextAccess { focused_field(), replace(range, text), watch() }
    text_access/windows.rs  UIA
    text_access/macos.rs    AX
    text_access/linux.rs    AT-SPI
    session.rs              debounce 1.5 s, skip unchanged text (same rules as Android CheckSession)
    api.rs                  /v1/grammar/check-v2, auth token refresh
  src/                      React UI: pill, suggestion card, sign-in, settings, tray menu
```

Only `text_access/*` differs per OS. The pill, card, session logic, API and auth are shared.

## UX (v1 = parity with the Android pill)

1. Tray icon, starts at login, sign in once (system browser → Firebase → loopback redirect).
2. When a text field is focused, a small pill appears at the field's bottom-right with the issue count.
3. Click the pill → card with suggestions (same cards as Android/Web), Accept / Accept all / Dismiss,
   thumbs feedback, "Report a problem with this check".
4. Accept writes the fix back into the app.
Later (v2): underlines drawn in a transparent overlay using the range bounds, like Grammarly.

## Phases

1. **Windows MVP** (we develop on Windows): Notepad, WordPad/Word, Chrome/Edge textarea, Claude desktop, Slack.
2. **macOS**: needs the Mac; Accessibility permission prompt; ship outside the Mac App Store
   (its sandbox forbids reading other apps), Developer ID + notarization.
3. **Linux (X11 first)**: Wayland restricts global window positioning — pill falls back to a fixed corner.

## Costs / risks

- Code signing: Windows certificate (SmartScreen warnings otherwise) and Apple Developer ID.
- Some apps expose poor accessibility trees (some games, old Java apps, terminals) — show nothing there.
- Writing back by simulated typing can clash with the user typing at the same moment — lock the
  field while replacing and re-verify the text before writing.

## Sources

- Grammarly integration requirements (UIA Text Pattern): https://help.superhuman.com/hc/en-us/articles/46242102540813
- Chromium UIA notes: https://chromium.googlesource.com/chromium/src/+show/d4afc97b7/docs/accessibility/browser/uiautomation.md
- `uiautomation` crate TextPattern: https://docs.rs/uiautomation/latest/uiautomation/patterns/struct.UITextPattern.html
- `axuielement` crate (macOS): https://docs.rs/crate/axuielement/latest
- AT-SPI Text interface: https://gnome.pages.gitlab.gnome.org/at-spi2-core/devel-docs/doc-org.a11y.atspi.Text.html
- Tauri click-through overlays: https://github.com/tauri-apps/tauri/issues/9250
