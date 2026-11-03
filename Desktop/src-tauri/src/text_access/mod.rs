//! Reading and writing the focused text field of any app, through the OS accessibility API.
//! This is the only part of Yigly Desktop that differs per OS (docs/desktop/DESKTOP-DESIGN.md).
//!
//! An adapter is created and used on one thread (COM on Windows is apartment-bound); the
//! assistant polls `focused_field` a few times a second and calls `replace` on Accept.

use serde::Serialize;

use crate::session::Edit;

#[cfg(target_os = "linux")]
mod linux;
#[cfg(target_os = "macos")]
mod macos;
#[cfg(windows)]
mod windows;

/// Screen rectangle in physical pixels.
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
    /// Window title, for the settings list.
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
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum WriteMethod {
    /// The field's own "set value" (simple native fields).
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
    /// The app does not let us write; nothing (or not all) was written.
    Failed(String),
}

/// What the assistant needs from the OS. `focused_field` returns None when no editable text field
/// has focus, when it is a password field, or when focus is in Yigly's own windows (`Own`).
pub trait TextAccess {
    fn focused_field(&mut self) -> Focus;

    /// Makes `edits` (in order) in the field with key `key`, whose text must still be `before`.
    /// The text is read again first and nothing is written if it changed.
    fn replace(&mut self, key: &str, before: &str, edits: &[Edit], after: &str) -> Result<WriteMethod, WriteError>;
}

#[derive(Debug, Clone, PartialEq)]
pub enum Focus {
    Field(Field),
    /// A Yigly window (pill or card) has focus: keep the last field.
    Own,
    None,
}

/// Line endings as the session sees them: UIA fields often use `\r` or `\r\n`.
pub fn same_text(a: &str, b: &str) -> bool {
    fn norm(s: &str) -> String {
        s.replace("\r\n", "\n").replace('\r', "\n")
    }
    a == b || norm(a).trim_end() == norm(b).trim_end()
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
}
