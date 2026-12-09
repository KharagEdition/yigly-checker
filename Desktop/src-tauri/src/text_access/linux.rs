//! Linux adapter (phase 3): AT-SPI2 over D-Bus. Not built yet.
//!
//! Plan: listen for `object:state-changed:focused`; skip role `PASSWORD_TEXT`; `Text.GetText` and
//! `Text.CaretOffset`, position from `Text.GetRangeExtents`; write with `EditableText.DeleteText`
//! + `InsertText`. X11 first; on Wayland the pill falls back to a fixed corner.

use super::{AppInfo, Edit, Focus, TextAccess, WriteError, WriteMethod};

pub struct AtspiTextAccess;

impl AtspiTextAccess {
    pub fn new() -> Self {
        AtspiTextAccess
    }
}

impl TextAccess for AtspiTextAccess {
    fn focused_field(&mut self, _allow: &mut dyn FnMut(&AppInfo) -> bool) -> Focus {
        Focus::None
    }

    fn replace(&mut self, _key: &str, _before: &str, _edits: &[Edit], _after: &str) -> Result<WriteMethod, WriteError> {
        Err(WriteError::Failed("Linux support is not built yet".into()))
    }
}
