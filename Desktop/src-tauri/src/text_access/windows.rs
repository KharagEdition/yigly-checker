//! Windows adapter: UI Automation.
//!
//! Reads the focused element's text through `TextPattern` (or `ValuePattern`), the caret through
//! `TextPattern2`, and writes fixes back in order of preference:
//!  1. `ValuePattern.SetValue` for simple native edit boxes (Win32 / WinForms / WPF),
//!  2. select the range (`TextRange.Select`) and type the fix as Unicode keystrokes (`SendInput`),
//!     which editors in browsers and Electron apps see as real typing,
//!  3. select the range and paste the fix from the clipboard (the clipboard is put back after).
//!
//! The text is read again before writing (nothing is written if it changed) and after.
//! Before any simulated key or paste, the target window must be in front and the target element
//! focused, or nothing is sent. A field longer than [MAX_CHARS] is never written whole.
//! Apps on the privacy deny-list, bank or payment pages and secret fields are not read at all.

use std::ffi::c_void;
use std::thread::sleep;
use std::time::Duration;

use uiautomation::patterns::{UILegacyIAccessiblePattern, UITextPattern, UITextRange, UIValuePattern};
use uiautomation::types::{ControlType, TextPatternRangeEndpoint, TextUnit};
use uiautomation::{UIAutomation, UIElement};
use windows::core::{PCWSTR, PWSTR};
use windows::Win32::Foundation::{CloseHandle, HANDLE, HWND};
use windows::Win32::System::DataExchange::{
    CloseClipboard, EmptyClipboard, EnumClipboardFormats, GetClipboardData, OpenClipboard, RegisterClipboardFormatW, SetClipboardData,
};
use windows::Win32::Storage::FileSystem::{GetFileVersionInfoSizeW, GetFileVersionInfoW, VerQueryValueW};
use windows::Win32::System::Memory::{GlobalAlloc, GlobalLock, GlobalSize, GlobalUnlock, GMEM_MOVEABLE};
use windows::Win32::System::Ole::{SafeArrayAccessData, SafeArrayDestroy, SafeArrayGetLBound, SafeArrayGetUBound, SafeArrayUnaccessData};
use windows::Win32::System::Threading::{OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION};
use windows::Win32::UI::Accessibility::IUIAutomationTextRange;
use windows::Win32::UI::Input::KeyboardAndMouse::{
    SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP, KEYEVENTF_UNICODE, VIRTUAL_KEY, VK_CONTROL, VK_DELETE, VK_V, VK_Z,
};
use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowRect, GetWindowTextW, GetWindowThreadProcessId, SetForegroundWindow};

use super::{same_text, AppInfo, Edit, Field, Focus, Rect, SelectionAt, Selected, TextAccess, WriteError, WriteMethod};
use crate::issue::{from_utf16, is_hidden_char, utf16};
use crate::privacy;

/// Longest text read from a field (UTF-16 units). Longer documents are checked up to here.
const MAX_CHARS: i32 = 20_000;
const CF_UNICODETEXT: u32 = 13;
/// Most clipboard data (bytes) kept to put back after a paste; above it only the text is kept.
const MAX_CLIPBOARD_BYTES: usize = 32 * 1024 * 1024;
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
    runtime_id: Vec<i32>,
    /// The field holds more than [MAX_CHARS]: only part of it was read.
    truncated: bool,
    /// The part read starts this many characters (as the app counts them) into the document:
    /// a long document is read around the caret (see [window_start]). None: from the start.
    window: Option<i32>,
    /// Fixes go in by paste, never typed (see [PASTE_APPS]).
    paste_only: bool,
}

/// Apps where typed keys don't come out as typed. Windows 11 Notepad drops or mixes up typed
/// Unicode keys ("going to the" became "going    he" even with the keys 6 ms apart). Word runs
/// AutoCorrect on them: retyping the neighbouring words a fix takes along ("i has a" for "has")
/// turned "i" into "I" outside the fix. Fixes go in there by (private) paste.
const PASTE_APPS: &[&str] = &["notepad.exe", "winword.exe"];

impl UiaTextAccess {
    pub fn new() -> Self {
        let uia = UIAutomation::new().map_err(|e| log::error!("UI Automation unavailable: {e}")).ok();
        UiaTextAccess { uia, own_pid: std::process::id(), current: None }
    }
}

/// The process whose app rules apply: the focused element's own process. A window can host a
/// field from another process (UWP apps inside ApplicationFrameHost, embedded browser views), and
/// the deny-list and per-app switch must judge the app that owns the text.
fn target_pid(element_pid: Option<u32>, window_pid: u32) -> u32 {
    element_pid.filter(|&p| p != 0).unwrap_or(window_pid)
}

/// Where to start reading a long document whose caret is `caret` characters in: from the start
/// while the caret is in the first three quarters of [MAX_CHARS]; else half a read before the
/// caret, on a [MAX_CHARS] / 4 grid so the part read stays the same while the caret moves a little
/// (a moving start would look like the whole text changing).
fn window_start(caret: i32) -> i32 {
    let max = MAX_CHARS;
    if caret < max / 4 * 3 {
        return 0;
    }
    let step = max / 4;
    ((caret - max / 2) / step).max(0) * step
}

fn window_pid(hwnd: HWND) -> u32 {
    let mut pid = 0u32;
    unsafe { GetWindowThreadProcessId(hwnd, Some(&mut pid)) };
    pid
}

/// The window's title, only to recognise bank and payment pages; never kept.
fn window_title(hwnd: HWND) -> String {
    let mut buf = [0u16; 512];
    let n = unsafe { GetWindowTextW(hwnd, &mut buf) };
    from_utf16(&buf[..n.max(0) as usize])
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

/// The document from `window` characters in (the whole document for None or 0).
fn doc_from(text: &UITextPattern, window: Option<i32>) -> Option<UITextRange> {
    let doc = text.get_document_range().ok()?;
    match window {
        Some(w) if w > 0 => {
            (doc.move_endpoint_by_unit(TextPatternRangeEndpoint::Start, TextUnit::Character, w).ok()? == w).then_some(doc)
        }
        _ => Some(doc),
    }
}

/// How many characters (as the app counts them) come before the caret.
fn caret_chars(text: &UITextPattern) -> Option<i32> {
    let caret = caret_range(text)?;
    let before = text.get_document_range().ok()?;
    before.move_endpoint_by_range(TextPatternRangeEndpoint::End, &caret, TextPatternRangeEndpoint::Start).ok()?;
    // Moving the end back to the start counts the characters in between.
    let moved = before.move_endpoint_by_unit(TextPatternRangeEndpoint::End, TextUnit::Character, -i32::MAX).ok()?;
    Some(-moved)
}

/// [MAX_CHARS] of the document from `window` characters in, and the caret's place in that part
/// (UTF-16 units), for a caret past the first [MAX_CHARS] of a long document.
fn read_window(text: &UITextPattern, window: i32) -> Option<(String, Option<usize>)> {
    let part = doc_from(text, Some(window))?;
    let read = part.get_text(MAX_CHARS + 1).ok()?;
    let caret = caret_range(text).and_then(|caret| {
        let before = doc_from(text, Some(window))?;
        before.move_endpoint_by_range(TextPatternRangeEndpoint::End, &caret, TextPatternRangeEndpoint::Start).ok()?;
        Some(before.get_text(MAX_CHARS).ok()?.encode_utf16().count())
    });
    Some((clip(&utf16(&read)).0, caret))
}

/// The field's text as it was read for the session: from the start, or from `window` on.
fn read_part(el: &UIElement, window: Option<i32>) -> Option<(String, bool)> {
    match window {
        Some(w) if w > 0 => {
            let text = el.get_pattern::<UITextPattern>().ok()?;
            read_window(&text, w).map(|(t, _)| (t, true))
        }
        _ => read_text(el),
    }
}

/// A password field, or one named like a card number, PIN or one-time code. Never read.
fn is_secret(el: &UIElement) -> bool {
    el.is_password().unwrap_or(false) || privacy::is_sensitive_field(&el.get_name().unwrap_or_default(), &el.get_automation_id().unwrap_or_default())
}

/// Whether the focused element is a field the user writes in (not a page, label, password or
/// other secret field).
fn is_editable(el: &UIElement) -> bool {
    if el.is_password().unwrap_or(true) || !el.is_enabled().unwrap_or(false) {
        return false;
    }
    if privacy::is_sensitive_field(&el.get_name().unwrap_or_default(), &el.get_automation_id().unwrap_or_default()) {
        return false;
    }
    if let Ok(value) = el.get_pattern::<UIValuePattern>() {
        // Browsers expose pages and read-only text as read-only values.
        return !value.is_readonly().unwrap_or(true);
    }
    let Ok(text) = el.get_pattern::<UITextPattern>() else { return false };
    // Chrome's rich editors (contenteditable) have no TextPattern2 caret: the focused element's
    // MSAA state says whether it is a live editor (focusable, focused, not read-only).
    let caret = text.get_caret_range().ok().map(|(active, _)| active).or_else(|| {
        let state = el.get_pattern::<UILegacyIAccessiblePattern>().ok()?.get_state().ok()?;
        Some(msaa_editable(state))
    });
    editable_without_value(el.get_control_type().ok(), caret)
}

const STATE_SYSTEM_READONLY: u32 = 0x40;
const STATE_SYSTEM_FOCUSED: u32 = 0x4;
const STATE_SYSTEM_FOCUSABLE: u32 = 0x100000;

/// An MSAA state that means "a text editor with the keyboard focus".
fn msaa_editable(state: u32) -> bool {
    state & STATE_SYSTEM_READONLY == 0 && state & STATE_SYSTEM_FOCUSED != 0 && state & STATE_SYSTEM_FOCUSABLE != 0
}

/// A text element without a value: rich editors in browsers and Electron apps (contenteditable)
/// show as groups or custom elements. Only a live caret says the text can be typed in; when the
/// app does not say, only an `Edit` counts (fail closed: a reading pane is not read).
fn editable_without_value(kind: Option<ControlType>, caret_active: Option<bool>) -> bool {
    if !matches!(
        kind,
        Some(ControlType::Edit) | Some(ControlType::Document) | Some(ControlType::Group) | Some(ControlType::Custom) | Some(ControlType::Pane)
    ) {
        return false;
    }
    caret_active.unwrap_or(kind == Some(ControlType::Edit))
}

/// May simulated input go out now: the target window is in front and the target element has focus.
fn write_allowed(target_in_front: bool, focused: Option<&[i32]>, target: &[i32]) -> bool {
    target_in_front && !target.is_empty() && focused == Some(target)
}

/// Cuts a read to [MAX_CHARS] units (never inside a surrogate pair); true when something was cut.
fn clip(units: &[u16]) -> (String, bool) {
    let max = MAX_CHARS as usize;
    if units.len() <= max {
        return (from_utf16(units), false);
    }
    let mut end = max;
    if (0xD800..0xDC00).contains(&units[end - 1]) {
        end -= 1;
    }
    (from_utf16(&units[..end]), true)
}

/// Whether a field shows `expected`. When the read was cut at [MAX_CHARS], both are the start of
/// the same document, so only their common length is compared.
fn shows_expected(read: &str, truncated: bool, expected: &str) -> bool {
    if !truncated {
        return same_text(read, expected);
    }
    let (r, e) = (utf16(read), utf16(expected));
    let n = r.len().min(e.len());
    same_text(&from_utf16(&r[..n]), &from_utf16(&e[..n]))
}

/// Asks `done` up to `tries` times, `gap` apart, until it says yes.
fn poll_until(tries: u32, gap: Duration, mut done: impl FnMut() -> bool) -> bool {
    for i in 0..tries {
        if done() {
            return true;
        }
        if i + 1 < tries {
            sleep(gap);
        }
    }
    false
}

/// Whether the field shows `expected` now (see [shows_expected]).
fn shows_now(el: &UIElement, window: Option<i32>, expected: &str, was_truncated: bool) -> bool {
    read_part(el, window).is_some_and(|(read, truncated)| shows_expected(&read, truncated || was_truncated, expected))
}

/// Typed keys are handled asynchronously: reads until the field shows `expected` (or gives up).
/// `was_truncated`: the text the edits were made on was cut, so `expected` is only the start.
fn wait_for_text(el: &UIElement, window: Option<i32>, expected: &str, was_truncated: bool) -> bool {
    poll_until(VERIFY_TRIES, Duration::from_millis(50), || shows_now(el, window, expected, was_truncated))
}

/// The field's text, at most [MAX_CHARS] units, and whether it holds more.
fn read_text(el: &UIElement) -> Option<(String, bool)> {
    if let Ok(text) = el.get_pattern::<UITextPattern>() {
        if let Ok(t) = text.get_document_range().and_then(|r| r.get_text(MAX_CHARS + 1)) {
            return Some(clip(&utf16(&t)));
        }
    }
    el.get_pattern::<UIValuePattern>().and_then(|v| v.get_value()).ok().map(|t| clip(&utf16(&t)))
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
/// `ready` is asked again every [TYPE_CHECK_EVERY] characters: if focus left the field while
/// typing, the rest is not sent (it would land in whatever has focus now).
fn type_text(text: &str, ready: impl Fn() -> bool) -> bool {
    if text.is_empty() {
        return send(&[key_input(VK_DELETE, 0, Default::default()), key_input(VK_DELETE, 0, KEYEVENTF_KEYUP)]);
    }
    // One key at a time with a short gap: Windows 11 Notepad keeps only the last character of a
    // burst of Unicode keys ("tomorrow" came out as "wwwwwwww"); 5 ms apart it takes them all.
    type_chars(&text.encode_utf16().collect::<Vec<u16>>(), ready, |chars| {
        let mut inputs = vec![];
        for &u in chars {
            inputs.push(key_input(VIRTUAL_KEY(0), u, KEYEVENTF_UNICODE));
            inputs.push(key_input(VIRTUAL_KEY(0), u, KEYEVENTF_UNICODE | KEYEVENTF_KEYUP));
        }
        let ok = send(&inputs);
        sleep(TYPE_GAP);
        ok
    })
}

/// Characters typed between two checks that the field still has focus (about 0.1 s of typing).
const TYPE_CHECK_EVERY: usize = 16;

/// Sends `units` one character at a time (a surrogate pair together) through `key`, asking
/// `ready` before every [TYPE_CHECK_EVERY]-th character after the first. False when `ready` or
/// `key` said no: the rest was not sent.
fn type_chars(units: &[u16], ready: impl Fn() -> bool, mut key: impl FnMut(&[u16]) -> bool) -> bool {
    let mut i = 0;
    let mut typed = 0;
    while i < units.len() {
        let n = if (0xD800..0xDC00).contains(&units[i]) && units.get(i + 1).is_some_and(|u| (0xDC00..0xE000).contains(u)) { 2 } else { 1 };
        if typed > 0 && typed % TYPE_CHECK_EVERY == 0 && !ready() {
            return false;
        }
        if !key(&units[i..i + n]) {
            return false;
        }
        typed += 1;
        i += n;
    }
    true
}

/// How a replacement goes into the selected range.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Keys {
    /// Nothing to put in: the Delete key.
    Delete,
    /// Typed as Unicode keys.
    Type,
    /// Pasted (the user's clipboard put back after).
    Paste,
}

/// Enter in a chat box would send the message, and a typed control character acts as a key (U+0008
/// is Backspace): line breaks, tabs and other hidden characters go in by paste, as does a long text
/// and everything in an app that garbles typed keys ([PASTE_APPS]). An empty replacement is a
/// deletion: the Delete key in every app (an empty paste does nothing).
fn write_mode(paste_only: bool, replacement: &str) -> Keys {
    if replacement.is_empty() {
        Keys::Delete
    } else if paste_only || replacement.chars().any(is_hidden_char) || replacement.encode_utf16().count() > TYPE_MAX_UNITS {
        Keys::Paste
    } else {
        Keys::Type
    }
}

/// Pause between typed characters (see [type_text]).
const TYPE_GAP: Duration = Duration::from_millis(6);
/// Longest text typed key by key; a longer one (a Rewrite or Translate of a selection) is pasted:
/// 3 000 typed characters would take 18 s. The user's clipboard is put back after the paste.
const TYPE_MAX_UNITS: usize = 256;

/// Most of a selection read (UTF-16 units): one past the popup's limit, so "too long" is seen.
const SELECTION_READ: i32 = crate::selection::MAX_SELECTION as i32 + 1;

/// Clipboard formats whose data is an HGLOBAL that can be copied and put back. GDI handles
/// (bitmaps, metafiles, palettes), owner-drawn and private formats cannot; a bitmap still comes
/// back through its CF_DIB / CF_DIBV5 copy.
fn restorable_format(format: u32) -> bool {
    !matches!(format, 2 | 3 | 9 | 14 | 0x80 | 0x82 | 0x83 | 0x8E | 0x200..=0x3FF)
}

const CF_TEXT: u32 = 1;
const CF_OEMTEXT: u32 = 7;
const CF_DIB: u32 = 8;
const CF_DIBV5: u32 = 17;

/// Which of the clipboard's formats (format, size in bytes) to copy and put back. Formats Windows
/// makes from another one are left out (CF_TEXT / CF_OEMTEXT from CF_UNICODETEXT, CF_DIBV5 from
/// CF_DIB). Text comes first, then the smallest, up to [MAX_CLIPBOARD_BYTES] together, so a big
/// format is dropped rather than everything.
fn formats_to_keep(formats: &[(u32, usize)]) -> Vec<u32> {
    let has = |f: u32| formats.iter().any(|(x, _)| *x == f);
    let mut wanted: Vec<(u32, usize)> = formats
        .iter()
        .copied()
        .filter(|(f, _)| restorable_format(*f))
        .filter(|(f, _)| !(has(CF_UNICODETEXT) && (*f == CF_TEXT || *f == CF_OEMTEXT)))
        .filter(|(f, _)| !(*f == CF_DIBV5 && has(CF_DIB)))
        .collect();
    wanted.sort_by_key(|(f, size)| (*f != CF_UNICODETEXT, *size));
    let mut total = 0usize;
    wanted
        .into_iter()
        .filter(|(_, size)| {
            let fits = total.saturating_add(*size) <= MAX_CLIPBOARD_BYTES;
            if fits {
                total += size;
            }
            fits
        })
        .map(|(f, _)| f)
        .collect()
}

/// Copies the bytes of an HGLOBAL clipboard handle (bounded by its real size).
unsafe fn global_bytes(h: HANDLE) -> Option<Vec<u8>> {
    let hg = windows::Win32::Foundation::HGLOBAL(h.0);
    let size = GlobalSize(hg);
    let p = GlobalLock(hg) as *const u8;
    if p.is_null() {
        return None;
    }
    let bytes = std::slice::from_raw_parts(p, size).to_vec();
    let _ = GlobalUnlock(hg);
    Some(bytes)
}

unsafe fn set_global(format: u32, bytes: &[u8]) -> bool {
    let Ok(hg) = GlobalAlloc(GMEM_MOVEABLE, bytes.len().max(1)) else { return false };
    let p = GlobalLock(hg) as *mut u8;
    if p.is_null() {
        return false;
    }
    std::ptr::copy_nonoverlapping(bytes.as_ptr(), p, bytes.len());
    let _ = GlobalUnlock(hg);
    SetClipboardData(format, Some(HANDLE(hg.0))).is_ok()
}

/// What was on the clipboard (the clipboard must be open): the formats [formats_to_keep] picks,
/// sized first so nothing over the limit is copied.
unsafe fn save_clipboard() -> Vec<(u32, Vec<u8>)> {
    let mut sizes = vec![];
    let mut format = EnumClipboardFormats(0);
    while format != 0 {
        if restorable_format(format) {
            if let Ok(h) = GetClipboardData(format) {
                sizes.push((format, GlobalSize(windows::Win32::Foundation::HGLOBAL(h.0))));
            }
        }
        format = EnumClipboardFormats(format);
    }
    formats_to_keep(&sizes)
        .into_iter()
        .filter_map(|f| GetClipboardData(f).ok().and_then(|h| global_bytes(h)).map(|bytes| (f, bytes)))
        .collect()
}

/// Marks what is on the clipboard (the clipboard must be open) as kept out of Clipboard History,
/// Cloud Clipboard and clipboard managers.
unsafe fn mark_private() {
    let zero = 0u32.to_ne_bytes();
    for name in ["ExcludeClipboardContentFromMonitorProcessing", "CanIncludeInClipboardHistory", "CanUploadToCloudClipboard"] {
        let wide: Vec<u16> = name.encode_utf16().chain(std::iter::once(0)).collect();
        let format = RegisterClipboardFormatW(PCWSTR(wide.as_ptr()));
        if format != 0 {
            set_global(format, &zero);
        }
    }
}

/// The user's "Copy": `text` on the clipboard like any copy (kept in Clipboard History, unlike a fix
/// Yigly pastes for them).
pub fn copy_text(text: &str) -> bool {
    let bytes: Vec<u8> = text.encode_utf16().chain(std::iter::once(0)).flat_map(u16::to_ne_bytes).collect();
    unsafe {
        if OpenClipboard(None).is_err() {
            return false;
        }
        let ok = EmptyClipboard().is_ok() && set_global(CF_UNICODETEXT, &bytes);
        let _ = CloseClipboard();
        ok
    }
}

/// Puts `text` on the clipboard, marked private.
unsafe fn set_clipboard_text(text: &str) -> bool {
    let bytes: Vec<u8> = text.encode_utf16().chain(std::iter::once(0)).flat_map(u16::to_ne_bytes).collect();
    if EmptyClipboard().is_err() || !set_global(CF_UNICODETEXT, &bytes) {
        return false;
    }
    mark_private();
    true
}

/// Most time (in [PASTE_GAP] steps) a paste may take to show in the field before the user's
/// clipboard is put back anyway.
const PASTE_TRIES: u32 = 60;
const PASTE_GAP: Duration = Duration::from_millis(50);

/// Pastes `text` over the selection and puts the user's clipboard back (all formats it can). The
/// fix is never recorded in Clipboard History. `ready` is asked right before Ctrl+V is sent;
/// `landed` says when the field shows the paste. The clipboard is put back only then (or after
/// [PASTE_TRIES]): an app slow to read it would otherwise paste the user's old clipboard.
fn paste_text(text: &str, ready: impl Fn() -> bool, landed: impl Fn() -> bool) -> Result<(), WriteError> {
    unsafe {
        if OpenClipboard(None).is_err() {
            return Err(WriteError::Failed("The app didn't accept the change.".into()));
        }
        let saved = save_clipboard();
        let ok = set_clipboard_text(text);
        let _ = CloseClipboard();
        let on_target = ok && ready();
        let sent = on_target && {
            send(&[
                key_input(VK_CONTROL, 0, Default::default()),
                key_input(VK_V, 0, Default::default()),
                key_input(VK_V, 0, KEYEVENTF_KEYUP),
                key_input(VK_CONTROL, 0, KEYEVENTF_KEYUP),
            ])
        };
        if sent {
            sleep(PASTE_GAP);
            if !poll_until(PASTE_TRIES, PASTE_GAP, &landed) {
                log::debug!("paste did not show in the field in time; clipboard put back anyway");
            }
        }
        // The user's clipboard comes back marked private too: it is already in their history.
        if OpenClipboard(None).is_ok() {
            let _ = EmptyClipboard();
            for (format, bytes) in &saved {
                set_global(*format, bytes);
            }
            if !saved.is_empty() {
                mark_private();
            }
            let _ = CloseClipboard();
        }
        if ok && !on_target {
            return Err(WriteError::FieldGone);
        }
        if sent {
            Ok(())
        } else {
            Err(WriteError::Failed("The app didn't accept the change.".into()))
        }
    }
}

/// Shortest text searched for: a shorter `original` ("i", a space) takes neighbouring words along,
/// so `FindText` hits the right spot and a drifting match can be realigned safely.
const MIN_FIND_UNITS: usize = 12;

/// An edit that can be found in the field: never empty, and at least [MIN_FIND_UNITS] long where
/// its line allows, by taking whole neighbouring words along (they are typed back unchanged).
fn findable(text: &[u16], e: &Edit) -> Edit {
    widen(text, &with_neighbour(text, e))
}

fn widen(text: &[u16], e: &Edit) -> Edit {
    let nl = '\n' as u16;
    // Word breaks: spaces, and Tibetan's tsheg (་) and shad (།), which separate its syllables.
    let space = |u: u16| u == ' ' as u16 || u == '\t' as u16 || u == 0x0F0B || u == 0x0F0D || u == 0x0F0E;
    let (mut s, mut end) = (e.start, e.end);
    while end - s < MIN_FIND_UNITS {
        let (s0, e0) = (s, end);
        // One word (and the spaces before it) to the left, then one to the right; never past a line.
        while s > 0 && space(text[s - 1]) {
            s -= 1;
        }
        while s > 0 && !space(text[s - 1]) && text[s - 1] != nl {
            s -= 1;
        }
        if end - s >= MIN_FIND_UNITS {
            break;
        }
        while end < text.len() && space(text[end]) {
            end += 1;
        }
        while end < text.len() && !space(text[end]) && text[end] != nl {
            end += 1;
        }
        if (s, end) == (s0, e0) {
            break;
        }
    }
    if (s, end) == (e.start, e.end) {
        return e.clone();
    }
    let before = from_utf16(&text[s..e.start]);
    let after = from_utf16(&text[e.end..end]);
    Edit { start: s, end, original: from_utf16(&text[s..end]), replacement: format!("{before}{}{after}", e.replacement) }
}

/// A pure insertion takes the character before (or after) it along, so it has text to find.
fn with_neighbour(text: &[u16], e: &Edit) -> Edit {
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

fn clone_range(r: &UITextRange) -> Option<UITextRange> {
    let raw: &IUIAutomationTextRange = r.as_ref();
    Some(UITextRange::from(unsafe { raw.Clone().ok()? }))
}

/// How far a found range may sit off the words it matched. Chrome's rich editors count each line
/// break before a match differently in `FindText` than in the range it returns, so a match on the
/// fourth line comes back three characters late ("egst wh" for "sugegst").
const MAX_DRIFT: i32 = 64;

/// `found` moved so that it holds exactly `needle`: as is, or shifted back (then forward) by up to
/// [MAX_DRIFT] characters. `hint` (line breaks before the match) is tried first.
fn align(found: UITextRange, needle: &str, hint: i32) -> Option<UITextRange> {
    if same_text(&found.get_text(-1).unwrap_or_default(), needle) {
        return Some(found);
    }
    let mut shifts: Vec<i32> = vec![-hint, hint];
    // A short word could match a neighbour of the same spelling: only the hint is safe for it.
    if needle.chars().count() >= 4 {
        for d in 1..=MAX_DRIFT {
            shifts.push(-d);
            shifts.push(d);
        }
    }
    // Rebuilt from the found start each time and grown one character at a time until it holds
    // `needle`: works when a match came back cut short at a line end ("ready loggined." clamped at
    // the line break), and whatever a "character" is to the app (Tibetan stacks count as one).
    let mut tried = std::collections::HashSet::new();
    for d in shifts {
        if d == 0 || !tried.insert(d) {
            continue;
        }
        let r = clone_range(&found)?;
        let _ = r.move_endpoint_by_range(TextPatternRangeEndpoint::End, &found, TextPatternRangeEndpoint::Start);
        if r.move_endpoint_by_unit(TextPatternRangeEndpoint::Start, TextUnit::Character, d).ok()? != d {
            continue;
        }
        let _ = r.move_endpoint_by_range(TextPatternRangeEndpoint::End, &r, TextPatternRangeEndpoint::Start);
        if grow_to(&r, needle) {
            log::debug!("match realigned by {d} characters");
            return Some(r);
        }
    }
    None
}

/// Grows the empty range `r` character by character until it holds `needle` (true) or can't.
fn grow_to(r: &UITextRange, needle: &str) -> bool {
    let want = utf16(needle);
    for _ in 0..=want.len() {
        if r.move_endpoint_by_unit(TextPatternRangeEndpoint::End, TextUnit::Character, 1).ok() != Some(1) {
            return false;
        }
        let got = utf16(&r.get_text(-1).unwrap_or_default());
        if same_text(&from_utf16(&got), needle) {
            return true;
        }
        // Stop as soon as it no longer starts like the needle.
        if got.len() >= want.len() || !want.starts_with(&got) {
            return false;
        }
    }
    false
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

/// Underlines drawn at most (each costs a few `FindText` calls per poll).
const MAX_MARKS: usize = 40;

/// The on-screen rectangles of UTF-16 [start, end) of `text`: found with neighbouring words (as a
/// fix is), then narrowed back to the spot itself.
fn locate_spot(doc: &UITextRange, text: &[u16], start: usize, end: usize) -> Option<Vec<Rect>> {
    // The line goes under the words only, not the spaces or line breaks a fix also covers.
    let blank = |u: u16| u == ' ' as u16 || u == '\t' as u16 || u == '\n' as u16 || u == '\r' as u16;
    let (mut start, mut end) = (start, end);
    while end > start + 1 && blank(text[end - 1]) {
        end -= 1;
    }
    while end > start + 1 && blank(text[start]) {
        start += 1;
    }
    let spot = with_neighbour(text, &Edit { start, end, original: from_utf16(&text[start..end]), replacement: String::new() });
    if spot.original.trim().is_empty() && spot.original.len() > 0 && spot.end - spot.start > 1 {
        // A run of spaces has nothing to underline.
        return None;
    }
    let wide = widen(text, &spot);
    let needle = utf16(&wide.original);
    let n = occurrences_before(text, &needle, wide.start);
    let breaks = text[..wide.start].iter().filter(|&&u| u == '\n' as u16).count() as i32;
    let Some(range) = find_nth(doc, &wide.original, n).and_then(|r| align(r, &wide.original, breaks)) else {
        log::debug!("locate: {} units (n={n}) not found", needle.len());
        return None;
    };
    // Narrowed to the spot by searching inside the found words (no character counting: apps count
    // Tibetan stacks and other clusters their own way). The widened text never spans a line.
    let range = if (spot.start, spot.end) == (wide.start, wide.end) {
        range
    } else {
        let inner = utf16(&spot.original);
        let k = occurrences_before(&needle, &inner, spot.start - wide.start);
        let found = find_nth(&range, &spot.original, k)?;
        if same_text(&found.get_text(-1).unwrap_or_default(), &spot.original) {
            found
        } else {
            align(found, &spot.original, 0)?
        }
    };
    let got = range.get_text(-1).unwrap_or_default();
    if !same_text(&got, &spot.original) {
        log::debug!("locate: narrowed match does not hold the spot ({} units)", spot.end - spot.start);
        return None;
    }
    let raw: &IUIAutomationTextRange = range.as_ref();
    let rects: Vec<Rect> = range_rects(raw).into_iter().filter(|r| r.width > 0 && r.height > 0).collect();
    (!rects.is_empty()).then_some(rects)
}

impl UiaTextAccess {
    /// Writes the change by the best method, then waits until the field shows `after`.
    fn write_into(&self, cur: &Current, before: &str, edits: &[Edit], after: &str, now_truncated: bool, sent: &mut bool) -> Result<WriteMethod, WriteError> {
        // SetValue replaces the whole value: only when the whole value was read.
        let whole = !cur.truncated && !now_truncated;
        let framework = cur.element.get_framework_id().unwrap_or_default();
        let simple = whole && NATIVE_FRAMEWORKS.contains(&framework.as_str()) && cur.element.get_control_type().ok() == Some(ControlType::Edit);
        let mut method = None;
        if simple {
            if let Ok(value) = cur.element.get_pattern::<UIValuePattern>() {
                if !value.is_readonly().unwrap_or(true) {
                    *sent = true;
                    if value.set_value(after).is_ok() {
                        method = Some(WriteMethod::SetValue);
                    }
                }
            }
        }
        let method = match method {
            Some(m) => m,
            None => self.select_and_write(cur, before, edits, sent)?,
        };
        if wait_for_text(&cur.element, cur.window, after, cur.truncated || now_truncated) {
            return Ok(method);
        }
        log::warn!("write-back via {method:?} did not give the expected text");
        Err(WriteError::Failed("The app changed the text differently than expected.".into()))
    }

    fn focus_target(&self, cur: &Current) {
        unsafe {
            if GetForegroundWindow() != cur.hwnd {
                let _ = SetForegroundWindow(cur.hwnd);
            }
        }
        let _ = cur.element.set_focus();
        sleep(Duration::from_millis(60));
    }

    /// The target window is in front and the target element has keyboard focus.
    fn on_target(&self, cur: &Current) -> bool {
        let in_front = unsafe { GetForegroundWindow() } == cur.hwnd;
        let focused = self.uia.as_ref().and_then(|u| u.get_focused_element().ok()).and_then(|f| f.get_runtime_id().ok());
        write_allowed(in_front, focused.as_deref(), &cur.runtime_id)
    }

    /// `sent` turns true once any key or paste went to the field (then a failure may leave it
    /// half-changed: see [super::after_failure]).
    fn select_and_write(&self, cur: &Current, before: &str, edits: &[Edit], sent: &mut bool) -> Result<WriteMethod, WriteError> {
        let pattern = cur.element.get_pattern::<UITextPattern>().map_err(|_| WriteError::Failed("This field can't be edited by Yigly.".into()))?;
        let mut method = WriteMethod::Typed;
        let mut working = utf16(before);
        self.focus_target(cur);
        // Keys go to whatever is in front: if focus moved, nothing is sent.
        if !self.on_target(cur) {
            return Err(WriteError::FieldGone);
        }
        for edit in edits {
            // A whole new version (Rewrite, Translate): select everything and paste it.
            if edit.start == 0 && edit.end == working.len() && !cur.truncated {
                let doc = pattern.get_document_range().map_err(|e| WriteError::Failed(e.to_string()))?;
                doc.select().map_err(|err| WriteError::Failed(err.to_string()))?;
                sleep(Duration::from_millis(30));
                if !self.on_target(cur) {
                    return Err(WriteError::FieldGone);
                }
                *sent = true;
                paste_text(&edit.replacement, || self.on_target(cur), || shows_now(&cur.element, cur.window, &edit.replacement, false))?;
                method = WriteMethod::Clipboard;
                working = utf16(&edit.replacement);
                if !wait_for_text(&cur.element, cur.window, &edit.replacement, false) {
                    return Err(WriteError::Failed("The app changed the text differently than expected.".into()));
                }
                continue;
            }
            let e = findable(&working, edit);
            let original = utf16(&e.original);
            if e.end > working.len() || working[e.start..e.end] != *original {
                return Err(WriteError::TextChanged);
            }
            let n = occurrences_before(&working, &original, e.start);
            // A long document read from window on: occurrences are counted from there too.
            let doc = doc_from(&pattern, cur.window).ok_or_else(|| WriteError::Failed("Couldn't find the words to fix.".into()))?;
            let breaks = working[..e.start].iter().filter(|&&u| u == '\n' as u16).count() as i32;
            let range = find_nth(&doc, &e.original, n).and_then(|r| align(r, &e.original, breaks)).ok_or_else(|| {
                log::debug!("find failed: {} units, n={} start={}", original.len(), n, e.start);
                WriteError::Failed("Couldn't find the words to fix.".into())
            })?;
            if !same_text(&range.get_text(-1).unwrap_or_default(), &e.original) {
                return Err(WriteError::Failed("Couldn't find the words to fix.".into()));
            }
            range.select().map_err(|err| WriteError::Failed(err.to_string()))?;
            sleep(Duration::from_millis(30));
            if !self.on_target(cur) {
                return Err(WriteError::FieldGone);
            }
            // Enter in a chat box would send the message, and a typed control character acts as a
            // key (U+0008 is Backspace): line breaks, tabs and other hidden characters go in by paste.
            let mut next = working[..e.start].to_vec();
            next.extend(utf16(&e.replacement));
            next.extend_from_slice(&working[e.end..]);
            let expected = from_utf16(&next);
            let mode = write_mode(cur.paste_only, &e.replacement);
            if mode != Keys::Paste {
                *sent = true;
            }
            // A deletion is the Delete key everywhere: pasting nothing would change nothing.
            let ok = mode != Keys::Paste && type_text(&e.replacement, || self.on_target(cur));
            if !ok && mode != Keys::Paste && !self.on_target(cur) {
                // Focus moved away while typing: nothing more goes out (the caller reads the field
                // again to see what went in).
                return Err(WriteError::FieldGone);
            }
            if !ok && mode == Keys::Delete {
                return Err(WriteError::Failed("The app didn't accept the change.".into()));
            }
            if !ok {
                *sent = true;
                paste_text(&e.replacement, || self.on_target(cur), || shows_now(&cur.element, cur.window, &expected, cur.truncated))?;
                method = WriteMethod::Clipboard;
            }
            working = next;
            // Keystrokes are queued: selecting the next range before they land would type into it.
            if !wait_for_text(&cur.element, cur.window, &from_utf16(&working), cur.truncated) {
                return Err(WriteError::Failed("The app changed the text differently than expected.".into()));
            }
        }
        Ok(method)
    }
}

impl UiaTextAccess {
    /// The current field, if it is `key`, still has the keyboard focus in the window in front, and
    /// is still no password or secret field. Checked before every selection read and write.
    fn still_focused(&self, key: &str) -> Option<&Current> {
        let cur = self.current.as_ref().filter(|c| c.key == key)?;
        if unsafe { GetForegroundWindow() } != cur.hwnd {
            return None;
        }
        let focused = self.uia.as_ref()?.get_focused_element().ok()?.get_runtime_id().ok()?;
        if focused != cur.runtime_id {
            return None;
        }
        if cur.element.is_password().unwrap_or(true)
            || privacy::is_sensitive_field(&cur.element.get_name().unwrap_or_default(), &cur.element.get_automation_id().unwrap_or_default())
        {
            return None;
        }
        Some(cur)
    }

    /// The first selected range, if it holds text (a collapsed one is the caret).
    fn selected_range(cur: &Current) -> Option<(UITextPattern, UITextRange, String)> {
        let pattern = cur.element.get_pattern::<UITextPattern>().ok()?;
        let sel = pattern.get_selection().ok()?.into_iter().next()?;
        let text = sel.get_text(SELECTION_READ).ok()?;
        if text.is_empty() {
            return None;
        }
        Some((pattern, sel, text))
    }
}

/// The on-screen rectangles of a range, without the empty ones (a line break's).
fn visible_rects(range: &UITextRange) -> Vec<Rect> {
    range_rects(range.as_ref()).into_iter().filter(|r| r.width > 0 && r.height > 0).collect()
}

impl TextAccess for UiaTextAccess {
    fn focused_field(&mut self, allow: &mut dyn FnMut(&AppInfo) -> bool) -> Focus {
        let Some(uia) = &self.uia else { return Focus::None };
        let hwnd = unsafe { GetForegroundWindow() };
        if hwnd.0.is_null() {
            return Focus::None;
        }
        let win_pid = window_pid(hwnd);
        if win_pid == self.own_pid {
            return Focus::Own;
        }
        let Ok(el) = uia.get_focused_element() else { return Focus::None };
        let el_pid = el.get_process_id().ok().map(|p| p as u32);
        if el_pid == Some(self.own_pid) {
            return Focus::Own;
        }
        let pid = target_pid(el_pid, win_pid);
        // Nothing is read in a denied or switched-off app, on a bank or payment page, or in a window
        // showing a secret file (`.env`, a private key).
        let app = app_info(pid);
        if privacy::is_denied_app(&app.id) || privacy::is_sensitive_window(&app.id, &window_title(hwnd)) {
            self.current = None;
            return Focus::Blocked;
        }
        // A password or other secret field is "another field" the user moved to: like a denied app,
        // everything Yigly shows for the last field closes (the selection popup included, §5.3).
        if is_secret(&el) {
            self.current = None;
            return Focus::Blocked;
        }
        if !is_editable(&el) {
            log::trace!(
                "not editable: app={} type={:?} msaa={:?} caret={:?}",
                app.id,
                el.get_control_type().ok(),
                el.get_pattern::<UILegacyIAccessiblePattern>().ok().and_then(|l| l.get_state().ok()).map(|s| format!("{s:#x}")),
                el.get_pattern::<UITextPattern>().ok().map(|t| t.get_caret_range().map(|(a, _)| a).map_err(|e| e.to_string()))
            );
            self.current = None;
            return Focus::None;
        }
        if !allow(&app) {
            self.current = None;
            return Focus::Blocked;
        }
        let Some((mut text, truncated)) = read_text(&el) else { return Focus::None };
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
        let mut caret_offset = pattern.as_ref().and_then(caret_offset);
        // A long document with the caret past the first part: read the part around the caret, or
        // the words being typed would never be checked.
        let mut window = None;
        if truncated {
            if let Some(p) = pattern.as_ref() {
                if let Some(w) = caret_chars(p).map(window_start).filter(|&w| w > 0) {
                    if let Some((part, caret)) = read_window(p, w) {
                        text = part;
                        caret_offset = caret;
                        window = Some(w);
                    }
                }
            }
        }
        let paste_only = PASTE_APPS.contains(&app.id.to_lowercase().as_str());
        self.current = Some(Current { key: key.clone(), element: el, hwnd, runtime_id: runtime, truncated, window, paste_only });
        Focus::Field(Field { key, app, text, bounds, caret, caret_offset })
    }

    fn replace(&mut self, key: &str, before: &str, edits: &[Edit], after: &str) -> Result<WriteMethod, WriteError> {
        let Some(cur) = self.current.as_ref().filter(|c| c.key == key) else { return Err(WriteError::FieldGone) };
        let (now, now_truncated) = read_part(&cur.element, cur.window).ok_or(WriteError::FieldGone)?;
        if !same_text(&now, before) {
            return Err(WriteError::TextChanged);
        }
        let mut sent = false;
        let result = self.write_into(cur, before, edits, after, now_truncated, &mut sent);
        result.map_err(|e| {
            // Part of the change may be in the field: read it again, so the caller can keep Undo.
            let now = if sent { read_part(&cur.element, cur.window).map(|(t, _)| t) } else { None };
            super::after_failure(e, sent, before, now)
        })
    }

    fn selection(&mut self, key: &str) -> Option<Selected> {
        let cur = self.still_focused(key)?;
        let (_, sel, text) = Self::selected_range(cur)?;
        Some(Selected { text, rects: visible_rects(&sel) })
    }

    fn selection_at(&mut self, key: &str) -> Option<SelectionAt> {
        let cur = self.still_focused(key)?;
        let (pattern, sel, selected) = Self::selected_range(cur)?;
        // Too long for the popup: no offsets needed.
        if selected.encode_utf16().count() > crate::selection::MAX_SELECTION {
            return None;
        }
        // The text before the selection, from where the field's text is read (its start, or the
        // window of a long document), the way the caret's offset is found.
        let before = doc_from(&pattern, cur.window)?;
        before.move_endpoint_by_range(TextPatternRangeEndpoint::End, &sel, TextPatternRangeEndpoint::Start).ok()?;
        let before = before.get_text(MAX_CHARS).ok()?;
        let (text, _) = read_part(&cur.element, cur.window)?;
        let (start, end) = crate::selection::selection_offsets(&text, &before, &selected)?;
        Some(SelectionAt { text, start, end, rects: visible_rects(&sel) })
    }

    fn read(&mut self, key: &str) -> Option<String> {
        let cur = self.still_focused(key)?;
        read_part(&cur.element, cur.window).map(|(t, _)| t)
    }

    fn undo_last(&mut self, key: &str, now: &str, expected: &str) -> Result<WriteMethod, WriteError> {
        let Some(cur) = self.still_focused(key) else { return Err(WriteError::FieldGone) };
        self.focus_target(cur);
        if !self.on_target(cur) {
            return Err(WriteError::FieldGone);
        }
        let sent = send(&[
            key_input(VK_CONTROL, 0, Default::default()),
            key_input(VK_Z, 0, Default::default()),
            key_input(VK_Z, 0, KEYEVENTF_KEYUP),
            key_input(VK_CONTROL, 0, KEYEVENTF_KEYUP),
        ]);
        if !sent {
            return Err(WriteError::Failed("The app didn't take the undo.".into()));
        }
        if wait_for_text(&cur.element, cur.window, expected, cur.truncated) {
            return Ok(WriteMethod::Clipboard);
        }
        match read_part(&cur.element, cur.window) {
            // Nothing happened: the caller writes the old text back.
            Some((t, _)) if same_text(&t, now) => Err(WriteError::Failed("The app's undo did nothing.".into())),
            Some((t, _)) => Err(WriteError::Partial(t)),
            None => Err(WriteError::FieldGone),
        }
    }

    fn locate(&mut self, key: &str, text: &str, spots: &[(u32, usize, usize)]) -> Vec<(u32, Vec<Rect>)> {
        let Some(cur) = self.current.as_ref().filter(|c| c.key == key) else { return vec![] };
        let Ok(pattern) = cur.element.get_pattern::<UITextPattern>() else { return vec![] };
        let Some(doc) = doc_from(&pattern, cur.window) else { return vec![] };
        let working = utf16(text);
        let mut out = vec![];
        for &(id, start, end) in spots.iter().take(MAX_MARKS) {
            if start > end || end > working.len() {
                continue;
            }
            if let Some(rects) = locate_spot(&doc, &working, start, end) {
                out.push((id, rects));
            }
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn typing_stops_when_focus_leaves_the_field() {
        let units = utf16(&format!("{}😀{}", "a".repeat(20), "b".repeat(20)));
        // Focus stays: everything goes out, the emoji as one character.
        let mut sent = vec![];
        assert!(type_chars(&units, || true, |c| {
            sent.push(c.to_vec());
            true
        }));
        assert_eq!(sent.concat(), units);
        assert!(sent.iter().any(|c| c.len() == 2));
        // Focus leaves after the first check: only the first 16 characters went out.
        let asked = std::cell::Cell::new(0);
        let mut sent = 0;
        assert!(!type_chars(&units, || {
            asked.set(asked.get() + 1);
            false
        }, |_| {
            sent += 1;
            true
        }));
        assert_eq!((sent, asked.get()), (TYPE_CHECK_EVERY, 1));
    }

    #[test]
    fn deletions_use_the_delete_key_and_long_or_hidden_text_is_pasted() {
        // Undo of a Rewrite that only added words is a deletion: in Word or Notepad (paste only) an
        // empty paste did nothing, and the Undo never went in.
        assert_eq!(write_mode(true, ""), Keys::Delete);
        assert_eq!(write_mode(false, ""), Keys::Delete);
        assert_eq!(write_mode(true, "have"), Keys::Paste);
        assert_eq!(write_mode(false, "have"), Keys::Type);
        assert_eq!(write_mode(false, "line\nbreak"), Keys::Paste);
        assert_eq!(write_mode(false, &"a".repeat(TYPE_MAX_UNITS)), Keys::Type);
        assert_eq!(write_mode(false, &"a".repeat(TYPE_MAX_UNITS + 1)), Keys::Paste, "3 000 typed keys would take 18 s");
        assert!(PASTE_APPS.contains(&"winword.exe"), "Word's AutoCorrect rewrites typed words");
    }

    #[test]
    fn counts_earlier_occurrences() {
        let t = utf16("teh cat teh dog teh");
        let n = utf16("teh");
        assert_eq!(occurrences_before(&t, &n, 0), 0);
        assert_eq!(occurrences_before(&t, &n, 8), 1);
        assert_eq!(occurrences_before(&t, &n, 16), 2);
    }

    #[test]
    fn app_rules_judge_the_focused_elements_process() {
        // DSK-A-8: a field hosted in another process's window belongs to the field's process.
        assert_eq!(target_pid(Some(4242), 100), 4242);
        assert_eq!(target_pid(None, 100), 100);
        assert_eq!(target_pid(Some(0), 100), 100, "0 is no process");
    }

    #[test]
    fn a_caret_past_the_first_part_is_read_around() {
        // DSK-A-5: the caret 30 000 characters into a document used to be outside the part read.
        let max = MAX_CHARS;
        assert_eq!(window_start(0), 0);
        assert_eq!(window_start(max / 2), 0, "still in the first part");
        for caret in [max / 4 * 3, max, 30_000, 123_457] {
            let w = window_start(caret);
            assert!(w > 0 && w <= caret, "{caret}");
            let at = caret - w;
            assert!(at >= max / 2 && at < max, "caret {caret} sits {at} into the part read");
            assert_eq!(w % (max / 4), 0, "on the grid");
        }
        // Typing a little further keeps the same part (the text does not seem to jump).
        assert_eq!(window_start(30_000), window_start(30_100));
    }

    #[test]
    fn waits_until_done_and_gives_up_after_the_tries() {
        // The clipboard is put back once the paste shows, not after a fixed time.
        let mut asked = 0;
        assert!(poll_until(10, Duration::ZERO, || {
            asked += 1;
            asked == 3
        }));
        assert_eq!(asked, 3, "stops as soon as it is done");
        let mut asked = 0;
        assert!(!poll_until(4, Duration::ZERO, || {
            asked += 1;
            false
        }));
        assert_eq!(asked, 4);
    }

    #[test]
    fn keys_go_out_only_to_the_focused_target() {
        let target = [42, 1, 2];
        assert!(write_allowed(true, Some(&target), &target));
        assert!(!write_allowed(false, Some(&target), &target), "another window is in front");
        assert!(!write_allowed(true, Some(&[42, 9]), &target), "another element has focus");
        assert!(!write_allowed(true, None, &target));
        assert!(!write_allowed(true, Some(&[]), &[]));
    }

    #[test]
    fn long_reads_are_marked_truncated() {
        let max = MAX_CHARS as usize;
        assert_eq!(clip(&utf16("short")), ("short".to_string(), false));
        let (t, cut) = clip(&utf16(&"a".repeat(max)));
        assert!(!cut && t.len() == max);
        let (t, cut) = clip(&utf16(&"a".repeat(max + 5000)));
        assert!(cut && t.len() == max);
        // Never cut inside a surrogate pair.
        let mut long = "a".repeat(max - 1);
        long.push('😀');
        let (t, cut) = clip(&utf16(&long));
        assert!(cut && !t.contains('\u{FFFD}') && utf16(&t).len() == max - 1);
    }

    #[test]
    fn truncated_fields_compare_only_what_was_read() {
        assert!(shows_expected("I have", false, "I have"));
        assert!(!shows_expected("I has", false, "I have"));
        // The read is the start of the field: the expected text may run past it, or stop short.
        assert!(shows_expected("I have a long", true, "I have a long docu"));
        assert!(shows_expected("I have a long docu", true, "I have a long"));
        assert!(!shows_expected("I has a long", true, "I have a long"));
    }

    #[test]
    fn caret_failure_counts_as_editable_only_for_edit_controls() {
        assert!(editable_without_value(Some(ControlType::Edit), None));
        assert!(!editable_without_value(Some(ControlType::Document), None));
        assert!(!editable_without_value(Some(ControlType::Pane), None));
        assert!(!editable_without_value(Some(ControlType::Custom), None));
        assert!(editable_without_value(Some(ControlType::Document), Some(true)));
        assert!(!editable_without_value(Some(ControlType::Edit), Some(false)));
        assert!(!editable_without_value(Some(ControlType::Text), Some(true)));
    }

    #[test]
    fn only_hglobal_clipboard_formats_are_copied_back() {
        for f in [1, 7, 8, 13, 15, 16, 17, 0xC000, 0xC123] {
            assert!(restorable_format(f), "{f}");
        }
        for f in [2, 3, 9, 14, 0x80, 0x82, 0x83, 0x8E, 0x200, 0x2FF, 0x300, 0x3FF] {
            assert!(!restorable_format(f), "{f}");
        }
    }

    #[test]
    fn a_big_screenshot_on_the_clipboard_is_kept() {
        let mb = 1024 * 1024;
        // Win+Shift+S at 2560x1440: CF_DIB and CF_DIBV5 (made from each other) plus a PNG.
        let shot = [(CF_DIB, 15 * mb), (CF_DIBV5, 15 * mb), (0xC0A1, 4 * mb), (2, 0)];
        assert_eq!(formats_to_keep(&shot), vec![0xC0A1, CF_DIB]);
        // Too big together: the biggest goes, text always stays.
        let big = [(CF_UNICODETEXT, 10), (CF_TEXT, 5), (0xC001, 40 * mb), (0xC002, mb)];
        assert_eq!(formats_to_keep(&big), vec![CF_UNICODETEXT, 0xC002]);
    }

    #[test]
    fn insertion_takes_a_neighbour_along() {
        let t = utf16("dont");
        let e = with_neighbour(&t, &Edit { start: 3, end: 3, original: String::new(), replacement: "'".into() });
        assert_eq!(e, Edit { start: 2, end: 3, original: "n".into(), replacement: "n'".into() });
        let e = with_neighbour(&t, &Edit { start: 0, end: 0, original: String::new(), replacement: "I ".into() });
        assert_eq!(e, Edit { start: 0, end: 1, original: "d".into(), replacement: "I d".into() });
        // The whole word, since the line holds nothing more.
        assert_eq!(findable(&t, &Edit { start: 3, end: 3, original: String::new(), replacement: "'".into() }).original, "dont");
    }

    #[test]
    fn short_fixes_take_whole_neighbouring_words_on_their_line() {
        let t = utf16("ok seem like i m logged in now.\nnext line here");
        // "i" -> "I'm" at 13..14
        let e = findable(&t, &Edit { start: 13, end: 14, original: "i".into(), replacement: "I'm".into() });
        assert_eq!(e.original, "seem like i m");
        assert_eq!(e.replacement, "seem like I'm m");
        assert_eq!(from_utf16(&t[e.start..e.end]), e.original);
        // A removed space at the end of line 1 never reaches into line 2.
        let e = findable(&t, &Edit { start: 26, end: 27, original: " ".into(), replacement: String::new() });
        assert!(!e.original.contains('\n'));
        assert_eq!(from_utf16(&t[e.start..e.end]), e.original);
        // Tibetan: whole syllables either side (tsheg is a word break), not the whole line.
        let bo = utf16("དཔེ་མཛོད་གི་ནང་ལ་དཔེ་ཆ་མང་པོ་ཡོད།");
        let gi = from_utf16(&bo).find("གི").map(|b| from_utf16(&bo)[..b].encode_utf16().count()).unwrap();
        let e = findable(&bo, &Edit { start: gi, end: gi + 2, original: "གི".into(), replacement: "ཀྱི".into() });
        assert!(e.end - e.start < bo.len() && e.original.contains("གི"));
        assert_eq!(from_utf16(&bo[e.start..e.end]), e.original);
        // Long enough already: unchanged.
        let long = Edit { start: 3, end: 16, original: "seem like i m".into(), replacement: "seems like I'm".into() };
        assert_eq!(findable(&t, &long), long);
    }
}
