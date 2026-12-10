//! Windows adapter: UI Automation.
//!
//! Reads the focused element's text through `TextPattern` (or `ValuePattern`), the caret through
//! `TextPattern2`, and writes fixes back in order of preference:
//!  1. `ValuePattern.SetValue` for simple native edit boxes (Win32 / WinForms / WPF),
//!  2. select the range (`TextRange.Select`) and type the fix as Unicode keystrokes (`SendInput`),
//!     which editors in browsers and Electron apps see as real typing,
//!  3. select the range and paste the fix from the clipboard (the clipboard is put back after).
//!
//! Only the fix's own words are selected: found by its text and by the exact length of the text
//! before it (Chromium's own counts are off by one per list bullet and empty paragraph), never
//! across a line break that stays, never over a list bullet, and only once the app is seen to
//! have selected them. Fixes on one line go in together, as one paste of the span from the first
//! to the last; lines are written back to front, each spot checked before the first key goes out.
//! A write that comes out wrong is taken back, working from the text the field really shows.
//!
//! The text is read again before writing (nothing is written if it changed) and after, waiting
//! until it stops changing (bounded) before a write is called failed.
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
/// Reads (50 ms apart) after writing: a write is given up only when the field still does not show
/// the expected text and has not changed for [SETTLE_STABLE] reads, or after [SETTLE_MAX] reads.
const SETTLE_STABLE: u32 = 40;
const SETTLE_MAX: u32 = 200;
const SETTLE_GAP: Duration = Duration::from_millis(50);
/// Longest span of one line merged into one paste (UTF-16 units).
const MAX_MERGE_UNITS: usize = 2_000;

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
    /// Not a plain edit box (a browser or Electron contenteditable, Word): list bullets are read
    /// as text but drawn by the app, so no write may touch one.
    rich: bool,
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

/// Reads until `shows` says yes, or the read has not changed for `stable` reads (nor after `max`
/// reads at all): input is handled asynchronously, and an app still applying it has not failed.
/// Returns the last read and whether it shows what was wanted.
fn settle<T: PartialEq>(stable: u32, max: u32, gap: Duration, mut read: impl FnMut() -> Option<T>, shows: impl Fn(&T) -> bool) -> (Option<T>, bool) {
    let mut last = None;
    let mut unchanged = 0;
    for i in 0..max {
        let now = read();
        if now.as_ref().is_some_and(&shows) {
            return (now, true);
        }
        if now == last {
            unchanged += 1;
            if unchanged >= stable {
                break;
            }
        } else {
            unchanged = 0;
            last = now;
        }
        if i + 1 < max {
            sleep(gap);
        }
    }
    (last, false)
}

/// The field's text once it shows `expected` or stops changing, and whether it shows it.
/// `was_truncated`: the text the edits were made on was cut, so `expected` is only the start.
fn settled_text(el: &UIElement, window: Option<i32>, expected: &str, was_truncated: bool) -> (Option<String>, bool) {
    let (read, ok) = settle(SETTLE_STABLE, SETTLE_MAX, SETTLE_GAP, || read_part(el, window), |(t, cut)| shows_expected(t, *cut || was_truncated, expected));
    (read.map(|(t, _)| t), ok)
}

fn wait_for_text(el: &UIElement, window: Option<i32>, expected: &str, was_truncated: bool) -> bool {
    settled_text(el, window, expected, was_truncated).1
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

/// Why one edit was not written.
enum Step {
    /// Its words could not be found exactly, or the app would not select them: nothing was sent.
    Unplaceable,
    Write(WriteError),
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
#[cfg(test)]
fn findable(text: &[u16], e: &Edit) -> Edit {
    widen(text, &with_neighbour(text, e))
}

fn is_break(u: u16) -> bool {
    u == '\n' as u16 || u == '\r' as u16
}

fn is_marker(u: u16) -> bool {
    crate::issue::LIST_MARKERS.iter().any(|&m| m as u32 == u as u32)
}

/// Length of the list marker that starts the line at `line_start`: Chromium reads a list item of a
/// contenteditable as "• text" or "2. text", with the marker and its space, though the page draws
/// them: they can't be selected or typed over, and a range that starts on one (or is narrowed
/// across one) can't be selected either. 0 when the line has none.
fn marker_len(text: &[u16], line_start: usize) -> usize {
    let at = |i: usize| text.get(line_start + i).copied();
    let space = |i: usize| usize::from(at(i) == Some(' ' as u16));
    match at(0) {
        Some(u) if is_marker(u) => 1 + space(1),
        Some(u) if (b'0' as u16..=b'9' as u16).contains(&u) => {
            // "1. ", "12) ": digits, a dot or bracket, a space.
            let digits = (0..4).take_while(|&i| at(i).is_some_and(|u| (b'0' as u16..=b'9' as u16).contains(&u))).count();
            let ends = matches!(at(digits), Some(u) if u == '.' as u16 || u == ')' as u16);
            if digits <= 3 && ends && space(digits + 1) == 1 {
                digits + 2
            } else {
                0
            }
        }
        _ => 0,
    }
}

/// Where the line holding `at` starts.
fn line_start(text: &[u16], at: usize) -> usize {
    let mut s = at.min(text.len());
    while s > 0 && !is_break(text[s - 1]) {
        s -= 1;
    }
    s
}

/// Where the words of the line holding `at` start: after its line break and its list bullet.
fn content_start(text: &[u16], at: usize) -> usize {
    let s = line_start(text, at);
    s + marker_len(text, s)
}

/// Whether writing `e` in a rich editor would touch a list bullet the app draws: a bullet inside
/// the range (or an insertion inside one), or, for a change across lines, a bullet on any line it
/// touches or on the line right after it (joining or splitting lines there would turn list items
/// into paragraphs).
fn touches_marker(text: &[u16], e: &Edit) -> bool {
    let end = e.end.min(text.len());
    let multi = text[e.start.min(end)..end].iter().any(|&u| is_break(u)) || e.replacement.chars().any(|c| c == '\n' || c == '\r');
    let mut ls = line_start(text, e.start);
    loop {
        let m = marker_len(text, ls);
        if m > 0 {
            let (ms, me) = (ls, ls + m);
            let hit = if multi {
                true
            } else if e.start == e.end {
                ms < e.start && e.start < me
            } else {
                e.start < me && ms < e.end
            };
            if hit {
                return true;
            }
        }
        let mut next = ls;
        while next < text.len() && !is_break(text[next]) {
            next += 1;
        }
        while next < text.len() && is_break(text[next]) {
            next += 1;
        }
        if next <= ls || next >= text.len() || next > end || (!multi && next >= end) {
            return false;
        }
        ls = next;
    }
}

/// A change that keeps every line break where it was, as one smallest edit per line it changes,
/// back to front (each edit's offsets hold in the text before the first): written that way, no
/// line break, empty paragraph or list item between the changed words is ever selected. Rich
/// editors don't read empty paragraphs into their text at all, so writing over a line break there
/// would delete them. Any other change comes back as it is.
fn split_lines(e: &Edit) -> Vec<Edit> {
    let (o, r) = (utf16(&e.original), utf16(&e.replacement));
    let breaks = |v: &[u16]| v.iter().copied().filter(|&u| is_break(u)).collect::<Vec<u16>>();
    if !o.iter().any(|&u| is_break(u)) || breaks(&o) != breaks(&r) {
        return vec![e.clone()];
    }
    let (os, rs): (Vec<&[u16]>, Vec<&[u16]>) = (o.split(|&u| is_break(u)).collect(), r.split(|&u| is_break(u)).collect());
    let mut out = vec![];
    let mut at = e.start;
    for (so, sr) in os.iter().zip(rs.iter()) {
        if so != sr {
            let mut p = 0;
            while p < so.len() && p < sr.len() && so[p] == sr[p] {
                p += 1;
            }
            let mut q = 0;
            while q < so.len() - p && q < sr.len() - p && so[so.len() - 1 - q] == sr[sr.len() - 1 - q] {
                q += 1;
            }
            // Never inside a surrogate pair.
            while p > 0 && (0xDC00..0xE000).contains(&so.get(p).copied().unwrap_or(0)) {
                p -= 1;
            }
            while q > 0 && (0xDC00..0xE000).contains(&so.get(so.len() - q).copied().unwrap_or(0)) {
                q -= 1;
            }
            out.push(Edit { start: at + p, end: at + so.len() - q, original: from_utf16(&so[p..so.len() - q]), replacement: from_utf16(&sr[p..sr.len() - q]) });
        }
        at += so.len() + 1;
    }
    out.reverse();
    out
}

/// `e` grown to whole user-perceived characters (a Tibetan stack, an emoji, a letter with its
/// marks): apps select and count those whole, so a range can only start and end between them.
fn to_clusters(text: &[u16], e: &Edit) -> Edit {
    use unicode_segmentation::UnicodeSegmentation;
    // Lossy decoding keeps lengths: a lone surrogate becomes U+FFFD, also one unit.
    let s = from_utf16(text);
    let mut bounds = vec![0usize];
    for g in s.graphemes(true) {
        bounds.push(bounds[bounds.len() - 1] + g.encode_utf16().count());
    }
    let gs = bounds.iter().copied().filter(|&b| b <= e.start).max().unwrap_or(0);
    let ge = bounds.iter().copied().filter(|&b| b >= e.end).min().unwrap_or(text.len());
    if (gs, ge) == (e.start, e.end) || ge > text.len() {
        return e.clone();
    }
    Edit {
        start: gs,
        end: ge,
        original: from_utf16(&text[gs..ge]),
        replacement: format!("{}{}{}", from_utf16(&text[gs..e.start]), e.replacement, from_utf16(&text[e.end..ge])),
    }
}

fn widen(text: &[u16], e: &Edit) -> Edit {
    let nl = '\n' as u16;
    // Word breaks: spaces, and Tibetan's tsheg (་) and shad (།), which separate its syllables.
    let space = |u: u16| u == ' ' as u16 || u == '\t' as u16 || u == 0x0F0B || u == 0x0F0D || u == 0x0F0E;
    // Never into the line's list bullet: it can't be selected (see [marker_len]).
    let floor = { let c = content_start(text, e.start); if c <= e.start { c } else { line_start(text, e.start) } };
    let (mut s, mut end) = (e.start, e.end);
    while end - s < MIN_FIND_UNITS {
        let (s0, e0) = (s, end);
        // One word (and the spaces before it) to the left, then one to the right; never past a line.
        while s > floor && space(text[s - 1]) {
            s -= 1;
        }
        while s > floor && !space(text[s - 1]) && text[s - 1] != nl {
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
    // At the start of a line's words the character before is a line break or a list bullet, which
    // can't be selected in a rich editor: the one after is taken then.
    let at_line_start = e.start <= content_start(text, e.start) && e.end < text.len() && !is_break(text[e.end]);
    if e.start > 0 && !at_line_start {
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

/// Where `r` starts in the text read from `doc` (UTF-16 units): the length of the text before it.
/// The one count every app gets right: Chromium's `FindText` ranges and its character moves are off
/// by one for every list bullet and empty paragraph before them, but the text before a range is
/// read exactly as the field's text is.
fn offset_in(doc: &UITextRange, r: &UITextRange) -> Option<usize> {
    let before = clone_range(doc)?;
    before.move_endpoint_by_range(TextPatternRangeEndpoint::End, r, TextPatternRangeEndpoint::Start).ok()?;
    Some(before.get_text(MAX_CHARS + 1).ok()?.encode_utf16().count())
}

/// Grows the empty range `r` character by character until it holds exactly `want`.
fn grow_exact(r: &UITextRange, want: &[u16]) -> bool {
    for _ in 0..=want.len() {
        if r.move_endpoint_by_unit(TextPatternRangeEndpoint::End, TextUnit::Character, 1).ok() != Some(1) {
            return false;
        }
        let got = utf16(&r.get_text(-1).unwrap_or_default());
        if got == want {
            return true;
        }
        if got.len() >= want.len() || !want.starts_with(&got) {
            return false;
        }
    }
    false
}

/// `found` (a `FindText` match of `needle`) moved to where `needle` starts at `at` units into the
/// text: as is, or shifted by up to [MAX_DRIFT] characters. Only a range that holds exactly
/// `needle` and has exactly `at` units of text before it counts, so a nearby repeat of the same
/// words is never taken for it.
fn align_at(doc: &UITextRange, found: UITextRange, needle: &str, at: usize) -> Option<UITextRange> {
    let want = utf16(needle);
    if utf16(&found.get_text(-1).unwrap_or_default()) == want && offset_in(doc, &found) == Some(at) {
        return Some(found);
    }
    // Rebuilt from the match's start (Chromium's match of a line's last words takes the line break
    // along), then shifted: its matches come late, one character per bullet or empty paragraph
    // before them.
    for d in std::iter::once(0).chain((1..=MAX_DRIFT).flat_map(|d| [-d, d])) {
        let r = clone_range(&found)?;
        let _ = r.move_endpoint_by_range(TextPatternRangeEndpoint::End, &found, TextPatternRangeEndpoint::Start);
        if r.move_endpoint_by_unit(TextPatternRangeEndpoint::Start, TextUnit::Character, d).ok()? != d {
            continue;
        }
        let _ = r.move_endpoint_by_range(TextPatternRangeEndpoint::End, &r, TextPatternRangeEndpoint::Start);
        if grow_exact(&r, &want) && offset_in(doc, &r) == Some(at) {
            log::debug!("match realigned by {d} characters");
            return Some(r);
        }
    }
    None
}

/// `r`, which holds UTF-16 [ws, we) of `text`, narrowed to [s, e) inside it, by moving its ends
/// a character at a time (no counting: apps count Tibetan stacks and other clusters their own way).
fn narrow(doc: &UITextRange, r: UITextRange, text: &[u16], (ws, we): (usize, usize), (s, e): (usize, usize)) -> Option<UITextRange> {
    if (s, e) == (ws, we) {
        return Some(r);
    }
    let text_of = |r: &UITextRange| utf16(&r.get_text(-1).unwrap_or_default());
    let tail = &text[s..we];
    // A few spare moves: Chromium has empty "characters" around list bullets.
    for _ in 0..(s - ws) + 4 {
        let got = text_of(&r);
        if got == tail || got.len() < tail.len() {
            break;
        }
        if r.move_endpoint_by_unit(TextPatternRangeEndpoint::Start, TextUnit::Character, 1).ok()? != 1 {
            return None;
        }
    }
    if text_of(&r) != tail {
        return None;
    }
    let want = &text[s..e];
    for _ in 0..(we - e) + 4 {
        let got = text_of(&r);
        if got == want || got.len() < want.len() {
            break;
        }
        if r.move_endpoint_by_unit(TextPatternRangeEndpoint::End, TextUnit::Character, -1).ok()? != -1 {
            return None;
        }
    }
    (text_of(&r) == want && offset_in(doc, &r) == Some(s)).then_some(r)
}

/// The range that holds exactly UTF-16 [start, end) of `text` (the field's text as read from `doc`),
/// checked by its text and by the length of the text before it. Found with neighbouring words
/// (enough to be found by `FindText`), then narrowed to the spot. None when it is not there.
fn locate_exact(doc: &UITextRange, text: &[u16], start: usize, end: usize) -> Option<UITextRange> {
    if start >= end || end > text.len() {
        return None;
    }
    let spot = Edit { start, end, original: from_utf16(&text[start..end]), replacement: String::new() };
    let wide = widen(text, &spot);
    let n = occurrences_before(text, &utf16(&wide.original), wide.start);
    let found = find_nth(doc, &wide.original, n)?;
    let range = align_at(doc, found, &wide.original, wide.start)?;
    narrow(doc, range, text, (wide.start, wide.end), (start, end))
}

/// The edits to write for `edits` (each on the text the one before left): a change that keeps
/// its line breaks is split into one edit per line ([split_lines]), each with the index of the
/// edit it came from. A whole new version (Rewrite, Translate) stays whole.
fn plan_edits(text: &[u16], edits: &[Edit], truncated: bool) -> Vec<(usize, Edit)> {
    let mut len = text.len();
    let mut out = vec![];
    for (i, e) in edits.iter().enumerate() {
        let whole = e.start == 0 && e.end == len && !truncated;
        if whole {
            out.push((i, e.clone()));
        } else {
            out.extend(split_lines(e).into_iter().map(|p| (i, p)));
        }
        len = (len + utf16(&e.replacement).len()).saturating_sub(e.end.saturating_sub(e.start));
    }
    out
}

/// Whether every planned edit lies before the one written ahead of it, so all their offsets hold in
/// the text as it is before the first one is written (and all can be checked before any is).
fn back_to_front(plan: &[(usize, Edit)]) -> bool {
    plan.windows(2).all(|w| w[1].1.end <= w[0].1.start)
}

/// Underlines drawn at most, and fixes looked for at most (each costs a few `FindText` calls per
/// poll). Only found (on-screen) ones count as drawn, so fixes scrolled out of view never take the
/// place of ones that show.
const MAX_MARKS: usize = 100;
const MAX_SEARCHED: usize = 200;

/// What `find` shows of `spots`, within the two limits above.
fn locate_spots(spots: &[(u32, usize, usize)], find: impl FnMut(&(u32, usize, usize)) -> Option<(u32, Vec<Rect>)>) -> Vec<(u32, Vec<Rect>)> {
    spots.iter().take(MAX_SEARCHED).filter_map(find).take(MAX_MARKS).collect()
}

/// One write: `edit` on the text, made for the planned edits `parts` (index of the caller's edit,
/// and the edit). Two or more parts are a merged span of one line, which goes in by paste.
#[derive(Debug, Clone, PartialEq, Eq)]
struct Planned {
    edit: Edit,
    parts: Vec<(usize, Edit)>,
}

impl Planned {
    fn single(i: usize, edit: Edit) -> Planned {
        Planned { parts: vec![(i, edit.clone())], edit }
    }
    fn merged(&self) -> bool {
        self.parts.len() > 1
    }
}

/// Whether [start, end) of `text` may go in as one paste: one line, not too long, and no embedded
/// object (a picture or a mention, U+FFFC) that a paste of plain text would remove.
fn mergeable(text: &[u16], start: usize, end: usize) -> bool {
    start <= end && end <= text.len() && end - start <= MAX_MERGE_UNITS && !text[start..end].iter().any(|&u| is_break(u) || u == 0xFFFC)
}

/// The planned edits with those on one line merged into one span, from the first change on the
/// line to the last (never across a line break). Only for a back-to-front plan, whose offsets all
/// hold in `text`. The words between the changes are put back as they are.
fn merge_lines(text: &[u16], plan: &[(usize, Edit)]) -> Vec<Planned> {
    if !back_to_front(plan) {
        return plan.iter().map(|(i, e)| Planned::single(*i, e.clone())).collect();
    }
    let fits = |e: &Edit| e.start <= e.end && e.end <= text.len() && text[e.start..e.end] == *utf16(&e.original) && !e.replacement.contains(['\n', '\r']);
    let mut out: Vec<Planned> = vec![];
    for (i, e) in plan {
        if let Some(last) = out.last_mut() {
            let end = last.edit.end;
            if fits(e) && last.parts.iter().all(|(_, p)| fits(p)) && mergeable(text, e.start, end) {
                last.parts.push((*i, e.clone()));
                let mut replacement = text[e.start..end].to_vec();
                // Last part first: the offsets of the ones before it stay as they are.
                for (_, p) in &last.parts {
                    replacement.splice(p.start - e.start..p.end - e.start, utf16(&p.replacement));
                }
                last.edit = Edit { start: e.start, end, original: from_utf16(&text[e.start..end]), replacement: from_utf16(&replacement) };
                continue;
            }
        }
        out.push(Planned::single(*i, e.clone()));
    }
    out
}

/// What [write_plan] needs from the field (the tests use a fake one).
trait Target {
    /// Whether `e`, on `text` (the field's text now), can be found and selected. Nothing is sent.
    fn can_write(&mut self, text: &[u16], e: &Edit) -> Result<bool, WriteError>;
    /// Selects `e`'s spot, checks the selection holds exactly it, and sends the replacement
    /// (pasted when `paste`), without waiting for it to show. Returns the edit as written.
    fn put(&mut self, text: &[u16], e: &Edit, paste: bool, sent: &mut bool) -> Result<Edit, Step>;
    /// The field's text once it shows `expected` or stops changing, and whether it shows it.
    fn settled(&mut self, expected: &str) -> (Option<String>, bool);
}

fn applied(text: &[u16], e: &Edit) -> Vec<u16> {
    let mut out = text[..e.start].to_vec();
    out.extend(utf16(&e.replacement));
    out.extend_from_slice(&text[e.end..]);
    out
}

/// A unit as apps may rewrite it without changing its length: curly quotes and no-break spaces.
fn plain(u: u16) -> u16 {
    match u {
        0x2018 | 0x2019 | 0x02BC => '\'' as u16,
        0x201C | 0x201D => '"' as u16,
        0x00A0 => ' ' as u16,
        other => other,
    }
}

fn plain_eq(a: &[u16], b: &[u16]) -> bool {
    a.len() == b.len() && a.iter().zip(b).all(|(x, y)| plain(*x) == plain(*y))
}

/// The edit that repairs a write of `e` (on `working`) that came out wrong, the field showing
/// `now`: only when everything around the spot is as it was and what stands there is made of
/// nothing but the old and new words (else it may be the user's own typing, which stays).
fn repair(working: &[u16], now: &[u16], e: &Edit) -> Option<Edit> {
    let (before, after) = (&working[..e.start], &working[e.end..]);
    if (before.is_empty() && after.is_empty()) || now.len() < before.len() + after.len() {
        return None;
    }
    let tail = now.len() - after.len();
    if !plain_eq(&now[..before.len()], before) || !plain_eq(&now[tail..], after) {
        return None;
    }
    let middle = &now[before.len()..tail];
    let (old, new) = (utf16(&e.original), utf16(&e.replacement));
    let ours = |u: &u16| !is_break(*u) && old.iter().chain(&new).any(|&k| plain(k) == plain(*u));
    if middle.len() > old.len() + new.len() || !middle.iter().all(ours) {
        return None;
    }
    Some(Edit { start: e.start, end: e.start + middle.len(), original: from_utf16(middle), replacement: e.original.clone() })
}

/// Writes `e` on `text` and says whether the field then shows `expected`.
fn put_and_see(target: &mut dyn Target, text: &[u16], e: &Edit, paste: bool, expected: &[u16], sent: &mut bool) -> bool {
    target.put(text, e, paste, sent).is_ok() && target.settled(&from_utf16(expected)).1
}

/// Puts the text from before the write back, working from what the field really shows: first the
/// spot of the write that failed (see [repair]), then the writes already in, last first. True when
/// the field shows the old text again. Anything unexpected stops it, and the user's Undo stays.
fn take_back(target: &mut dyn Target, working: &[u16], failed: Option<&Planned>, written: &[(Edit, bool)], sent: &mut bool) -> bool {
    // No text is expected here: this waits until the field stops changing.
    let (Some(now), _) = target.settled("\0") else { return false };
    if !same_text(&now, &from_utf16(working)) {
        let Some(failed) = failed else { return false };
        let now = utf16(&now);
        let Some(back) = repair(working, &now, &failed.edit) else { return false };
        if !put_and_see(target, &now, &back, failed.merged(), working, sent) {
            return false;
        }
    }
    let mut now = working.to_vec();
    for (w, paste) in written.iter().rev() {
        let back = Edit { start: w.start, end: w.start + utf16(&w.replacement).len(), original: w.replacement.clone(), replacement: w.original.clone() };
        let next = applied(&now, &back);
        if !put_and_see(target, &now, &back, *paste, &next, sent) {
            return false;
        }
        now = next;
    }
    true
}

/// The plan with every spot checked before anything goes in (all offsets hold in `first` when the
/// plan goes back to front, as Accept all and Undo make it; else only the first can be checked). A
/// merged span that can't be selected is split back into its fixes. [WriteError::Unwritable] names
/// the edits that can't be made.
fn checked_plan(target: &mut dyn Target, first: &[u16], plan: Vec<Planned>, truncated: bool) -> Result<Vec<Planned>, WriteError> {
    if plan.len() == 1 && !plan[0].merged() {
        return Ok(plan);
    }
    let ordered = plan.windows(2).all(|w| w[1].edit.end <= w[0].edit.start);
    let (mut out, mut bad) = (vec![], vec![]);
    for (n, p) in plan.into_iter().enumerate() {
        let whole = p.edit.start == 0 && p.edit.end == first.len() && !truncated;
        if (n > 0 && !ordered) || (whole && !p.merged()) || target.can_write(first, &p.edit)? {
            out.push(p);
            continue;
        }
        if !p.merged() {
            bad.extend(p.parts.iter().map(|(i, _)| *i));
            continue;
        }
        for (i, e) in p.parts {
            if target.can_write(first, &e)? {
                out.push(Planned::single(i, e));
            } else {
                bad.push(i);
            }
        }
    }
    bad.sort_unstable();
    bad.dedup();
    if bad.is_empty() {
        Ok(out)
    } else {
        Err(WriteError::Unwritable(bad))
    }
}

/// Which of `edits` (back to front, all offsets in `first`) a field showing `now` holds: every spot
/// shows either its old words or its new ones, and everything between the spots is as it was
/// (the app's own quotes and no-break spaces allowed, and any trailing whitespace). None when the
/// field shows anything else (a garbled spot, the user's typing) or could be read two ways.
fn reconcile(first: &[u16], edits: &[Edit], now: &[u16]) -> Option<Vec<bool>> {
    // Front to back from here on.
    let spots: Vec<&Edit> = edits.iter().rev().collect();
    let mut end = 0;
    for e in &spots {
        if e.start < end || e.end < e.start || e.end > first.len() || !plain_eq(&first[e.start..e.end], &utf16(&e.original)) {
            return None;
        }
        end = e.end;
    }
    let new_first = parse_spots(first, &spots, now, true)?;
    // Both readings must agree: a spot whose old and new words both fit is not known.
    if parse_spots(first, &spots, now, false)? != new_first {
        return None;
    }
    Some(new_first.into_iter().rev().collect())
}

/// [reconcile]'s reading of `now`, front to back, trying each spot's new words first when
/// `new_first`.
fn parse_spots(first: &[u16], spots: &[&Edit], now: &[u16], new_first: bool) -> Option<Vec<bool>> {
    fn trim(v: &[u16]) -> &[u16] {
        let blank = |u: u16| matches!(u, 0x20 | 0x09 | 0x0A | 0x0D | 0xA0);
        let mut n = v.len();
        while n > 0 && blank(v[n - 1]) {
            n -= 1;
        }
        &v[..n]
    }
    fn go(first: &[u16], spots: &[&Edit], now: &[u16], new_first: bool, i: usize, pos: usize, from: usize, dead: &mut std::collections::HashSet<(usize, usize)>) -> Option<Vec<bool>> {
        if dead.contains(&(i, pos)) {
            return None;
        }
        let rest = &now[pos..];
        let Some(e) = spots.get(i) else {
            return plain_eq(trim(rest), trim(&first[from..])).then(Vec::new);
        };
        let gap = &first[from..e.start];
        if rest.len() < gap.len() || !plain_eq(&rest[..gap.len()], gap) {
            dead.insert((i, pos));
            return None;
        }
        let at = pos + gap.len();
        let (old, new) = (utf16(&e.original), utf16(&e.replacement));
        let choices = if new_first { [(true, &new), (false, &old)] } else { [(false, &old), (true, &new)] };
        for (is_new, words) in choices {
            if now.len() - at >= words.len() && plain_eq(&now[at..at + words.len()], words) {
                if let Some(mut tail) = go(first, spots, now, new_first, i + 1, at + words.len(), e.end, dead) {
                    // A fix that changes nothing is in either way.
                    tail.insert(0, is_new || old == new);
                    return Some(tail);
                }
            }
        }
        dead.insert((i, pos));
        None
    }
    go(first, spots, now, new_first, 0, 0, 0, &mut std::collections::HashSet::new())
}

/// The planned edits not in the field yet (`held[k]` false), at their places in `now` (which holds
/// the others): back to front, each `original` as `now` shows it.
fn remaining_on(now: &[u16], pieces: &[(usize, Edit)], held: &[bool]) -> Vec<(usize, Edit)> {
    let mut shift: isize = 0;
    let mut out = vec![];
    for (k, (i, e)) in pieces.iter().enumerate().rev() {
        let grown = utf16(&e.replacement).len() as isize - (e.end - e.start) as isize;
        if held[k] {
            shift += grown;
            continue;
        }
        let (Some(start), Some(end)) = (e.start.checked_add_signed(shift), e.end.checked_add_signed(shift)) else { return vec![] };
        let Some(words) = now.get(start..end) else { return vec![] };
        out.push((*i, Edit { start, end, original: from_utf16(words), replacement: e.replacement.clone() }));
    }
    out.reverse();
    out
}

/// What a write that could not be made whole tells the caller, the field showing `now` with the
/// planned edits `held`: nothing changed, or exactly which of the caller's edits went in (each
/// one whole), or [WriteError::Partial] when one of them went in only in part.
fn outcome(err: WriteError, pieces: &[(usize, Edit)], held: &[bool], now: &[u16]) -> WriteError {
    if !held.iter().any(|&h| h) {
        return match err {
            WriteError::Partial(_) | WriteError::Partly { .. } => WriteError::Failed("The app didn't accept the change.".into()),
            other => other,
        };
    }
    let mut applied: Vec<usize> = vec![];
    let mut split = false;
    let mut callers: Vec<usize> = pieces.iter().map(|(i, _)| *i).collect();
    callers.sort_unstable();
    callers.dedup();
    for i in callers {
        let mine: Vec<bool> = pieces.iter().zip(held).filter(|((j, _), _)| *j == i).map(|(_, &h)| h).collect();
        if mine.iter().all(|&h| h) {
            applied.push(i);
        } else if mine.iter().any(|&h| h) {
            split = true;
        }
    }
    if split {
        WriteError::Partial(from_utf16(now))
    } else {
        WriteError::Partly { now: from_utf16(now), applied }
    }
}

/// Why one pass over a plan stopped before its end.
struct Stopped {
    err: WriteError,
    /// Set when the field shows something [reconcile] can't read: what went in, to take it back.
    garbled: Option<(Vec<u16>, Option<Planned>, Vec<(Edit, bool)>)>,
}

/// One pass over `plan` (back to front) on a field showing `working`, for the batch `pieces` on
/// `first`. A spot the app won't select is skipped (nothing was sent for it, and the spots before
/// it keep their places); a write that doesn't show as expected once the field settles is judged
/// by what the field shows ([reconcile]), and the pass goes on from there. It stops when focus
/// leaves the field, or when the field shows something that is neither the old nor the new words.
fn write_pass(target: &mut dyn Target, first: &[u16], pieces: &[(usize, Edit)], mut working: Vec<u16>, plan: Vec<Planned>, sent: &mut bool, unplaceable: &mut Vec<usize>) -> Result<(), Stopped> {
    let edits: Vec<Edit> = pieces.iter().map(|(_, e)| e.clone()).collect();
    let mut written: Vec<(Edit, bool)> = vec![];
    for p in &plan {
        let (err, failed) = match target.put(&working, &p.edit, p.merged(), sent) {
            Ok(w) => {
                let next = applied(&working, &w);
                // Keys are queued: selecting the next spot before they land would type into it.
                let (read, shows) = target.settled(&from_utf16(&next));
                if shows {
                    // What the app really shows (a no-break space, its own quotes) is what the
                    // next spot is found in.
                    working = read.map(|r| utf16(&r)).filter(|r| r.len() == next.len()).unwrap_or(next);
                    written.push((w, p.merged()));
                    continue;
                }
                // The edit as written, which may hold neighbouring words too.
                (WriteError::Failed("The app changed the text differently than expected.".into()), Some(Planned { edit: w, parts: p.parts.clone() }))
            }
            Err(Step::Unplaceable) => {
                log::debug!("write: a spot the app won't select now is left for the second try");
                unplaceable.extend(p.parts.iter().map(|(i, _)| *i));
                continue;
            }
            Err(Step::Write(WriteError::FieldGone)) => return Err(Stopped { err: WriteError::FieldGone, garbled: None }),
            Err(Step::Write(e)) => (e, Some(p.clone())),
        };
        // Not what was expected (yet): what does the field show now?
        let (read, _) = target.settled("\0");
        if let Some(now) = read.map(|r| utf16(&r)).filter(|now| reconcile(first, &edits, now).is_some()) {
            log::debug!("write: a spot did not show as expected; going on from what the field shows");
            working = now;
            continue;
        }
        return Err(Stopped { err, garbled: Some((working, failed, written)) });
    }
    Ok(())
}

/// Makes the planned edits `pieces` (each with the index of the caller's edit it is for) on a
/// field showing `first`, as one batch:
///
/// 1. every spot is checked before anything goes in; a change that can't be made whole is refused
///    ([WriteError::Unwritable]) with nothing written;
/// 2. the spots are written back to front, so each one's offsets hold whatever the app does with
///    the ones after it;
/// 3. the field is read again and [reconcile]d with the plan: the spots not in yet (an app that
///    fell behind, a selection it would not make) are written once more at their places in the
///    text as it is now;
/// 4. read again: all in is done; else the caller learns exactly which of its edits are in
///    ([WriteError::Partly]), so the text is never half-changed without the app and Yigly agreeing
///    on what it holds.
///
/// Only a field showing something that is neither the old nor the new words falls back to taking
/// back what went in ([take_back]), then [WriteError::Partial] if that fails too. `sent` turns
/// true once any key or paste went to the field.
fn write_plan(target: &mut dyn Target, first: Vec<u16>, pieces: Vec<(usize, Edit)>, truncated: bool, sent: &mut bool) -> Result<(), WriteError> {
    let plan = checked_plan(target, &first, merge_lines(&first, &pieces), truncated)?;
    if !back_to_front(&pieces) {
        // Offsets that hold only one after the other (never made by Accept all or Undo): written
        // as they come, and taken back if one fails.
        return write_in_order(target, first, plan, sent);
    }
    let edits: Vec<Edit> = pieces.iter().map(|(_, e)| e.clone()).collect();
    let after = edits.iter().fold(first.clone(), |t, e| applied(&t, e));
    let (mut working, mut plan) = (first.clone(), plan);
    let mut err = WriteError::Failed("The app didn't accept the change.".into());
    for round in 0..2 {
        // The caller's edits whose spot the app would not select in this pass.
        let mut unplaceable = vec![];
        let gone = match write_pass(target, &first, &pieces, working.clone(), plan, sent, &mut unplaceable) {
            Ok(()) => false,
            Err(Stopped { err: e, garbled: Some((at, failed, written)) }) => {
                if *sent && take_back(target, &at, failed.as_ref(), &written, sent) {
                    log::info!("write failed half-way; what went in was taken back");
                    return Err(outcome(e, &pieces, &vec![false; pieces.len()], &first));
                }
                return Err(e);
            }
            Err(Stopped { err: e, garbled: None }) => {
                err = e;
                true
            }
        };
        // Verified by reading the field again, never taken on trust.
        let (read, shows) = target.settled(&from_utf16(&after));
        if shows {
            return Ok(());
        }
        let Some(now) = read.map(|r| utf16(&r)) else { return Err(err) };
        let Some(held) = reconcile(&first, &edits, &now) else {
            log::warn!("write: the field shows something other than the old or new words");
            return Err(if *sent { WriteError::Partial(from_utf16(&now)) } else { err });
        };
        if held.iter().all(|&h| h) {
            return Ok(());
        }
        if !gone && !unplaceable.is_empty() && matches!(err, WriteError::Failed(_)) {
            // As when a spot fails its check before anything is written.
            unplaceable.sort_unstable();
            unplaceable.dedup();
            err = WriteError::Unwritable(unplaceable);
        }
        if gone || round == 1 {
            log::info!("write: {} of {} spots in after {} tries", held.iter().filter(|&&h| h).count(), held.len(), round + 1);
            return Err(outcome(err, &pieces, &held, &now));
        }
        // Once more, for the spots not in yet.
        let rest = remaining_on(&now, &pieces, &held);
        plan = merge_lines(&now, &rest);
        working = now;
    }
    Err(err)
}

/// Writes `plan` in order on a field showing `first`; when a write fails half-way, what went in is
/// taken back.
fn write_in_order(target: &mut dyn Target, first: Vec<u16>, plan: Vec<Planned>, sent: &mut bool) -> Result<(), WriteError> {
    let mut working = first;
    let mut written: Vec<(Edit, bool)> = vec![];
    for p in &plan {
        let indices = || p.parts.iter().map(|(i, _)| *i).collect::<Vec<_>>();
        let (err, failed) = match target.put(&working, &p.edit, p.merged(), sent) {
            Ok(w) => {
                let next = applied(&working, &w);
                // Keys are queued: selecting the next spot before they land would type into it.
                let (read, shows) = target.settled(&from_utf16(&next));
                if shows {
                    // What the app really shows (a no-break space, its own quotes) is what the
                    // next spot is found in.
                    working = read.map(|r| utf16(&r)).filter(|r| r.len() == next.len()).unwrap_or(next);
                    written.push((w, p.merged()));
                    continue;
                }
                // The edit as written, which may hold neighbouring words too.
                let failed = Planned { edit: w, parts: p.parts.clone() };
                (WriteError::Failed("The app changed the text differently than expected.".into()), Some(failed))
            }
            Err(Step::Unplaceable) if !*sent => return Err(WriteError::Unwritable(indices())),
            Err(Step::Unplaceable) => (WriteError::Unwritable(indices()), None),
            Err(Step::Write(e)) => (e, Some(p.clone())),
        };
        if *sent && take_back(target, &working, failed.as_ref(), &written, sent) {
            log::info!("write failed half-way; what went in was taken back");
            return Err(match err {
                WriteError::Partial(_) => WriteError::Failed("The app didn't accept the change.".into()),
                other => other,
            });
        }
        return Err(err);
    }
    Ok(())
}

/// The field of `cur`, written through UI Automation.
struct UiaTarget<'a> {
    access: &'a UiaTextAccess,
    cur: &'a Current,
    pattern: UITextPattern,
    method: WriteMethod,
}

impl Target for UiaTarget<'_> {
    fn can_write(&mut self, text: &[u16], e: &Edit) -> Result<bool, WriteError> {
        let (access, cur) = (self.access, self.cur);
        let doc = doc_from(&self.pattern, cur.window);
        let ok = access.place(cur, &self.pattern, text, e).is_some_and(|(range, w)| access.select_checked(&self.pattern, doc.as_ref(), &range, &w.original));
        if access.on_target(cur) {
            Ok(ok)
        } else {
            Err(WriteError::FieldGone)
        }
    }

    fn put(&mut self, text: &[u16], e: &Edit, paste: bool, sent: &mut bool) -> Result<Edit, Step> {
        let (access, cur) = (self.access, self.cur);
        // A whole new version (Rewrite, Translate): select everything and paste it.
        if e.start == 0 && e.end == text.len() && !cur.truncated {
            let doc = self.pattern.get_document_range().map_err(|err| Step::Write(WriteError::Failed(err.to_string())))?;
            doc.select().map_err(|err| Step::Write(WriteError::Failed(err.to_string())))?;
            sleep(Duration::from_millis(30));
            if !access.on_target(cur) {
                return Err(Step::Write(WriteError::FieldGone));
            }
            *sent = true;
            // The field must still show exactly the text this replaces: what the user typed since stays.
            let before = from_utf16(text);
            let ready = || access.on_target(cur) && shows_now(&cur.element, cur.window, &before, false);
            paste_text(&e.replacement, ready, || shows_now(&cur.element, cur.window, &e.replacement, false)).map_err(Step::Write)?;
            self.method = WriteMethod::Clipboard;
            return Ok(e.clone());
        }
        let (range, w) = access.place(cur, &self.pattern, text, e).ok_or(Step::Unplaceable)?;
        let doc = doc_from(&self.pattern, cur.window);
        if !access.select_checked(&self.pattern, doc.as_ref(), &range, &w.original) {
            log::debug!("the app did not select {} units at {}", w.end - w.start, w.start);
            return Err(Step::Unplaceable);
        }
        if !access.on_target(cur) {
            return Err(Step::Write(WriteError::FieldGone));
        }
        let expected = from_utf16(&applied(text, &w));
        // Enter in a chat box would send the message, and a typed control character acts as a
        // key (U+0008 is Backspace): line breaks, tabs and other hidden characters go in by paste.
        let mode = write_mode(cur.paste_only || paste, &w.replacement);
        // Asked right before the input goes out: still this field, and still exactly these words
        // selected (a click elsewhere in the field would move the paste there).
        let pattern = &self.pattern;
        let ready = || access.on_target(cur) && selected_text(pattern).is_some_and(|t| utf16(&t) == utf16(&w.original));
        if mode != Keys::Paste {
            if !ready() {
                return Err(Step::Unplaceable);
            }
            *sent = true;
        }
        // A deletion is the Delete key everywhere: pasting nothing would change nothing.
        let ok = mode != Keys::Paste && type_text(&w.replacement, || access.on_target(cur));
        if !ok && mode != Keys::Paste && !access.on_target(cur) {
            // Focus moved away while typing: nothing more goes out (the caller reads the field
            // again to see what went in).
            return Err(Step::Write(WriteError::FieldGone));
        }
        if !ok && mode == Keys::Delete {
            return Err(Step::Write(WriteError::Failed("The app didn't accept the change.".into())));
        }
        if !ok {
            *sent = true;
            paste_text(&w.replacement, ready, || shows_now(&cur.element, cur.window, &expected, cur.truncated)).map_err(Step::Write)?;
            self.method = WriteMethod::Clipboard;
        }
        Ok(w)
    }

    fn settled(&mut self, expected: &str) -> (Option<String>, bool) {
        settled_text(&self.cur.element, self.cur.window, expected, self.cur.truncated)
    }
}

/// The text of the first selected range.
fn selected_text(pattern: &UITextPattern) -> Option<String> {
    pattern.get_selection().ok()?.into_iter().next()?.get_text(-1).ok()
}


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

    /// Where `e` (on `working`, the field's text now) is in the field: the range to select and the
    /// edit as it will be written there. The spot itself when the app lets it be found exactly,
    /// else the spot with neighbouring words (typed back unchanged). None when it can't be found
    /// exactly, or when writing it would touch a list bullet the app draws.
    fn place(&self, cur: &Current, pattern: &UITextPattern, working: &[u16], e: &Edit) -> Option<(UITextRange, Edit)> {
        if e.end > working.len() || working[e.start..e.end] != *utf16(&e.original) {
            return None;
        }
        let e = to_clusters(working, &with_neighbour(working, e));
        if e.start >= e.end || (cur.rich && touches_marker(working, &e)) {
            log::debug!("place: {} units at {} can't be written here", e.end.saturating_sub(e.start), e.start);
            return None;
        }
        // A long document read from window on: offsets are counted from there too.
        let doc = doc_from(pattern, cur.window)?;
        if let Some(r) = locate_exact(&doc, working, e.start, e.end) {
            return Some((r, e));
        }
        let w = widen(working, &e);
        if (w.start, w.end) != (e.start, e.end) && !(cur.rich && touches_marker(working, &w)) {
            if let Some(r) = locate_exact(&doc, working, w.start, w.end) {
                return Some((r, w));
            }
        }
        log::debug!("place: {} units at {} not found", e.end - e.start, e.start);
        None
    }

    /// Selects `range` and checks the app really selected it. Apps ignore a selection they can't
    /// make (Chromium keeps the old one when a range starts on a list bullet): typing then would go
    /// wherever the caret was.
    fn select_checked(&self, pattern: &UITextPattern, doc: Option<&UITextRange>, range: &UITextRange, original: &str) -> bool {
        if range.select().is_err() {
            return false;
        }
        sleep(Duration::from_millis(30));
        let Some(sel) = pattern.get_selection().ok().and_then(|v| v.into_iter().next()) else { return false };
        // Nothing is written over words other than the expected ones.
        if utf16(&sel.get_text(-1).unwrap_or_default()) != utf16(original) {
            return false;
        }
        // Some apps answer Compare with a copy of the range: the same text at the same place is it.
        sel.compare(range).unwrap_or(false) || doc.is_some_and(|d| offset_in(d, &sel).is_some() && offset_in(d, &sel) == offset_in(d, range))
    }

    /// Writes `edits` (each on the text the one before left) by selecting each spot and typing or
    /// pasting its replacement, back to front, the changes of one line as one paste (see
    /// [write_plan]). `sent` turns true once any key or paste went to the field (then a failure may
    /// leave it half-changed: see [super::after_failure]).
    fn select_and_write(&self, cur: &Current, before: &str, edits: &[Edit], sent: &mut bool) -> Result<WriteMethod, WriteError> {
        let pattern = cur.element.get_pattern::<UITextPattern>().map_err(|_| WriteError::Failed("This field can't be edited by Yigly.".into()))?;
        let first = utf16(before);
        let plan = plan_edits(&first, edits, cur.truncated);
        self.focus_target(cur);
        // Keys go to whatever is in front: if focus moved, nothing is sent.
        if !self.on_target(cur) {
            return Err(WriteError::FieldGone);
        }
        let mut target = UiaTarget { access: self, cur, pattern, method: WriteMethod::Typed };
        let result = write_plan(&mut target, first, plan, cur.truncated, sent);
        if let Err(WriteError::Unwritable(bad)) = &result {
            log::info!("write refused: {} of {} edits can't be made here", bad.len(), edits.len());
        }
        result.map(|()| target.method)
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
        let rich = el.get_control_type().ok() != Some(ControlType::Edit);
        self.current = Some(Current { key: key.clone(), element: el, hwnd, runtime_id: runtime, truncated, window, paste_only, rich });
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
        result.or_else(|e| {
            if !sent {
                return Err(e);
            }
            // Part of the change may be in the field: read it once it stops changing. A slow app
            // may have taken all of it after all; else the caller keeps Undo from what it shows.
            let (now, shows) = settled_text(&cur.element, cur.window, after, cur.truncated || now_truncated);
            if shows {
                return Ok(WriteMethod::Clipboard);
            }
            Err(super::after_failure(e, sent, before, now))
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
        locate_spots(spots, |&(id, start, end)| {
            if start > end || end > working.len() {
                return None;
            }
            locate_spot(&doc, &working, start, end).map(|rects| (id, rects))
        })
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

    // Owner report: the pill said 46 and the words past the 40th had no underline.
    #[test]
    fn every_fix_on_screen_gets_an_underline() {
        let spots = |n: u32| (0..n).map(|i| (i, 0, 1)).collect::<Vec<_>>();
        let shows = |id: u32| Some((id, vec![Rect::default()]));
        assert_eq!(locate_spots(&spots(46), |&(id, ..)| shows(id)).len(), 46);
        // Scrolled out of view (not found): they take no place from the ones that show.
        let drawn = locate_spots(&spots(180), |&(id, ..)| (id >= 150).then(|| shows(id)).flatten());
        assert_eq!(drawn.len(), 30);
        // The work per poll stays bounded.
        let mut asked = 0;
        assert!(locate_spots(&spots(1000), |_| {
            asked += 1;
            None
        })
        .is_empty());
        assert_eq!(asked, MAX_SEARCHED);
        assert_eq!(locate_spots(&spots(1000), |&(id, ..)| shows(id)).len(), MAX_MARKS);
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

    /// A Claude-app chat box as Chromium's UI Automation reads it: list bullets (and the space
    /// after them) come with the text, the empty paragraph after "base." does not.
    const CHAT: &str = "Two quick decisions:\n\u{2022} Cases per rule: 3 fixes.\n\u{25E6} yes good we can keep ur ideas.\nhere apply all is not working and also when ever the rule base.\nalso when i click";

    fn at(text: &str, word: &str) -> usize {
        utf16(&text[..text.find(word).unwrap()]).len()
    }

    #[test]
    fn neighbouring_words_never_take_a_list_bullet_along() {
        // Owner report: Accept on "yes" -> "Yes" typed "\u{25E6} Yes good we" into another line.
        // The bullet was taken along as a "word"; Chromium can't select a range starting on it,
        // kept the old selection, and the keys went wherever the caret was.
        let t = utf16(CHAT);
        let s = at(CHAT, "yes");
        let e = findable(&t, &Edit { start: s, end: s + 3, original: "yes".into(), replacement: "Yes".into() });
        assert_eq!(e.start, s, "{e:?}");
        assert!(!e.original.contains('\u{25E6}') && !e.original.starts_with(' '), "{e:?}");
        assert_eq!(from_utf16(&t[e.start..e.end]), e.original);
        // An insertion at the start of the item takes the next character, not the bullet's space.
        let n = with_neighbour(&t, &Edit { start: s, end: s, original: String::new(), replacement: "Oh ".into() });
        assert_eq!((n.start, n.original.as_str(), n.replacement.as_str()), (s, "y", "Oh y"));
        // Plain lines are unchanged.
        let a = at(CHAT, "also when i");
        assert_eq!(content_start(&t, a + 3), a);
    }

    #[test]
    fn a_write_over_a_list_bullet_is_refused() {
        let t = utf16(CHAT);
        let edit = |start: usize, end: usize, replacement: &str| Edit { start, end, original: from_utf16(&t[start..end]), replacement: replacement.into() };
        let yes = at(CHAT, "yes");
        assert!(!touches_marker(&t, &edit(yes, yes + 3, "Yes")));
        assert!(touches_marker(&t, &edit(yes - 2, yes + 3, "\u{25E6} Yes")), "the bullet itself");
        assert!(touches_marker(&t, &edit(yes - 1, yes + 3, " Yes")), "the bullet's space");
        assert!(touches_marker(&t, &edit(yes - 1, yes - 1, "x")), "an insertion inside the bullet");
        assert!(!touches_marker(&t, &edit(yes, yes, "Oh ")), "an insertion after it is fine");
        // Joining a line into the list item after it, or a list item into the next line.
        let ideas = at(CHAT, "ideas.");
        assert!(touches_marker(&t, &edit(ideas, ideas + 11, "ideas. here")));
        let colon = at(CHAT, "decisions:") + 10;
        assert!(touches_marker(&t, &edit(colon, colon + 1, " ")), "the line after starts with a bullet");
        // Across plain lines it is the line breaks' business, not the bullets'.
        let base = at(CHAT, "base.");
        assert!(!touches_marker(&t, &edit(base, base + 10, "base. Also")));
    }

    #[test]
    fn a_change_that_keeps_its_line_breaks_is_written_line_by_line() {
        // Undo used to write one diff from the first fix to the last, across the line breaks;
        // a rich editor turned that into one paragraph.
        let before = "keep ur ideas.\nhere apply\nwhen ever teh rule";
        let after = "keep your ideas.\nhere apply\nwhenever the rule";
        let t = utf16(before);
        let whole = Edit { start: 0, end: t.len(), original: before.into(), replacement: after.into() };
        let start = 5;
        let e = Edit { start, end: t.len(), original: from_utf16(&t[start..]), replacement: from_utf16(&utf16(after)[start..]) };
        let parts = split_lines(&e);
        assert!(parts.len() >= 2, "{parts:?}");
        for p in &parts {
            assert!(!p.original.contains('\n') && !p.replacement.contains('\n'), "{p:?}");
            assert_eq!(from_utf16(&t[p.start..p.end]), p.original);
        }
        assert!(parts.windows(2).all(|w| w[1].end <= w[0].start), "back to front");
        let mut out = before.to_string();
        for p in &parts {
            out = crate::issue::replace_range(&out, p.start, p.end, &p.replacement);
        }
        assert_eq!(out, after);
        // A change that adds or removes a line break stays as it is; a whole new version too.
        let join = Edit { start: 9, end: 16, original: "ideas.\nh".into(), replacement: "ideas. H".into() };
        assert_eq!(split_lines(&join), vec![join.clone()]);
        assert_eq!(plan_edits(&t, &[whole.clone()], false), vec![(0, whole)]);
        // Plans keep the index of the edit each part came from.
        let plan = plan_edits(&t, &[e.clone()], false);
        assert!(plan.iter().all(|(i, _)| *i == 0) && back_to_front(&plan));
    }

    /// A field that takes writes as told: `faults[n]` says what the n-th write really leaves there.
    struct Fake {
        field: String,
        /// For the n-th write: None as asked, Some(text) what is put there instead.
        faults: Vec<Option<&'static str>>,
        refuse: fn(&Edit) -> bool,
        /// (replacement, pasted) of every write.
        puts: Vec<(String, bool)>,
        /// For the n-th write: true when the app falls behind, so the write shows only after the
        /// field has been read once more (a busy Electron app).
        lag: Vec<bool>,
        pending: Option<String>,
        /// Spots the app won't select when it comes to writing (though it did when checked):
        /// `flaky` the first time only, `never` every time.
        flaky: fn(&Edit) -> bool,
        flaked: Vec<String>,
        never: fn(&Edit) -> bool,
    }

    impl Fake {
        fn new(field: &str) -> Fake {
            Fake { field: field.into(), faults: vec![], refuse: |_| false, puts: vec![], lag: vec![], pending: None, flaky: |_| false, flaked: vec![], never: |_| false }
        }
    }

    impl Target for Fake {
        fn can_write(&mut self, _: &[u16], e: &Edit) -> Result<bool, WriteError> {
            Ok(!(self.refuse)(e))
        }
        fn put(&mut self, text: &[u16], e: &Edit, paste: bool, sent: &mut bool) -> Result<Edit, Step> {
            let field = utf16(&self.field);
            // The writer must know what the field shows, and write only over what it expects.
            assert!(plain_eq(&field, text), "{:?} != {:?}", self.field, from_utf16(text));
            assert!(plain_eq(&field[e.start..e.end], &utf16(&e.original)));
            if (self.refuse)(e) || (self.never)(e) {
                return Err(Step::Unplaceable);
            }
            if (self.flaky)(e) && !self.flaked.contains(&e.original) {
                self.flaked.push(e.original.clone());
                return Err(Step::Unplaceable);
            }
            let n = self.puts.len();
            let fault = self.faults.get(n).copied().flatten();
            self.puts.push((e.replacement.clone(), paste));
            *sent = true;
            let put = Edit { replacement: fault.map_or_else(|| e.replacement.clone(), str::to_string), ..e.clone() };
            let next = from_utf16(&applied(&field, &put));
            if self.lag.get(n).copied().unwrap_or(false) {
                self.pending = Some(next);
            } else {
                self.field = next;
            }
            Ok(e.clone())
        }
        fn settled(&mut self, expected: &str) -> (Option<String>, bool) {
            let read = self.field.clone();
            // A write the app fell behind on shows after this read.
            if let Some(next) = self.pending.take() {
                self.field = next;
            }
            let shows = same_text(&read, expected);
            (Some(read), shows)
        }
    }

    /// Edits for these (word, replacement) on `text`, back to front as Accept all makes them.
    fn fixes(text: &str, words: &[(&str, &str)]) -> Vec<Edit> {
        let mut out: Vec<Edit> = words.iter().map(|(w, r)| Edit { start: at(text, w), end: at(text, w) + utf16(w).len(), original: w.to_string(), replacement: r.to_string() }).collect();
        out.sort_by_key(|e| std::cmp::Reverse(e.start));
        out
    }

    fn run(fake: &mut Fake, edits: &[Edit]) -> (Result<(), WriteError>, bool) {
        let first = utf16(&fake.field);
        let plan = plan_edits(&first, edits, false);
        let mut sent = false;
        (write_plan(fake, first, plan, false, &mut sent), sent)
    }

    const TWO_LINES: &str = "teh cat sat form here\nand teh dog ran form there";

    #[test]
    fn the_fixes_of_a_line_are_merged_never_across_a_break() {
        let t = utf16(TWO_LINES);
        let mut edits = fixes(TWO_LINES, &[("teh", "the"), ("form", "from")]);
        let second = at(TWO_LINES, "and teh") + 4;
        edits.insert(0, Edit { start: second, end: second + 3, original: "teh".into(), replacement: "the".into() });
        edits.sort_by_key(|e| std::cmp::Reverse(e.start));
        let plan = merge_lines(&t, &plan_edits(&t, &edits, false));
        assert_eq!(plan.len(), 2, "one write per line: {plan:?}");
        assert_eq!(plan[1].edit.original, "teh cat sat form");
        assert_eq!(plan[1].edit.replacement, "the cat sat from");
        assert_eq!(plan[1].parts.iter().map(|(i, _)| *i).collect::<Vec<_>>(), vec![1, 2], "the caller's indices are kept");
        for p in &plan {
            assert!(!p.edit.original.contains('\n'));
        }
        // A picture or mention between two fixes: a plain-text paste would remove it.
        let object = "teh \u{FFFC} form";
        assert_eq!(merge_lines(&utf16(object), &plan_edits(&utf16(object), &fixes(object, &[("teh", "the"), ("form", "from")]), false)).len(), 2);
    }

    #[test]
    fn a_line_goes_in_as_one_paste() {
        let mut fake = Fake::new("teh cat sat form here");
        let edits = fixes(&fake.field, &[("teh", "the"), ("form", "from")]);
        assert_eq!(run(&mut fake, &edits).0, Ok(()));
        assert_eq!(fake.field, "the cat sat from here");
        assert_eq!(fake.puts, vec![("the cat sat from".to_string(), true)]);
    }

    #[test]
    fn a_write_that_fails_midway_is_taken_back() {
        // The second line comes out garbled ("fothat"-like): both lines go back to how they were.
        let mut fake = Fake::new("teh cat\nform here");
        fake.faults = vec![None, Some("thhe")];
        let edits = fixes(&fake.field, &[("teh", "the"), ("form", "from")]);
        let (result, sent) = run(&mut fake, &edits);
        assert!(sent);
        assert_eq!(result, Err(WriteError::Failed("The app changed the text differently than expected.".into())));
        assert_eq!(fake.field, "teh cat\nform here");
    }

    #[test]
    fn text_that_is_not_ours_is_never_written_over() {
        // Something else stands where the fix went (the user typing): it stays, the caller offers Undo.
        let mut fake = Fake::new("say teh word");
        fake.faults = vec![Some("xyz")];
        let edits = fixes(&fake.field, &[("teh", "the")]);
        assert!(run(&mut fake, &edits).0.is_err());
        assert_eq!(fake.field, "say xyz word");
        assert_eq!(fake.puts.len(), 1);
        // The same when the words around changed.
        let working = utf16("say teh word");
        let e = &edits[0];
        assert_eq!(repair(&working, &utf16("say thh words"), e), None);
        assert_eq!(repair(&working, &utf16("say thh word"), e).map(|r| (r.original, r.replacement)), Some(("thh".to_string(), "teh".to_string())));
    }

    #[test]
    fn the_apps_own_spaces_do_not_fail_a_write() {
        let mut fake = Fake::new("say teh word\nform here");
        fake.faults = vec![Some("from\u{a0}"), None];
        let edits = vec![
            Edit { start: 13, end: 17, original: "form".into(), replacement: "from ".into() },
            Edit { start: 4, end: 7, original: "teh".into(), replacement: "the".into() },
        ];
        assert_eq!(run(&mut fake, &edits).0, Ok(()));
        assert_eq!(fake.field, "say the word\nfrom\u{a0} here");
    }

    #[test]
    fn a_span_the_app_will_not_select_is_written_fix_by_fix() {
        let mut fake = Fake::new("teh cat sat form here");
        fake.refuse = |e| e.original.contains("cat");
        let edits = fixes(&fake.field, &[("teh", "the"), ("form", "from")]);
        assert_eq!(run(&mut fake, &edits).0, Ok(()));
        assert_eq!(fake.puts.len(), 2);
        // One fix that can't be made: named, and nothing is written.
        let mut fake = Fake::new("teh cat sat form here");
        fake.refuse = |e| e.original.contains("form");
        assert_eq!(run(&mut fake, &edits), (Err(WriteError::Unwritable(vec![0])), false));
        assert!(fake.puts.is_empty());
    }

    #[test]
    fn a_slow_app_is_waited_for_while_its_text_still_changes() {
        // 100 reads of steady change, far past the 40 the old fixed wait took.
        let mut n = 0;
        let (read, ok) = settle(40, 200, Duration::ZERO, || {
            n += 1;
            Some(n)
        }, |&v| v == 100);
        assert_eq!((read, ok), (Some(100), true));
        // Unchanged for the stable count: given up with what is there.
        let mut reads = 0;
        let (read, ok) = settle(5, 200, Duration::ZERO, || {
            reads += 1;
            Some(1)
        }, |_| false);
        assert_eq!((read, ok, reads), (Some(1), false, 6));
        // Never stops changing: bounded.
        let mut n = 0;
        assert!(!settle(5, 20, Duration::ZERO, || {
            n += 1;
            Some(n)
        }, |_| false).1);
        assert_eq!(n, 20);
    }

    #[test]
    fn a_spot_grows_to_whole_characters() {
        // A Tibetan vowel sign alone can't be selected: the whole stack is.
        let t = utf16("ཀྱི་ཁོ");
        let e = to_clusters(&t, &Edit { start: 2, end: 3, original: "\u{0F72}".into(), replacement: "\u{0F74}".into() });
        assert_eq!((e.start, e.end), (0, 3));
        assert_eq!(e.original, "ཀྱི");
        assert_eq!(e.replacement, "ཀྱུ");
        // Already whole: unchanged.
        let w = Edit { start: 4, end: 6, original: "ཁོ".into(), replacement: "ཁོང".into() };
        assert_eq!(to_clusters(&t, &w), w);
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

    /// About 100 words in five paragraphs, like the Claude app's message box in the report, and
    /// 20 fixes on it (several at the start of a paragraph, several on one line).
    const LONG_CHAT: &str = "yes write the payments plan doc PR for the team.\nhere we can have the code but cponnected so for case like this one.\nKharagEdition checks wil be merged later becuase the router is not active for now and teh plan says so.\n\ncan be merged but activated in the code we just need to send the udpate for it branch with change in code so we can maege this but not actiaved.\nnothing featureu is left to do here, thanks alot for the halp.";

    fn chat_fixes() -> Vec<Edit> {
        fixes(LONG_CHAT, &[
            ("yes", "Yes"), ("payments", "payment"), ("here", "Here"), ("cponnected", "connected"), ("wil", "will"),
            ("becuase", "because"), ("teh", "the"), ("can be", "Can be"), ("udpate", "update"), ("it branch", "its branch"),
            ("maege", "merge"), ("actiaved", "activated"), ("nothing", "Nothing"), ("featureu", "feature"), ("alot", "a lot"),
            ("halp", "help"), ("code we", "code. We"), ("with change", "with a change"), ("checks", "check"), ("thanks", "Thanks"),
        ])
    }

    fn all_applied(text: &str, edits: &[Edit]) -> String {
        from_utf16(&edits.iter().fold(utf16(text), |t, e| applied(&t, e)))
    }

    #[test]
    fn accept_all_on_an_app_that_falls_behind_puts_every_fix_in_once() {
        // Regression: a write the app showed late failed the whole batch, the take-back fell
        // behind too, and the card said "partly changed" with some fixes in and some not.
        let edits = chat_fixes();
        let mut fake = Fake::new(LONG_CHAT);
        fake.lag = vec![true, false, true, true, false, true];
        let (result, sent) = run(&mut fake, &edits);
        assert!(sent);
        assert_eq!(result, Ok(()));
        assert_eq!(fake.field, all_applied(LONG_CHAT, &edits));
        // Every line went in once: nothing was taken back and written again.
        let lines = LONG_CHAT.split('\n').filter(|l| !l.is_empty()).count();
        assert_eq!(fake.puts.len(), lines, "{:?}", fake.puts);
    }

    #[test]
    fn a_spot_the_app_will_not_select_at_first_goes_in_on_the_second_try() {
        // Regression: a spot that passed the check but would not select when written (a paragraph
        // start in Chromium) took everything back; Accept all then left it out: "Fixed 19. 1
        // couldn't be changed here".
        let edits = chat_fixes();
        let mut fake = Fake::new(LONG_CHAT);
        fake.flaky = |e| e.original.starts_with("nothing") || e.original.starts_with("yes");
        assert_eq!(run(&mut fake, &edits).0, Ok(()));
        assert_eq!(fake.field, all_applied(LONG_CHAT, &edits));
        assert_eq!(fake.flaked.len(), 2);
    }

    #[test]
    fn a_fix_the_app_never_takes_leaves_exactly_the_others_in() {
        let edits = chat_fixes();
        let mut fake = Fake::new(LONG_CHAT);
        fake.never = |e| e.original.contains("teh");
        fake.lag = vec![false, true];
        let (result, _) = run(&mut fake, &edits);
        let Err(WriteError::Partly { now, applied: done }) = result else { panic!("{result:?}") };
        let teh = edits.iter().position(|e| e.original == "teh").unwrap();
        // The field and the answer agree: every fix but the one in the line the app refused.
        let refused: Vec<usize> = (0..edits.len()).filter(|&i| !done.contains(&i)).collect();
        assert!(refused.contains(&teh));
        assert!(refused.iter().all(|&i| at(LONG_CHAT, "KharagEdition") <= edits[i].start && edits[i].end <= at(LONG_CHAT, "\n\n")), "only that line: {refused:?}");
        let kept: Vec<Edit> = done.iter().map(|&i| edits[i].clone()).collect();
        assert_eq!(now, all_applied(LONG_CHAT, &kept));
        assert_eq!(fake.field, now);
    }

    #[test]
    fn a_fix_that_never_shows_is_reported_as_nothing_changed() {
        // One fix, refused every time: the text is as it was, and the session puts it back.
        let mut fake = Fake::new("say teh word");
        fake.never = |_| true;
        let edits = fixes(&fake.field, &[("teh", "the")]);
        let (result, sent) = run(&mut fake, &edits);
        assert_eq!((result, sent), (Err(WriteError::Unwritable(vec![0])), false));
        assert_eq!(fake.field, "say teh word");
    }

    #[test]
    fn the_field_is_read_spot_by_spot_as_old_or_new_words() {
        let first = utf16("teh cat sat form here\nand teh end");
        let edits = fixes("teh cat sat form here\nand teh end", &[("teh", "the"), ("form", "from")]);
        // fixes() finds the first "teh" only: add the second one, back to front.
        let mut edits = edits;
        let second = at("teh cat sat form here\nand teh end", "and teh") + 4;
        edits.insert(0, Edit { start: second, end: second + 3, original: "teh".into(), replacement: "the".into() });
        let read = |s: &str| reconcile(&first, &edits, &utf16(s));
        assert_eq!(read("teh cat sat form here\nand teh end"), Some(vec![false, false, false]));
        assert_eq!(read("the cat sat from here\nand the end"), Some(vec![true, true, true]));
        assert_eq!(read("teh cat sat from here\nand the end"), Some(vec![true, true, false]));
        // The app's no-break space and a trailing line break are not changes.
        assert_eq!(read("the cat\u{a0}sat form here\nand teh end\n"), Some(vec![false, false, true]));
        // Anything else is not ours: no reading.
        assert_eq!(read("thhe cat sat form here\nand teh end"), None);
        assert_eq!(read("teh cat sat form here\nand teh end!"), None);
        assert_eq!(read("teh cat sat, form here\nand teh end"), None);
        // An insertion next to the same character: the length tells.
        let ins = [Edit { start: 1, end: 1, original: String::new(), replacement: "b".into() }];
        assert_eq!(reconcile(&utf16("ab"), &ins, &utf16("abb")), Some(vec![true]));
        assert_eq!(reconcile(&utf16("ab"), &ins, &utf16("ab")), Some(vec![false]));
        // Two spots whose old and new words trade places can be read two ways: no reading.
        let two = [
            Edit { start: 2, end: 3, original: "b".into(), replacement: String::new() },
            Edit { start: 0, end: 0, original: String::new(), replacement: "b".into() },
        ];
        assert_eq!(reconcile(&utf16("abb"), &two, &utf16("babb")), Some(vec![false, true]));
        assert_eq!(reconcile(&utf16("aab"), &[Edit { start: 2, end: 2, original: String::new(), replacement: "a".into() }, Edit { start: 0, end: 1, original: "a".into(), replacement: String::new() }], &utf16("aab")), None);
    }

    #[test]
    fn the_spots_still_to_write_move_with_the_ones_in() {
        let text = "teh cat sat form here";
        let edits = fixes(text, &[("teh", "the"), ("cat", "cats"), ("form", "from")]);
        let pieces: Vec<(usize, Edit)> = edits.iter().cloned().enumerate().collect();
        // "form" (index 0) and "teh" (index 2) are in, "cat" is not.
        let now = utf16("the cat sat from here");
        let rest = remaining_on(&now, &pieces, &[true, false, true]);
        assert_eq!(rest.len(), 1);
        let (i, e) = &rest[0];
        assert_eq!((*i, e.start, e.end, e.original.as_str(), e.replacement.as_str()), (1, 4, 7, "cat", "cats"));
        // A spot that grew before it moves it.
        let now = utf16("teh cat sat from here");
        let rest = remaining_on(&now, &pieces, &[true, false, false]);
        assert_eq!(rest.iter().map(|(_, e)| (e.start, e.original.as_str())).collect::<Vec<_>>(), vec![(4, "cat"), (0, "teh")]);
    }
}
