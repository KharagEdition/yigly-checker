//! Reading and writing the focused text field of any app, through the OS accessibility API.
//! This is the only part of Yigly Desktop that differs per OS (docs/desktop/DESKTOP-DESIGN.md).
//!
//! An adapter is created and used on one thread (COM on Windows is apartment-bound); the
//! assistant polls `focused_field` a few times a second and calls `replace` on Accept.

use serde::Serialize;

use crate::session::Edit;

mod keys;
#[cfg(target_os = "linux")]
mod linux;
#[cfg(target_os = "macos")]
mod macos;
#[cfg(target_os = "macos")]
pub use macos::{accessibility_trusted, prompt_accessibility};
#[cfg(windows)]
mod windows;

/// Screen rectangle in physical pixels. The macOS adapter converts from AX points per display
/// (points × that display's pixels per point), the way Tauri places windows there.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize)]
pub struct Rect {
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
}

impl Rect {
    pub fn right(&self) -> i32 {
        self.x + self.width
    }
    pub fn bottom(&self) -> i32 {
        self.y + self.height
    }
    /// The part of both rectangles, if they overlap.
    pub fn intersect(&self, other: Rect) -> Option<Rect> {
        let x = self.x.max(other.x);
        let y = self.y.max(other.y);
        let r = self.right().min(other.right());
        let b = self.bottom().min(other.bottom());
        (r > x && b > y).then(|| Rect { x, y, width: r - x, height: b - y })
    }
}

/// The app that owns a field, for the per-app off switch.
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize)]
pub struct AppInfo {
    /// Executable name, lower case (`notepad.exe`, `chrome.exe`); the bundle id on macOS.
    pub id: String,
    /// Product name for the settings list ("Microsoft Word"). Never the window title: that can
    /// name a document or a chat, and the list is saved to disk.
    pub title: String,
}

/// The focused editable text field, as read now.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct Field {
    /// Stays the same while focus stays in the same field.
    pub key: String,
    pub app: AppInfo,
    pub text: String,
    pub bounds: Rect,
    pub caret: Option<Rect>,
    /// Where the caret is in `text` (UTF-16 units), when the app says: long documents are
    /// checked around it.
    pub caret_offset: Option<usize>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum WriteMethod {
    /// The field's own "set value" (simple native fields). Windows only.
    #[cfg_attr(not(windows), allow(dead_code))]
    SetValue,
    /// The range was selected and the fix typed as Unicode keystrokes.
    Typed,
    /// The range was selected and the fix pasted from the clipboard (clipboard restored).
    Clipboard,
    #[cfg_attr(windows, allow(dead_code))]
    /// The adapter's native edit call (AT-SPI EditableText, AX selected text).
    Native,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum WriteError {
    /// The field is gone or another field has focus.
    FieldGone,
    /// The text changed since the check: nothing was written.
    TextChanged,
    /// The app does not let us write; nothing was written.
    Failed(String),
    /// The write failed after input went into the field, and the field now shows this text: not
    /// the text from before, not the expected one.
    Partial(String),
    /// Nothing was written: the edits at these indexes can't be made safely in this field (the
    /// words were not found where they should be, the app would not select them, or the change
    /// would write over a list bullet). Every edit was checked before any went in.
    Unwritable(Vec<usize>),
    /// The write could not be made whole, and the field was read again: it shows `now`, which is
    /// the text from before with exactly the edits at `applied` (indexes, each edit whole) made and
    /// the others not. Nothing else in the field changed.
    Partly { now: String, applied: Vec<usize> },
}

/// Said when a change was refused before anything was written ([WriteError::Unwritable]).
pub const UNWRITABLE: &str = "Yigly can't make this change here without risking your formatting, so nothing was changed.";

/// The error to report for a write that failed with `err`. When input was `sent` and the field
/// (read again: `now`) no longer shows `before`, it is [WriteError::Partial], so the caller keeps
/// a way back to `before` instead of acting as if nothing had changed.
pub fn after_failure(err: WriteError, sent: bool, before: &str, now: Option<String>) -> WriteError {
    match now {
        Some(now) if sent && !matches!(err, WriteError::Partial(_) | WriteError::Partly { .. }) && !same_text(&now, before) => WriteError::Partial(now),
        _ => err,
    }
}

/// The selection in the focused field (cheap read: no field text).
#[derive(Debug, Clone, PartialEq, Default)]
pub struct Selected {
    /// The selection's text, read up to one unit past [crate::selection::MAX_SELECTION] (longer
    /// than that means too long for the popup).
    pub text: String,
    /// Where it shows: one rectangle per visual line (physical pixels). Empty when it is scrolled
    /// out of view.
    pub rects: Vec<Rect>,
}

/// The selection with its place in the field's text, read together.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct SelectionAt {
    /// The field's text (the same part `focused_field` reads).
    pub text: String,
    /// UTF-16 [start, end) of the selection in `text`.
    pub start: usize,
    pub end: usize,
    pub rects: Vec<Rect>,
}

/// What the assistant needs from the OS. `focused_field` returns None when no editable text field
/// has focus, `Own` when focus is in Yigly's own windows, and `Blocked` when the focused field is a
/// password or other secret field (never read), `allow` refused the app or the app is on the
/// privacy deny-list. The adapter
/// asks `allow` (and checks [crate::privacy]) before it reads any text.
pub trait TextAccess {
    fn focused_field(&mut self, allow: &mut dyn FnMut(&AppInfo) -> bool) -> Focus;

    /// Makes `edits` (in order) in the field with key `key`, whose text must still be `before`.
    /// The text is read again first and nothing is written if it changed.
    fn replace(&mut self, key: &str, before: &str, edits: &[Edit], after: &str) -> Result<WriteMethod, WriteError>;

    /// Where each spot (id, UTF-16 [start, end) of `text`, the field's text now) shows on screen,
    /// in physical pixels: one rectangle per line it covers. Spots that can't be found are left
    /// out. For the underlines; an OS without it returns nothing (no underlines, cards still work).
    fn locate(&mut self, _key: &str, _text: &str, _spots: &[(u32, usize, usize)]) -> Vec<(u32, Vec<Rect>)> {
        vec![]
    }

    /// Selection assist: the non-empty selection in the field `key`, which must still have focus
    /// and must not have become a secret field (checked before the selection is asked for). None
    /// when there is none, or the app has no selection range to give (no Text Pattern): then there
    /// is no button. Never copies the selection to find it (that would overwrite the clipboard).
    fn selection(&mut self, _key: &str) -> Option<Selected> {
        None
    }

    /// The selection with its UTF-16 offsets in the field's text, read now (same checks as
    /// [TextAccess::selection]). None when the offsets can't be trusted.
    fn selection_at(&mut self, _key: &str) -> Option<SelectionAt> {
        None
    }

    /// The field's text read again now (same checks): a write re-checks the range on it.
    fn read(&mut self, _key: &str) -> Option<String> {
        None
    }

    /// The app's own undo (Ctrl+Z) for Yigly's last paste into the field `key`, which shows `now`;
    /// it must show `expected` after. [WriteError::Failed] when nothing changed (the caller then
    /// writes the old text back itself), [WriteError::Partial] when something else changed.
    fn undo_last(&mut self, _key: &str, _now: &str, _expected: &str) -> Result<WriteMethod, WriteError> {
        Err(WriteError::Failed("The app's undo is not available here.".into()))
    }
}

/// The mouse pointer's position on screen (physical pixels).
pub fn cursor_pos() -> Option<(i32, i32)> {
    #[cfg(windows)]
    {
        use ::windows::Win32::Foundation::POINT;
        use ::windows::Win32::UI::WindowsAndMessaging::GetCursorPos;
        let mut p = POINT::default();
        unsafe { GetCursorPos(&mut p) }.ok().map(|_| (p.x, p.y))
    }
    #[cfg(target_os = "macos")]
    {
        macos::cursor_pos()
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        None
    }
}

#[derive(Debug, Clone, PartialEq)]
pub enum Focus {
    Field(Field),
    /// A Yigly window (pill or card) has focus: keep the last field.
    Own,
    /// A field in an app Yigly must not read (deny-list, or switched off): its text was not read.
    Blocked,
    None,
}

/// Whether a field shows `a` when `b` was expected. Lenient about what apps change on their
/// own: line endings (`\r`, `\r\n`), trailing whitespace, and AutoCorrect's typographic quotes
/// (Word turns a typed `'` into `’`).
pub fn same_text(a: &str, b: &str) -> bool {
    fn norm(s: &str) -> String {
        s.replace("\r\n", "\n")
            .replace('\r', "\n")
            .replace(['\u{2018}', '\u{2019}', '\u{02BC}'], "'")
            .replace(['\u{201C}', '\u{201D}'], "\"")
            .replace('\u{00A0}', " ")
    }
    a == b || norm(a).trim_end() == norm(b).trim_end()
}

/// Whether the main mouse button is held down now (a window drag is still going on).
pub fn mouse_button_down() -> bool {
    #[cfg(windows)]
    {
        use ::windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON};
        (unsafe { GetAsyncKeyState(VK_LBUTTON.0 as i32) } as u16 & 0x8000) != 0
    }
    #[cfg(target_os = "macos")]
    {
        macos::mouse_button_down()
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        false
    }
}

/// Whether Escape is down now, or was pressed since the last call (a quick tap between two looks
/// still counts). Closes the selection popup, which never takes the keyboard. macOS can only say
/// "down now" (the popup watch looks every 20 ms, shorter than a tap).
pub fn escape_down() -> bool {
    #[cfg(windows)]
    {
        use ::windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_ESCAPE};
        (unsafe { GetAsyncKeyState(VK_ESCAPE.0 as i32) } as u16 & 0x8001) != 0
    }
    #[cfg(target_os = "macos")]
    {
        macos::escape_down()
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        false
    }
}

/// The window in front now (0: none or no implementation). Remembered before Yigly's own window
/// takes the keyboard for a text field, to give the keyboard back afterwards.
///
/// An opaque handle: the window's `HWND` on Windows; on macOS the pid of the frontmost app
/// (`NSWorkspace.frontmostApplication`), since macOS brings apps, not windows, to the front.
pub fn foreground_window() -> isize {
    #[cfg(windows)]
    {
        use ::windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow;
        unsafe { GetForegroundWindow() }.0 as isize
    }
    #[cfg(target_os = "macos")]
    {
        macos::frontmost_pid()
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        0
    }
}

/// Brings `previous` (from [foreground_window]) back to the front, but only while `own` is still
/// in front: when the user clicked into another window meanwhile, that one stays.
///
/// On macOS `previous` is an app's pid and "own" is Yigly's own process, whatever `own` says
/// (callers pass 0 there: a Tauri window has no pid of its own).
pub fn restore_foreground(previous: isize, own: isize) -> bool {
    #[cfg(windows)]
    {
        use ::windows::Win32::Foundation::HWND;
        use ::windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, SetForegroundWindow};
        if previous == 0 || own == 0 || unsafe { GetForegroundWindow() }.0 as isize != own {
            return false;
        }
        unsafe { SetForegroundWindow(HWND(previous as _)) }.as_bool()
    }
    #[cfg(target_os = "macos")]
    {
        let _ = own;
        macos::restore_front_app(previous)
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        let _ = (previous, own);
        false
    }
}

/// Puts `text` on the clipboard as an ordinary copy (the user's own "Copy"). False when the
/// clipboard could not be opened or the OS has no implementation yet.
pub fn copy_text(text: &str) -> bool {
    #[cfg(windows)]
    {
        windows::copy_text(text)
    }
    #[cfg(target_os = "macos")]
    {
        macos::copy_text(text)
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        let _ = text;
        false
    }
}

/// The adapter for this OS.
pub fn platform() -> Box<dyn TextAccess> {
    #[cfg(windows)]
    return Box::new(windows::UiaTextAccess::new());
    #[cfg(target_os = "macos")]
    return Box::new(macos::AxTextAccess::new());
    #[cfg(target_os = "linux")]
    return Box::new(linux::AtspiTextAccess::new());
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn line_endings_do_not_make_text_different() {
        assert!(same_text("a\r\nb", "a\nb"));
        assert!(same_text("a\rb\r", "a\nb"));
        assert!(!same_text("a b", "a\nb"));
    }

    #[test]
    fn a_failed_write_that_changed_the_field_is_partial() {
        let failed = || WriteError::Failed("The app changed the text differently than expected.".into());
        // Input went in and the field changed: the caller must keep a way back.
        assert_eq!(after_failure(failed(), true, "I has a apple", Some("I has an apple".into())), WriteError::Partial("I has an apple".into()));
        assert_eq!(after_failure(WriteError::FieldGone, true, "I has a apple", Some("I hhas a apple".into())), WriteError::Partial("I hhas a apple".into()));
        // The field still shows the text from before: nothing to undo.
        assert_eq!(after_failure(failed(), true, "I has a apple", Some("I has a apple\r\n".into())), failed());
        // Nothing was sent: whatever changed, the user did it.
        assert_eq!(after_failure(WriteError::TextChanged, false, "I has a apple", Some("I has a apple!".into())), WriteError::TextChanged);
        // The field can't be read again: as before.
        assert_eq!(after_failure(failed(), true, "I has a apple", None), failed());
    }

    #[test]
    fn autocorrected_quotes_do_not_make_text_different() {
        assert!(same_text("She doesn\u{2019}t \u{201C}know\u{201D}", "She doesn't \"know\""));
        assert!(!same_text("She doesnt", "She doesn't"));
    }
}
