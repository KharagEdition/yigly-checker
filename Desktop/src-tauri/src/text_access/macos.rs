//! macOS adapter (phase 2): AXUIElement. Not built yet.
//!
//! Plan: `AXUIElementCreateSystemWide` → `kAXFocusedUIElementAttribute`; skip `AXSecureTextField`;
//! text from `kAXValueAttribute`, caret from `kAXSelectedTextRangeAttribute`, position from
//! `kAXBoundsForRangeParameterizedAttribute`; write by setting `kAXSelectedTextRangeAttribute`
//! then `kAXSelectedTextAttribute`. Needs the Accessibility permission (prompt on first run).

use super::{AppInfo, Edit, Focus, TextAccess, WriteError, WriteMethod};

pub struct AxTextAccess;

impl AxTextAccess {
    pub fn new() -> Self {
        AxTextAccess
    }
}

impl TextAccess for AxTextAccess {
    fn focused_field(&mut self, _allow: &mut dyn FnMut(&AppInfo) -> bool) -> Focus {
        Focus::None
    }

    fn replace(&mut self, _key: &str, _before: &str, _edits: &[Edit], _after: &str) -> Result<WriteMethod, WriteError> {
        Err(WriteError::Failed("macOS support is not built yet".into()))
    }
}
