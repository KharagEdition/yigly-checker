//! Windows adapter: UI Automation.
//!
//! Reads the focused element's text through `TextPattern` (or `ValuePattern`), the caret through
//! `TextPattern2`, and writes fixes back in order of preference:
//!  1. `ValuePattern.SetValue` for simple native edit boxes (Win32 / WinForms / WPF),
//!  2. select the range (`TextRange.Select`) and type the fix as Unicode keystrokes (`SendInput`),
//!     which editors in browsers and Electron apps see as real typing,
//!  3. select the range and paste the fix from the clipboard (the clipboard is put back after).
//! The text is read again before writing (nothing is written if it changed) and after.

use std::ffi::c_void;
use std::thread::sleep;
use std::time::Duration;

use uiautomation::patterns::{UITextPattern, UITextRange, UIValuePattern};
use uiautomation::types::{ControlType, TextPatternRangeEndpoint, TextUnit};
use uiautomation::{UIAutomation, UIElement};
use windows::core::{PCWSTR, PWSTR};
use windows::Win32::Foundation::{CloseHandle, HANDLE, HWND};
use windows::Win32::System::DataExchange::{CloseClipboard, EmptyClipboard, GetClipboardData, OpenClipboard, SetClipboardData};
use windows::Win32::Storage::FileSystem::{GetFileVersionInfoSizeW, GetFileVersionInfoW, VerQueryValueW};
use windows::Win32::System::Memory::{GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE};
use windows::Win32::System::Ole::{SafeArrayAccessData, SafeArrayDestroy, SafeArrayGetLBound, SafeArrayGetUBound, SafeArrayUnaccessData};
use windows::Win32::System::Threading::{OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION};
use windows::Win32::UI::Accessibility::IUIAutomationTextRange;
use windows::Win32::UI::Input::KeyboardAndMouse::{
    SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP, KEYEVENTF_UNICODE, VIRTUAL_KEY, VK_CONTROL, VK_DELETE, VK_V,
};
use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowRect, GetWindowThreadProcessId, SetForegroundWindow};

use super::{same_text, AppInfo, Edit, Field, Focus, Rect, TextAccess, WriteError, WriteMethod};
use crate::issue::{from_utf16, utf16};

/// Longest text read from a field (UTF-16 units). Longer documents are checked up to here.
const MAX_CHARS: i32 = 20_000;
const CF_UNICODETEXT: u32 = 13;
/// Reads (50 ms apart) after writing until the field shows the expected text.
const VERIFY_TRIES: u32 = 40;

/// Frameworks whose edit boxes take `ValuePattern.SetValue` without losing anything.
const NATIVE_FRAMEWORKS: [&str; 3] = ["Win32", "WinForm", "WPF"];

pub struct UiaTextAccess {
    uia: Option<UIAutomation>,
    own_pid: u32,
    current: Option<Current>,
}

struct Current {
    key: String,
    element: UIElement,
    hwnd: HWND,
}

impl UiaTextAccess {
    pub fn new() -> Self {
        let uia = UIAutomation::new().map_err(|e| log::error!("UI Automation unavailable: {e}")).ok();
        UiaTextAccess { uia, own_pid: std::process::id(), current: None }
    }
}

fn window_pid(hwnd: HWND) -> u32 {
    let mut pid = 0u32;
    unsafe { GetWindowThreadProcessId(hwnd, Some(&mut pid)) };
    pid
}

/// Full path of the process's executable.
fn exe_path(pid: u32) -> Option<String> {
    unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut buf = [0u16; 1024];
        let mut len = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(handle, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &mut len).is_ok();
        let _ = CloseHandle(handle);
        ok.then(|| from_utf16(&buf[..len as usize]))
    }
}

/// The executable's `FileDescription` ("Microsoft Word", "Slack"), from its version resource.
fn product_name(path: &str) -> Option<String> {
    unsafe {
        let wide: Vec<u16> = path.encode_utf16().chain(std::iter::once(0)).collect();
        let size = GetFileVersionInfoSizeW(PCWSTR(wide.as_ptr()), None);
        if size == 0 {
            return None;
        }
        let mut data = vec![0u8; size as usize];
        GetFileVersionInfoW(PCWSTR(wide.as_ptr()), None, size, data.as_mut_ptr() as *mut c_void).ok()?;
        // The first language/codepage pair in the translation table.
        let mut p: *mut c_void = std::ptr::null_mut();
        let mut n = 0u32;
        let table: Vec<u16> = r"\VarFileInfo\Translation".encode_utf16().chain(std::iter::once(0)).collect();
        if !VerQueryValueW(data.as_ptr() as *const c_void, PCWSTR(table.as_ptr()), &mut p, &mut n).as_bool() || n < 4 {
            return None;
        }
        let words = std::slice::from_raw_parts(p as *const u16, 2);
        let key = format!(r"\StringFileInfo\{:04x}{:04x}\FileDescription", words[0], words[1]);
        let key: Vec<u16> = key.encode_utf16().chain(std::iter::once(0)).collect();
        if !VerQueryValueW(data.as_ptr() as *const c_void, PCWSTR(key.as_ptr()), &mut p, &mut n).as_bool() || n == 0 {
            return None;
        }
        let units = std::slice::from_raw_parts(p as *const u16, n as usize);
        let s = from_utf16(units).trim_end_matches('\0').trim().to_string();
        (!s.is_empty()).then_some(s)
    }
}

/// Executable name (lower case) for the per-app switch, and the product name for its list.
fn app_info(pid: u32) -> AppInfo {
    let Some(path) = exe_path(pid) else { return AppInfo::default() };
    let id = path.rsplit(['\\', '/']).next().unwrap_or_default().to_lowercase();
    // Store apps (Notepad) carry no description: "notepad.exe" → "Notepad".
    let title = product_name(&path).unwrap_or_else(|| {
        let stem = id.trim_end_matches(".exe");
        let mut c = stem.chars();
        c.next().map(|f| f.to_uppercase().collect::<String>() + c.as_str()).unwrap_or_default()
    });
    AppInfo { id, title }
}

fn to_rect(r: &uiautomation::types::Rect) -> Rect {
    Rect { x: r.get_left(), y: r.get_top(), width: r.get_width(), height: r.get_height() }
}

/// `IUIAutomationTextRange::GetBoundingRectangles`: one rectangle per line of the range.
fn range_rects(range: &IUIAutomationTextRange) -> Vec<Rect> {
    unsafe {
        let Ok(psa) = range.GetBoundingRectangles() else { return vec![] };
        if psa.is_null() {
            return vec![];
        }
        let mut out = vec![];
        if let (Ok(lo), Ok(hi)) = (SafeArrayGetLBound(psa, 1), SafeArrayGetUBound(psa, 1)) {
            let mut data: *mut c_void = std::ptr::null_mut();
            if hi >= lo && SafeArrayAccessData(psa, &mut data).is_ok() {
                let values = std::slice::from_raw_parts(data as *const f64, (hi - lo + 1) as usize);
                for r in values.chunks_exact(4) {
                    out.push(Rect { x: r[0] as i32, y: r[1] as i32, width: r[2] as i32, height: r[3] as i32 });
                }
                let _ = SafeArrayUnaccessData(psa);
            }
        }
        let _ = SafeArrayDestroy(psa);
        out
    }
}

/// Where the caret is: the (collapsed) selection, which every TextPattern app reports; the
/// TextPattern2 caret range only as a fallback (Notepad answers it with the document's end).
fn caret_range(text: &UITextPattern) -> Option<UITextRange> {
    if let Some(sel) = text.get_selection().ok().and_then(|ranges| ranges.into_iter().next()) {
        return Some(sel);
    }
    text.get_caret_range().ok().map(|(_, caret)| caret)
}

fn caret_rect(text: &UITextPattern) -> Option<Rect> {
    let caret = caret_range(text)?;
    let raw: &IUIAutomationTextRange = caret.as_ref();
    if let Some(r) = range_rects(raw).into_iter().next() {
        return Some(r);
    }
    // A collapsed range has no rectangle in some apps: take the character after it.
    let wide = unsafe { raw.Clone().ok()? };
    let wide = UITextRange::from(wide);
    wide.move_endpoint_by_unit(TextPatternRangeEndpoint::End, TextUnit::Character, 1).ok()?;
    range_rects(wide.as_ref()).into_iter().next().map(|r| Rect { width: 1, ..r })
}

/// The caret's position in the document, in UTF-16 units: the length of the text before it.
fn caret_offset(text: &UITextPattern) -> Option<usize> {
    let caret = caret_range(text)?;
    let doc = text.get_document_range().ok()?;
    let raw: &IUIAutomationTextRange = doc.as_ref();
    let before = UITextRange::from(unsafe { raw.Clone().ok()? });
    before.move_endpoint_by_range(TextPatternRangeEndpoint::End, &caret, TextPatternRangeEndpoint::Start).ok()?;
    Some(before.get_text(MAX_CHARS).ok()?.encode_utf16().count())
}

/// Whether the focused element is a field the user writes in (not a page, label or password).
fn is_editable(el: &UIElement) -> bool {
    if el.is_password().unwrap_or(true) || !el.is_enabled().unwrap_or(false) {
        return false;
    }
    if let Ok(value) = el.get_pattern::<UIValuePattern>() {
        // Browsers expose pages and read-only text as read-only values.
        return !value.is_readonly().unwrap_or(true);
    }
    let Ok(text) = el.get_pattern::<UITextPattern>() else { return false };
    // Rich editors in browsers and Electron apps (contenteditable) show as groups or custom elements.
    let kind = el.get_control_type().ok();
    if !matches!(
        kind,
        Some(ControlType::Edit) | Some(ControlType::Document) | Some(ControlType::Group) | Some(ControlType::Custom) | Some(ControlType::Pane)
    ) {
        return false;
    }
    // Without a value, only a live caret says the text can be typed in.
    text.get_caret_range().map(|(active, _)| active).unwrap_or(true)
}

/// Typed keys are handled asynchronously: reads until the field shows `expected` (or gives up).
fn wait_for_text(el: &UIElement, expected: &str) -> bool {
    for _ in 0..VERIFY_TRIES {
        if same_text(&read_text(el).unwrap_or_default(), expected) {
            return true;
        }
        sleep(Duration::from_millis(50));
    }
    false
}

fn read_text(el: &UIElement) -> Option<String> {
    if let Ok(text) = el.get_pattern::<UITextPattern>() {
        if let Ok(t) = text.get_document_range().and_then(|r| r.get_text(MAX_CHARS)) {
            return Some(t);
        }
    }
    el.get_pattern::<UIValuePattern>().and_then(|v| v.get_value()).ok()
}

fn key_input(vk: VIRTUAL_KEY, scan: u16, flags: windows::Win32::UI::Input::KeyboardAndMouse::KEYBD_EVENT_FLAGS) -> INPUT {
    INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: vk, wScan: scan, dwFlags: flags, time: 0, dwExtraInfo: 0 } },
    }
}

fn send(inputs: &[INPUT]) -> bool {
    let sent = unsafe { SendInput(inputs, std::mem::size_of::<INPUT>() as i32) };
    sent as usize == inputs.len()
}

/// Types `text` as Unicode keystrokes into the focused control (replacing the selection).
fn type_text(text: &str) -> bool {
    if text.is_empty() {
        return send(&[key_input(VK_DELETE, 0, Default::default()), key_input(VK_DELETE, 0, KEYEVENTF_KEYUP)]);
    }
    let mut inputs = Vec::new();
    for unit in text.encode_utf16() {
        inputs.push(key_input(VIRTUAL_KEY(0), unit, KEYEVENTF_UNICODE));
        inputs.push(key_input(VIRTUAL_KEY(0), unit, KEYEVENTF_UNICODE | KEYEVENTF_KEYUP));
    }
    send(&inputs)
}

fn clipboard_text() -> Option<String> {
    unsafe {
        let h = GetClipboardData(CF_UNICODETEXT).ok()?;
        let hg = windows::Win32::Foundation::HGLOBAL(h.0);
        let p = GlobalLock(hg) as *const u16;
        if p.is_null() {
            return None;
        }
        let mut len = 0;
        while *p.add(len) != 0 {
            len += 1;
        }
        let s = from_utf16(std::slice::from_raw_parts(p, len));
        let _ = GlobalUnlock(hg);
        Some(s)
    }
}

fn set_clipboard(text: &str) -> bool {
    unsafe {
        let units: Vec<u16> = text.encode_utf16().chain(std::iter::once(0)).collect();
        let Ok(hg) = GlobalAlloc(GMEM_MOVEABLE, units.len() * 2) else { return false };
        let p = GlobalLock(hg) as *mut u16;
        if p.is_null() {
            return false;
        }
        std::ptr::copy_nonoverlapping(units.as_ptr(), p, units.len());
        let _ = GlobalUnlock(hg);
        EmptyClipboard().is_ok() && SetClipboardData(CF_UNICODETEXT, Some(HANDLE(hg.0))).is_ok()
    }
}

/// Pastes `text` over the selection and puts the user's clipboard back.
fn paste_text(text: &str) -> bool {
    unsafe {
        if OpenClipboard(None).is_err() {
            return false;
        }
        let saved = clipboard_text();
        let ok = set_clipboard(text);
        let _ = CloseClipboard();
        if !ok {
            return false;
        }
        let sent = send(&[
            key_input(VK_CONTROL, 0, Default::default()),
            key_input(VK_V, 0, Default::default()),
            key_input(VK_V, 0, KEYEVENTF_KEYUP),
            key_input(VK_CONTROL, 0, KEYEVENTF_KEYUP),
        ]);
        sleep(Duration::from_millis(250));
        if let Some(saved) = saved {
            if OpenClipboard(None).is_ok() {
                set_clipboard(&saved);
                let _ = CloseClipboard();
            }
        }
        sent
    }
}

/// An edit whose `original` is not empty, so it can be found in the field: a pure insertion takes
/// the character before (or after) it along.
fn findable(text: &[u16], e: &Edit) -> Edit {
    if !e.original.is_empty() {
        return e.clone();
    }
    if e.start > 0 {
        let mut s = e.start - 1;
        if s > 0 && (0xDC00..0xE000).contains(&text[s]) {
            s -= 1;
        }
        let before = from_utf16(&text[s..e.start]);
        Edit { start: s, end: e.end, original: before.clone(), replacement: before + &e.replacement }
    } else if e.end < text.len() {
        let mut end = e.end + 1;
        if end < text.len() && (0xDC00..0xE000).contains(&text[end]) {
            end += 1;
        }
        let after = from_utf16(&text[e.end..end]);
        Edit { start: e.start, end, original: after.clone(), replacement: e.replacement.clone() + &after }
    } else {
        e.clone()
    }
}

/// How many times `needle` starts before `at` in `hay` (overlapping), so the same occurrence can
/// be found with `FindText` whatever unit the app counts characters in.
fn occurrences_before(hay: &[u16], needle: &[u16], at: usize) -> usize {
    if needle.is_empty() {
        return 0;
    }
    (0..at.min(hay.len().saturating_sub(needle.len() - 1))).filter(|&i| hay[i..].starts_with(needle)).count()
}

/// The `n`-th (from 0) occurrence of `needle` in the document.
fn find_nth(doc: &UITextRange, needle: &str, n: usize) -> Option<UITextRange> {
    let raw: &IUIAutomationTextRange = doc.as_ref();
    let search = UITextRange::from(unsafe { raw.Clone().ok()? });
    let mut seen = 0;
    loop {
        let found = search.find_text(needle, false, false).ok()?;
        if seen == n {
            return Some(found);
        }
        seen += 1;
        search.move_endpoint_by_range(TextPatternRangeEndpoint::Start, &found, TextPatternRangeEndpoint::Start).ok()?;
        if search.move_endpoint_by_unit(TextPatternRangeEndpoint::Start, TextUnit::Character, 1).ok()? == 0 {
            return None;
        }
    }
}

impl UiaTextAccess {
    fn focus_target(&self, cur: &Current) {
        unsafe {
            if GetForegroundWindow() != cur.hwnd {
                let _ = SetForegroundWindow(cur.hwnd);
            }
        }
        let _ = cur.element.set_focus();
        sleep(Duration::from_millis(60));
    }

    fn select_and_write(&self, cur: &Current, before: &str, edits: &[Edit]) -> Result<WriteMethod, WriteError> {
        let pattern = cur.element.get_pattern::<UITextPattern>().map_err(|_| WriteError::Failed("This field can't be edited by Yigly.".into()))?;
        let mut method = WriteMethod::Typed;
        let mut working = utf16(before);
        self.focus_target(cur);
        for edit in edits {
            let e = findable(&working, edit);
            let original = utf16(&e.original);
            if e.end > working.len() || working[e.start..e.end] != *original {
                return Err(WriteError::TextChanged);
            }
            let n = occurrences_before(&working, &original, e.start);
            let doc = pattern.get_document_range().map_err(|e| WriteError::Failed(e.to_string()))?;
            let range = find_nth(&doc, &e.original, n).ok_or_else(|| WriteError::Failed("Couldn't find the words to fix.".into()))?;
            if !same_text(&range.get_text(-1).unwrap_or_default(), &e.original) {
                return Err(WriteError::Failed("Couldn't find the words to fix.".into()));
            }
            range.select().map_err(|err| WriteError::Failed(err.to_string()))?;
            sleep(Duration::from_millis(30));
            // Enter in a chat box would send the message: line breaks go in by paste.
            let multiline = e.replacement.contains(['\n', '\r']);
            let ok = if multiline { false } else { type_text(&e.replacement) };
            if !ok {
                if !paste_text(&e.replacement) {
                    return Err(WriteError::Failed("The app didn't accept the change.".into()));
                }
                method = WriteMethod::Clipboard;
            }
            let mut next = working[..e.start].to_vec();
            next.extend(utf16(&e.replacement));
            next.extend_from_slice(&working[e.end..]);
            working = next;
            // Keystrokes are queued: selecting the next range before they land would type into it.
            if !wait_for_text(&cur.element, &from_utf16(&working)) {
                return Err(WriteError::Failed("The app changed the text differently than expected.".into()));
            }
        }
        Ok(method)
    }
}

impl TextAccess for UiaTextAccess {
    fn focused_field(&mut self) -> Focus {
        let Some(uia) = &self.uia else { return Focus::None };
        let hwnd = unsafe { GetForegroundWindow() };
        if hwnd.0.is_null() {
            return Focus::None;
        }
        let pid = window_pid(hwnd);
        if pid == self.own_pid {
            return Focus::Own;
        }
        let Ok(el) = uia.get_focused_element() else { return Focus::None };
        if el.get_process_id().ok() == Some(self.own_pid) {
            return Focus::Own;
        }
        if !is_editable(&el) {
            self.current = None;
            return Focus::None;
        }
        let Some(text) = read_text(&el) else { return Focus::None };
        let runtime = el.get_runtime_id().unwrap_or_default();
        let key = format!("{:?}:{}", hwnd.0, runtime.iter().map(|n| n.to_string()).collect::<Vec<_>>().join("."));
        // A field taller than its window (a long page) is cut to the part that shows.
        let mut bounds = el.get_bounding_rectangle().map(|r| to_rect(&r)).unwrap_or_default();
        let mut win = windows::Win32::Foundation::RECT::default();
        if unsafe { GetWindowRect(hwnd, &mut win) }.is_ok() {
            let window = Rect { x: win.left, y: win.top, width: win.right - win.left, height: win.bottom - win.top };
            bounds = bounds.intersect(window).unwrap_or(bounds);
        }
        let pattern = el.get_pattern::<UITextPattern>().ok();
        let caret = pattern.as_ref().and_then(caret_rect);
        let caret_offset = pattern.as_ref().and_then(caret_offset);
        let app = app_info(pid);
        self.current = Some(Current { key: key.clone(), element: el, hwnd });
        Focus::Field(Field { key, app, text, bounds, caret, caret_offset })
    }

    fn replace(&mut self, key: &str, before: &str, edits: &[Edit], after: &str) -> Result<WriteMethod, WriteError> {
        let Some(cur) = self.current.as_ref().filter(|c| c.key == key) else { return Err(WriteError::FieldGone) };
        let now = read_text(&cur.element).ok_or(WriteError::FieldGone)?;
        if !same_text(&now, before) {
            return Err(WriteError::TextChanged);
        }
        let framework = cur.element.get_framework_id().unwrap_or_default();
        let simple = NATIVE_FRAMEWORKS.contains(&framework.as_str()) && cur.element.get_control_type().ok() == Some(ControlType::Edit);
        let mut method = None;
        if simple {
            if let Ok(value) = cur.element.get_pattern::<UIValuePattern>() {
                if !value.is_readonly().unwrap_or(true) && value.set_value(after).is_ok() {
                    method = Some(WriteMethod::SetValue);
                }
            }
        }
        let method = match method {
            Some(m) => m,
            None => self.select_and_write(cur, before, edits)?,
        };
        if wait_for_text(&cur.element, after) {
            return Ok(method);
        }
        log::warn!("write-back via {method:?} did not give the expected text");
        Err(WriteError::Failed("The app changed the text differently than expected.".into()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn counts_earlier_occurrences() {
        let t = utf16("teh cat teh dog teh");
        let n = utf16("teh");
        assert_eq!(occurrences_before(&t, &n, 0), 0);
        assert_eq!(occurrences_before(&t, &n, 8), 1);
        assert_eq!(occurrences_before(&t, &n, 16), 2);
    }

    #[test]
    fn insertion_takes_a_neighbour_along() {
        let t = utf16("dont");
        let e = findable(&t, &Edit { start: 3, end: 3, original: String::new(), replacement: "'".into() });
        assert_eq!(e, Edit { start: 2, end: 3, original: "n".into(), replacement: "n'".into() });
        let e = findable(&t, &Edit { start: 0, end: 0, original: String::new(), replacement: "I ".into() });
        assert_eq!(e, Edit { start: 0, end: 1, original: "d".into(), replacement: "I d".into() });
    }
}
