//! macOS adapter: the Accessibility API (`AXUIElement`).
//!
//! Reads the focused element of the frontmost app: its text (`AXValue`, or `AXStringForRange`
//! around the caret for a long document), the caret (`AXSelectedTextRange`) and where it shows
//! (`AXBoundsForRange`). Writes a fix by selecting its range (`AXSelectedTextRange`) and setting
//! the selected text (`AXSelectedText`), back to front, then reads the field again until it shows
//! the expected text (bounded) before the write counts. Typed and pasted fallbacks are not built yet
//! (docs/design/MAC-PARITY.md §6 step 4): a field that refuses the native write says so.
//!
//! AX ranges count UTF-16 units, the unit the session uses, so offsets map one to one (only shifted
//! by where a long document's part starts).
//!
//! Needs the Accessibility permission ([accessibility_trusted]); without it nothing is read.
//! Chromium and Electron apps hide their web content until asked: `AXManualAccessibility` is set
//! once per app, after the deny-list check (a denied app is never touched).
//! Nothing is read while any app has Secure Input on (a password prompt, some terminals), in a
//! secure text field (`AXSecureTextField`), in a field whose name says it holds a secret, in an app
//! on the deny-list, or in a browser window on a bank or payment page.

use std::collections::HashSet;
use std::ffi::c_void;
use std::thread::sleep;
use std::time::Duration;

use core_foundation::base::{CFType, CFTypeRef, TCFType};
use core_foundation::boolean::CFBoolean;
use core_foundation::dictionary::CFDictionary;
use core_foundation::number::CFNumber;
use core_foundation::string::{CFString, CFStringRef};

use super::{same_text, AppInfo, Edit, Field, Focus, Rect, SelectionAt, Selected, TextAccess, WriteError, WriteMethod};
use crate::privacy;

/// Longest text read from a field (UTF-16 units). Longer documents are read around the caret.
const MAX_CHARS: usize = 20_000;
/// Reads after a write (50 ms apart) before it is called failed.
const SETTLE_TRIES: u32 = 40;
const SETTLE_GAP: Duration = Duration::from_millis(50);
/// Most spots placed per call (underlines).
const MAX_MARKS: usize = 100;
/// How long one AX call may wait for a busy app (seconds), so a hung app can't stall the poll.
const MESSAGING_TIMEOUT: f32 = 0.5;

// ── Accessibility, Core Foundation and Core Graphics calls ───────────────

type AXUIElementRef = CFTypeRef;
type AXValueRef = CFTypeRef;
type AXError = i32;
type Pid = i32;

const AX_SUCCESS: AXError = 0;
const AX_VALUE_CGPOINT: u32 = 1;
const AX_VALUE_CGSIZE: u32 = 2;
const AX_VALUE_CGRECT: u32 = 3;
const AX_VALUE_CFRANGE: u32 = 4;

#[repr(C)]
#[derive(Debug, Clone, Copy, PartialEq, Default)]
struct CgPoint {
    x: f64,
    y: f64,
}

#[repr(C)]
#[derive(Debug, Clone, Copy, PartialEq, Default)]
struct CgSize {
    width: f64,
    height: f64,
}

#[repr(C)]
#[derive(Debug, Clone, Copy, PartialEq, Default)]
struct CgRect {
    origin: CgPoint,
    size: CgSize,
}

impl CgRect {
    #[cfg(test)]
    fn new(x: f64, y: f64, width: f64, height: f64) -> Self {
        CgRect { origin: CgPoint { x, y }, size: CgSize { width, height } }
    }
    fn contains(&self, x: f64, y: f64) -> bool {
        x >= self.origin.x && x < self.origin.x + self.size.width && y >= self.origin.y && y < self.origin.y + self.size.height
    }
}

#[repr(C)]
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
struct CfRange {
    location: isize,
    length: isize,
}

#[link(name = "ApplicationServices", kind = "framework")]
extern "C" {
    fn AXIsProcessTrusted() -> bool;
    fn AXIsProcessTrustedWithOptions(options: CFTypeRef) -> bool;
    static kAXTrustedCheckOptionPrompt: CFStringRef;
    fn AXUIElementCreateSystemWide() -> AXUIElementRef;
    fn AXUIElementCreateApplication(pid: Pid) -> AXUIElementRef;
    fn AXUIElementCopyAttributeValue(element: AXUIElementRef, attribute: CFStringRef, value: *mut CFTypeRef) -> AXError;
    fn AXUIElementSetAttributeValue(element: AXUIElementRef, attribute: CFStringRef, value: CFTypeRef) -> AXError;
    fn AXUIElementCopyParameterizedAttributeValue(element: AXUIElementRef, attribute: CFStringRef, parameter: CFTypeRef, result: *mut CFTypeRef) -> AXError;
    fn AXUIElementIsAttributeSettable(element: AXUIElementRef, attribute: CFStringRef, settable: *mut u8) -> AXError;
    fn AXUIElementGetPid(element: AXUIElementRef, pid: *mut Pid) -> AXError;
    fn AXUIElementSetMessagingTimeout(element: AXUIElementRef, seconds: f32) -> AXError;
    fn AXValueCreate(kind: u32, value: *const c_void) -> AXValueRef;
    fn AXValueGetType(value: AXValueRef) -> u32;
    fn AXValueGetValue(value: AXValueRef, kind: u32, out: *mut c_void) -> bool;

    fn CGGetActiveDisplayList(max: u32, displays: *mut u32, count: *mut u32) -> i32;
    fn CGDisplayBounds(display: u32) -> CgRect;
    fn CGDisplayCopyDisplayMode(display: u32) -> *const c_void;
    fn CGDisplayModeGetWidth(mode: *const c_void) -> usize;
    fn CGDisplayModeGetPixelWidth(mode: *const c_void) -> usize;
    fn CGDisplayModeRelease(mode: *const c_void);
}

#[link(name = "Carbon", kind = "framework")]
extern "C" {
    /// Some app (a password prompt, a terminal's "Secure Keyboard Entry") hides typing from others.
    fn IsSecureEventInputEnabled() -> bool;
}

#[link(name = "CoreFoundation", kind = "framework")]
extern "C" {
    fn CFHash(cf: CFTypeRef) -> usize;
    fn CFEqual(a: CFTypeRef, b: CFTypeRef) -> u8;
}

/// Whether Yigly has the Accessibility permission now.
pub fn accessibility_trusted() -> bool {
    // SAFETY: reads the calling process's trust state; no arguments.
    unsafe { AXIsProcessTrusted() }
}

/// Asks macOS to show its own Accessibility prompt (once per app; later calls only check). True
/// when already trusted.
pub fn prompt_accessibility() -> bool {
    // SAFETY: the key is a CF string constant from the framework; the dictionary outlives the call.
    let key = unsafe { CFString::wrap_under_get_rule(kAXTrustedCheckOptionPrompt) };
    let options = CFDictionary::from_CFType_pairs(&[(key.as_CFType(), CFBoolean::true_value().as_CFType())]);
    unsafe { AXIsProcessTrustedWithOptions(options.as_CFTypeRef()) }
}

/// An accessibility element (an app, a window, a text field).
#[derive(Clone)]
struct Ax(CFType);

impl Ax {
    /// Takes ownership of a +1 reference (a `Create`/`Copy` result). None for null.
    fn owned(r: CFTypeRef) -> Option<Ax> {
        // SAFETY: `r` is a +1 CF reference or null, checked here.
        (!r.is_null()).then(|| Ax(unsafe { CFType::wrap_under_create_rule(r) }))
    }

    fn system_wide() -> Option<Ax> {
        let ax = Ax::owned(unsafe { AXUIElementCreateSystemWide() })?;
        unsafe { AXUIElementSetMessagingTimeout(ax.raw(), MESSAGING_TIMEOUT) };
        Some(ax)
    }

    fn application(pid: Pid) -> Option<Ax> {
        Ax::owned(unsafe { AXUIElementCreateApplication(pid) })
    }

    fn raw(&self) -> CFTypeRef {
        self.0.as_CFTypeRef()
    }

    fn attr(&self, name: &str) -> Option<CFType> {
        let name = CFString::new(name);
        let mut out: CFTypeRef = std::ptr::null();
        // SAFETY: valid element and attribute; `out` gets a +1 reference on success.
        let err = unsafe { AXUIElementCopyAttributeValue(self.raw(), name.as_concrete_TypeRef(), &mut out) };
        (err == AX_SUCCESS && !out.is_null()).then(|| unsafe { CFType::wrap_under_create_rule(out) })
    }

    fn param_attr(&self, name: &str, parameter: &CFType) -> Option<CFType> {
        let name = CFString::new(name);
        let mut out: CFTypeRef = std::ptr::null();
        // SAFETY: as [Ax::attr]; the parameter is a live CF object.
        let err = unsafe { AXUIElementCopyParameterizedAttributeValue(self.raw(), name.as_concrete_TypeRef(), parameter.as_CFTypeRef(), &mut out) };
        (err == AX_SUCCESS && !out.is_null()).then(|| unsafe { CFType::wrap_under_create_rule(out) })
    }

    fn set(&self, name: &str, value: &CFType) -> bool {
        let name = CFString::new(name);
        // SAFETY: valid element, attribute and value.
        unsafe { AXUIElementSetAttributeValue(self.raw(), name.as_concrete_TypeRef(), value.as_CFTypeRef()) == AX_SUCCESS }
    }

    fn settable(&self, name: &str) -> bool {
        let name = CFString::new(name);
        let mut out = 0u8;
        // SAFETY: valid element and attribute; `out` is a plain Boolean.
        unsafe { AXUIElementIsAttributeSettable(self.raw(), name.as_concrete_TypeRef(), &mut out) == AX_SUCCESS && out != 0 }
    }

    fn element(&self, name: &str) -> Option<Ax> {
        self.attr(name).map(Ax)
    }

    fn string(&self, name: &str) -> Option<String> {
        self.attr(name)?.downcast::<CFString>().map(|s| s.to_string())
    }

    fn number(&self, name: &str) -> Option<i64> {
        self.attr(name)?.downcast::<CFNumber>()?.to_i64()
    }

    fn pid(&self) -> Option<Pid> {
        let mut pid = 0;
        // SAFETY: valid element; `pid` is a plain integer.
        (unsafe { AXUIElementGetPid(self.raw(), &mut pid) } == AX_SUCCESS && pid > 0).then_some(pid)
    }

    fn range(&self, name: &str) -> Option<CfRange> {
        ax_value(&self.attr(name)?, AX_VALUE_CFRANGE)
    }

    /// Its frame from `AXPosition` + `AXSize` (global points, top-left origin).
    fn frame(&self) -> Option<CgRect> {
        let origin: CgPoint = ax_value(&self.attr("AXPosition")?, AX_VALUE_CGPOINT)?;
        let size: CgSize = ax_value(&self.attr("AXSize")?, AX_VALUE_CGSIZE)?;
        Some(CgRect { origin, size })
    }

    fn string_for_range(&self, r: CfRange) -> Option<String> {
        self.param_attr("AXStringForRange", &range_value(r)?)?.downcast::<CFString>().map(|s| s.to_string())
    }

    fn bounds_for_range(&self, r: CfRange) -> Option<CgRect> {
        ax_value(&self.param_attr("AXBoundsForRange", &range_value(r)?)?, AX_VALUE_CGRECT)
    }

    fn line_for_index(&self, index: usize) -> Option<i64> {
        self.param_attr("AXLineForIndex", &CFNumber::from(index as i64).as_CFType())?.downcast::<CFNumber>()?.to_i64()
    }

    fn range_for_line(&self, line: i64) -> Option<CfRange> {
        ax_value(&self.param_attr("AXRangeForLine", &CFNumber::from(line).as_CFType())?, AX_VALUE_CFRANGE)
    }

    fn same_as(&self, other: &Ax) -> bool {
        // SAFETY: both are live CF objects.
        unsafe { CFEqual(self.raw(), other.raw()) != 0 }
    }

    fn hash(&self) -> usize {
        unsafe { CFHash(self.raw()) }
    }
}

/// The value inside an `AXValue` of kind `kind` (`T` must be that kind's C struct).
fn ax_value<T: Default>(v: &CFType, kind: u32) -> Option<T> {
    let mut out = T::default();
    // SAFETY: the type is checked before the value is copied into a struct of that kind's layout.
    unsafe { (AXValueGetType(v.as_CFTypeRef()) == kind && AXValueGetValue(v.as_CFTypeRef(), kind, &mut out as *mut T as *mut c_void)).then_some(out) }
}

fn range_value(r: CfRange) -> Option<CFType> {
    // SAFETY: AXValueCreate copies the struct and returns a +1 reference (or null).
    let v = unsafe { AXValueCreate(AX_VALUE_CFRANGE, &r as *const CfRange as *const c_void) };
    (!v.is_null()).then(|| unsafe { CFType::wrap_under_create_rule(v) })
}

fn secure_input_on() -> bool {
    // SAFETY: reads a system-wide flag.
    unsafe { IsSecureEventInputEnabled() }
}

/// Each display's frame (global points, top-left origin, as AX reports) and its pixels per point.
fn displays() -> Vec<(CgRect, f64)> {
    let mut ids = [0u32; 16];
    let mut count = 0u32;
    // SAFETY: the buffer holds 16 ids and `count` says how many were written.
    if unsafe { CGGetActiveDisplayList(ids.len() as u32, ids.as_mut_ptr(), &mut count) } != 0 {
        return vec![];
    }
    ids[..count as usize]
        .iter()
        .map(|&id| {
            let bounds = unsafe { CGDisplayBounds(id) };
            let mode = unsafe { CGDisplayCopyDisplayMode(id) };
            let scale = if mode.is_null() {
                1.0
            } else {
                let (w, px) = unsafe { (CGDisplayModeGetWidth(mode), CGDisplayModeGetPixelWidth(mode)) };
                unsafe { CGDisplayModeRelease(mode) };
                if w > 0 && px > 0 {
                    px as f64 / w as f64
                } else {
                    1.0
                }
            };
            (bounds, scale)
        })
        .collect()
}

/// An AX rectangle (global points) in physical pixels, the way Tauri places windows on macOS:
/// points times the pixels-per-point of the display the rectangle starts on (the main display's
/// when none holds it). A Retina display has 2, a plain one 1, and each display converts on its own.
fn to_pixels(r: CgRect, displays: &[(CgRect, f64)]) -> Rect {
    let scale = displays.iter().find(|(d, _)| d.contains(r.origin.x, r.origin.y)).or(displays.first()).map(|(_, s)| *s).unwrap_or(1.0);
    Rect {
        x: (r.origin.x * scale).round() as i32,
        y: (r.origin.y * scale).round() as i32,
        width: (r.size.width * scale).round() as i32,
        height: (r.size.height * scale).round() as i32,
    }
}

// ── Pure helpers (tested) ────────────────────────────────────────────────

/// Roles that hold editable text.
const TEXT_ROLES: [&str; 3] = ["AXTextField", "AXTextArea", "AXComboBox"];

/// Whether the focused element is a text field Yigly can work in: a text role, or any element
/// whose value can be set and that has a text selection (a web `contenteditable`).
fn is_editable(role: &str, value_settable: bool, has_selection: bool) -> bool {
    (TEXT_ROLES.contains(&role) && (value_settable || has_selection)) || (value_settable && has_selection)
}

/// A password field (`NSSecureTextField`, `<input type=password>`).
fn is_secure_field(role: &str, subrole: &str) -> bool {
    subrole == "AXSecureTextField" || role == "AXSecureTextField"
}

/// Where to start reading a document of `total` units with the caret at `caret`: from the start
/// while the caret is in the first three quarters of [MAX_CHARS]; else half a read before the
/// caret, on a [MAX_CHARS] / 4 grid so the part read stays put while the caret moves a little.
fn window_start(caret: usize, total: usize) -> usize {
    if total <= MAX_CHARS || caret < MAX_CHARS * 3 / 4 {
        return 0;
    }
    let step = MAX_CHARS / 4;
    let start = caret.saturating_sub(MAX_CHARS / 2) / step * step;
    start.min(total.saturating_sub(MAX_CHARS) / step * step + step).min(total.saturating_sub(1))
}

/// The AX range of `[start, end)` in the text read from `window` on (`len` units long). None when
/// it is not inside that text.
fn ax_range(window: usize, len: usize, start: usize, end: usize) -> Option<CfRange> {
    (start <= end && end <= len).then(|| CfRange { location: (window + start) as isize, length: (end - start) as isize })
}

/// An AX range as `[start, end)` in the text read from `window` on (`len` units long). None when
/// it is not inside that text.
fn from_ax_range(window: usize, len: usize, r: CfRange) -> Option<(usize, usize)> {
    let start = usize::try_from(r.location).ok()?.checked_sub(window)?;
    let end = start.checked_add(usize::try_from(r.length).ok()?)?;
    (end <= len).then_some((start, end))
}

/// An AX range (a line's) cut to the part read, as `[start, end)` in it. None when it is outside.
fn clamp_to_part(window: usize, len: usize, r: CfRange) -> Option<(usize, usize)> {
    let start = usize::try_from(r.location).ok()?;
    let end = start.checked_add(usize::try_from(r.length).ok()?)?;
    let (s, e) = (start.saturating_sub(window).min(len), end.saturating_sub(window).min(len));
    (s < e).then_some((s, e))
}

/// Edits in the order they are written: back to front, so the offsets of the ones still to come
/// don't move. None when two overlap or one is out of `len`.
fn back_to_front(edits: &[Edit], len: usize) -> Option<Vec<&Edit>> {
    let mut order: Vec<&Edit> = edits.iter().collect();
    order.sort_by(|a, b| b.start.cmp(&a.start).then(b.end.cmp(&a.end)));
    for pair in order.windows(2) {
        if pair[1].end > pair[0].start {
            return None;
        }
    }
    order.iter().all(|e| e.start <= e.end && e.end <= len).then_some(order)
}

/// `[start, end)` cut at line ends: one range per visual line it covers. `line_of` gives the line
/// of an offset, `line_range` a line's own range. Without line information: the whole range once.
fn split_by_lines(start: usize, end: usize, line_of: impl Fn(usize) -> Option<i64>, line_range: impl Fn(i64) -> Option<(usize, usize)>) -> Vec<(usize, usize)> {
    if end <= start {
        return vec![];
    }
    let (Some(first), Some(last)) = (line_of(start), line_of(end - 1)) else { return vec![(start, end)] };
    if first >= last || last - first > 50 {
        return vec![(start, end)];
    }
    let mut out = vec![];
    for line in first..=last {
        let Some((ls, le)) = line_range(line) else { return vec![(start, end)] };
        let (s, e) = (ls.max(start), le.min(end));
        if s < e {
            out.push((s, e));
        }
    }
    if out.is_empty() {
        vec![(start, end)]
    } else {
        out
    }
}

/// Text to UTF-16 units.
fn units(s: &str) -> Vec<u16> {
    s.encode_utf16().collect()
}

// ── The adapter ──────────────────────────────────────────────────────────

pub struct AxTextAccess {
    own_pid: Pid,
    current: Option<Current>,
    /// Apps already asked to expose their web content (`AXManualAccessibility`).
    enabled: HashSet<Pid>,
}

struct Current {
    key: String,
    element: Ax,
    pid: Pid,
    /// The text read starts this many units into the field (a long document is read around the
    /// caret, see [window_start]).
    window: usize,
}

impl AxTextAccess {
    pub fn new() -> Self {
        AxTextAccess { own_pid: std::process::id() as Pid, current: None, enabled: HashSet::new() }
    }

    /// Chromium and Electron apps build their web content's accessibility only when asked. Once
    /// per app; others ignore the attribute.
    fn expose_web_content(&mut self, app: &Ax, pid: Pid) {
        if self.enabled.insert(pid) {
            let on = app.set("AXManualAccessibility", &CFBoolean::true_value().as_CFType());
            log::debug!("AXManualAccessibility for pid {pid}: {on}");
        }
    }

    /// The field `key` if it still has focus, is not a secret field and no app has Secure Input on.
    fn still_focused(&self, key: &str) -> Option<&Current> {
        let cur = self.current.as_ref().filter(|c| c.key == key)?;
        if !accessibility_trusted() || secure_input_on() {
            return None;
        }
        let focused = Ax::application(cur.pid)?.element("AXFocusedUIElement")?;
        if !focused.same_as(&cur.element) {
            return None;
        }
        let role = cur.element.string("AXRole").unwrap_or_default();
        let subrole = cur.element.string("AXSubrole").unwrap_or_default();
        (!is_secure_field(&role, &subrole)).then_some(cur)
    }

    /// The field's text from `window` on (at most [MAX_CHARS]) and whether the field is longer.
    fn read_part(element: &Ax, window: usize) -> Option<(String, bool)> {
        let total = element.number("AXNumberOfCharacters").and_then(|n| usize::try_from(n).ok());
        match total {
            Some(total) if total > MAX_CHARS || window > 0 => {
                let len = total.saturating_sub(window).min(MAX_CHARS);
                let text = element.string_for_range(CfRange { location: window as isize, length: len as isize })?;
                Some((text, total > window + len || window > 0))
            }
            _ => {
                let text = element.string("AXValue")?;
                let n = text.encode_utf16().count();
                if n > MAX_CHARS {
                    let cut: Vec<u16> = text.encode_utf16().take(MAX_CHARS).collect();
                    Some((String::from_utf16_lossy(&cut), true))
                } else {
                    Some((text, false))
                }
            }
        }
    }

    /// Where `[start, end)` of the text read shows: one rectangle per line, clipped to the field.
    fn rects(cur: &Current, len: usize, start: usize, end: usize, displays: &[(CgRect, f64)]) -> Vec<Rect> {
        let el = &cur.element;
        let parts = split_by_lines(
            start,
            end,
            |i| el.line_for_index(cur.window + i),
            |line| el.range_for_line(line).and_then(|r| clamp_to_part(cur.window, len, r)),
        );
        let field = el.frame().map(|f| to_pixels(f, displays));
        parts
            .into_iter()
            .filter_map(|(s, e)| ax_range(cur.window, len, s, e))
            .filter_map(|r| el.bounds_for_range(r))
            .filter(|b| b.size.width > 0.0 && b.size.height > 0.0)
            .map(|b| to_pixels(b, displays))
            .filter_map(|r| match field {
                Some(f) => r.intersect(f),
                None => Some(r),
            })
            .collect()
    }

    /// The selection's AX range, if any is set and not empty.
    fn selected_range(cur: &Current) -> Option<CfRange> {
        cur.element.range("AXSelectedTextRange").filter(|r| r.length > 0 && r.location >= 0)
    }

    /// Waits (bounded) until the field shows `expected`; the text it shows last either way.
    fn settled(cur: &Current, expected: &str) -> (Option<String>, bool) {
        let mut last = None;
        for i in 0..SETTLE_TRIES {
            if i > 0 {
                sleep(SETTLE_GAP);
            }
            last = Self::read_part(&cur.element, cur.window).map(|(t, _)| t);
            if last.as_deref().is_some_and(|t| same_text(t, expected)) {
                return (last, true);
            }
        }
        (last, false)
    }
}

impl TextAccess for AxTextAccess {
    fn focused_field(&mut self, allow: &mut dyn FnMut(&AppInfo) -> bool) -> Focus {
        if !accessibility_trusted() {
            self.current = None;
            return Focus::None;
        }
        let Some(system) = Ax::system_wide() else { return Focus::None };
        let Some(app_el) = system.element("AXFocusedApplication") else { return Focus::None };
        let Some(pid) = app_el.pid() else { return Focus::None };
        if pid == self.own_pid {
            return Focus::Own;
        }
        // Nothing is read in a denied app, on a bank or payment page, or in a window showing a
        // secret file; such an app is not asked to expose anything either.
        let app = app_info(pid);
        let window = app_el.element("AXFocusedWindow");
        let title = window.as_ref().and_then(|w| w.string("AXTitle")).unwrap_or_default();
        if privacy::is_denied_app(&app.id) || privacy::is_sensitive_window(&app.id, &title) {
            self.current = None;
            return Focus::Blocked;
        }
        // Secure Input: a password is being typed somewhere; nothing is read anywhere meanwhile.
        if secure_input_on() {
            self.current = None;
            return Focus::Blocked;
        }
        self.expose_web_content(&app_el, pid);
        let Some(el) = app_el.element("AXFocusedUIElement") else {
            self.current = None;
            return Focus::None;
        };
        if el.pid() == Some(self.own_pid) {
            return Focus::Own;
        }
        let role = el.string("AXRole").unwrap_or_default();
        let subrole = el.string("AXSubrole").unwrap_or_default();
        let name = [el.string("AXTitle"), el.string("AXDescription"), el.string("AXPlaceholderValue")].into_iter().flatten().collect::<Vec<_>>().join(" ");
        let identifier = el.string("AXIdentifier").unwrap_or_default();
        if is_secure_field(&role, &subrole) || privacy::is_sensitive_field(&name, &identifier) {
            self.current = None;
            return Focus::Blocked;
        }
        let selection = el.range("AXSelectedTextRange");
        if !is_editable(&role, el.settable("AXValue"), selection.is_some()) {
            log::trace!("not editable: app={} role={role} subrole={subrole}", app.id);
            self.current = None;
            return Focus::None;
        }
        if !allow(&app) {
            self.current = None;
            return Focus::Blocked;
        }
        let caret = selection.and_then(|r| usize::try_from(r.location).ok());
        let total = el.number("AXNumberOfCharacters").and_then(|n| usize::try_from(n).ok()).unwrap_or(0);
        let window_at = caret.map(|c| window_start(c, total)).unwrap_or(0);
        let Some((text, _)) = Self::read_part(&el, window_at) else { return Focus::None };
        let len = text.encode_utf16().count();
        let displays = displays();
        // A field taller than its window (a long page) is cut to the part that shows.
        let win_frame = window.as_ref().and_then(Ax::frame).map(|f| to_pixels(f, &displays));
        let mut bounds = el.frame().map(|f| to_pixels(f, &displays)).unwrap_or_default();
        if let Some(w) = win_frame {
            bounds = bounds.intersect(w).unwrap_or(bounds);
        }
        let caret_offset = caret.and_then(|c| c.checked_sub(window_at)).filter(|&c| c <= len);
        let caret_rect = caret.and_then(|c| {
            // An empty range has no box in some apps: then the character before the caret (the
            // caret is at its right edge) or after it (at its left edge).
            let tries = [(c, 0, false), (c.saturating_sub(1), 1, c > 0), (c, 1, false)];
            tries.into_iter().find_map(|(at, len, after_char)| {
                let mut b = el.bounds_for_range(CfRange { location: at as isize, length: len }).filter(|b| b.size.height > 0.0)?;
                if after_char {
                    b.origin.x += b.size.width;
                }
                b.size.width = 1.0;
                Some(to_pixels(b, &displays))
            })
        });
        let key = format!("{pid}:{:x}", el.hash());
        self.current = Some(Current { key: key.clone(), element: el, pid, window: window_at });
        Focus::Field(Field { key, app, text, bounds, caret: caret_rect, caret_offset })
    }

    fn replace(&mut self, key: &str, before: &str, edits: &[Edit], after: &str) -> Result<WriteMethod, WriteError> {
        let Some(cur) = self.still_focused(key) else { return Err(WriteError::FieldGone) };
        let (now, _) = Self::read_part(&cur.element, cur.window).ok_or(WriteError::FieldGone)?;
        if !same_text(&now, before) {
            return Err(WriteError::TextChanged);
        }
        let text = units(&now);
        let Some(order) = back_to_front(edits, text.len()) else {
            return Err(WriteError::Unwritable((0..edits.len()).collect()));
        };
        // Every edit is checked before any goes in: its words must be where the check found them.
        let misplaced: Vec<usize> = edits.iter().enumerate().filter(|(_, e)| text.get(e.start..e.end).is_none_or(|w| *w != units(&e.original)[..])).map(|(i, _)| i).collect();
        if !misplaced.is_empty() {
            return Err(WriteError::Unwritable(misplaced));
        }
        if !cur.element.settable("AXSelectedTextRange") || !cur.element.settable("AXSelectedText") {
            return Err(WriteError::Failed("This app doesn't let Yigly change its text yet.".into()));
        }
        let mut sent = false;
        let mut failure = None;
        for e in order {
            let Some(range) = ax_range(cur.window, text.len(), e.start, e.end) else {
                failure = Some(WriteError::Failed("The change is outside the text Yigly read.".into()));
                break;
            };
            let Some(value) = range_value(range) else {
                failure = Some(WriteError::Failed("The app didn't take the change.".into()));
                break;
            };
            // Select the words, and only write once the app shows them selected.
            if !cur.element.set("AXSelectedTextRange", &value) || cur.element.range("AXSelectedTextRange") != Some(range) {
                failure = Some(WriteError::Failed("The app wouldn't select the words to change.".into()));
                break;
            }
            sent = true;
            if !cur.element.set("AXSelectedText", &CFString::new(&e.replacement).as_CFType()) {
                failure = Some(WriteError::Failed("The app didn't take the change.".into()));
                break;
            }
        }
        let (shows, ok) = if sent { Self::settled(cur, after) } else { (None, false) };
        match failure {
            None if ok => Ok(WriteMethod::Native),
            None => Err(super::after_failure(WriteError::Failed("The app changed the text differently than expected.".into()), sent, before, shows)),
            Some(e) if sent => {
                // Part of the change may be in the field: if a slow app took all of it after all,
                // the write worked; else the caller keeps a way back from what it shows.
                if ok {
                    return Ok(WriteMethod::Native);
                }
                Err(super::after_failure(e, sent, before, shows))
            }
            Some(e) => Err(e),
        }
    }

    fn locate(&mut self, key: &str, text: &str, spots: &[(u32, usize, usize)]) -> Vec<(u32, Vec<Rect>)> {
        let Some(cur) = self.still_focused(key) else { return vec![] };
        // The spots are offsets in `text`: only placed while the field still shows it.
        match Self::read_part(&cur.element, cur.window) {
            Some((now, _)) if now == text => {}
            _ => return vec![],
        }
        let len = text.encode_utf16().count();
        let displays = displays();
        spots
            .iter()
            .take(MAX_MARKS)
            .filter_map(|&(id, s, e)| {
                let rects = Self::rects(cur, len, s, e, &displays);
                (!rects.is_empty()).then_some((id, rects))
            })
            .collect()
    }

    fn selection(&mut self, key: &str) -> Option<Selected> {
        let cur = self.still_focused(key)?;
        let range = Self::selected_range(cur)?;
        let read = CfRange { location: range.location, length: range.length.min(crate::selection::MAX_SELECTION as isize + 1) };
        let text = cur.element.string_for_range(read).or_else(|| cur.element.string("AXSelectedText"))?;
        let displays = displays();
        // The rectangles need offsets in the part read; a selection outside it has none to show.
        let (text_part, _) = Self::read_part(&cur.element, cur.window)?;
        let len = text_part.encode_utf16().count();
        let rects = from_ax_range(cur.window, len, range).map(|(s, e)| Self::rects(cur, len, s, e, &displays)).unwrap_or_default();
        Some(Selected { text, rects })
    }

    fn selection_at(&mut self, key: &str) -> Option<SelectionAt> {
        let cur = self.still_focused(key)?;
        let range = Self::selected_range(cur)?;
        if range.length as usize > crate::selection::MAX_SELECTION {
            return None;
        }
        let (text, _) = Self::read_part(&cur.element, cur.window)?;
        let len = text.encode_utf16().count();
        let (start, end) = from_ax_range(cur.window, len, range)?;
        let rects = Self::rects(cur, len, start, end, &displays());
        Some(SelectionAt { text, start, end, rects })
    }

    fn read(&mut self, key: &str) -> Option<String> {
        let cur = self.still_focused(key)?;
        Self::read_part(&cur.element, cur.window).map(|(t, _)| t)
    }
}

/// The app with process `pid`: its bundle id (lower case, the per-app switch's key) and its name.
fn app_info(pid: Pid) -> AppInfo {
    use objc2::rc::Retained;
    use objc2::{msg_send, ClassType};
    use objc2_app_kit::NSRunningApplication;
    // SAFETY: a class method that takes a pid_t and returns an autoreleased app or nil.
    let app: Option<Retained<NSRunningApplication>> = unsafe { msg_send![NSRunningApplication::class(), runningApplicationWithProcessIdentifier: pid] };
    let Some(app) = app else { return AppInfo::default() };
    let id = app.bundleIdentifier().map(|s| s.to_string().to_lowercase()).unwrap_or_default();
    let title = app.localizedName().map(|s| s.to_string()).unwrap_or_else(|| id.clone());
    AppInfo { id, title }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn edit(start: usize, end: usize, original: &str, replacement: &str) -> Edit {
        Edit { start, end, original: original.into(), replacement: replacement.into() }
    }

    #[test]
    fn text_roles_and_contenteditable_are_editable() {
        assert!(is_editable("AXTextField", true, true));
        assert!(is_editable("AXTextArea", false, true));
        assert!(is_editable("AXComboBox", true, false));
        // A web contenteditable: another role, but its value can be set and it has a selection.
        assert!(is_editable("AXGroup", true, true));
        assert!(!is_editable("AXGroup", false, true));
        assert!(!is_editable("AXButton", false, false));
        assert!(!is_editable("AXStaticText", false, true));
        assert!(!is_editable("AXTextField", false, false), "a read-only label-like field");
    }

    #[test]
    fn password_fields_are_secure() {
        assert!(is_secure_field("AXTextField", "AXSecureTextField"));
        assert!(!is_secure_field("AXTextField", "AXSearchField"));
        assert!(!is_secure_field("AXTextArea", ""));
    }

    #[test]
    fn long_documents_are_read_around_the_caret() {
        assert_eq!(window_start(10, 500), 0);
        assert_eq!(window_start(30_000, 19_000), 0, "short: always from the start");
        assert_eq!(window_start(MAX_CHARS * 3 / 4 - 1, 100_000), 0);
        let w = window_start(50_000, 100_000);
        assert_eq!(w % (MAX_CHARS / 4), 0, "on the grid");
        assert!(w <= 50_000 && 50_000 < w + MAX_CHARS, "the caret is inside the part read: {w}");
        // Moving the caret a little keeps the same part.
        assert_eq!(window_start(50_010, 100_000), w);
        // Near the end the part still reaches the caret.
        let end = window_start(99_990, 100_000);
        assert!(end <= 99_990 && 99_990 < end + MAX_CHARS, "{end}");
    }

    #[test]
    fn offsets_map_to_ax_ranges_and_back() {
        assert_eq!(ax_range(0, 10, 2, 5), Some(CfRange { location: 2, length: 3 }));
        assert_eq!(ax_range(15_000, 10, 2, 5), Some(CfRange { location: 15_002, length: 3 }));
        assert_eq!(ax_range(0, 10, 5, 11), None);
        assert_eq!(ax_range(0, 10, 6, 5), None);
        assert_eq!(from_ax_range(0, 10, CfRange { location: 2, length: 3 }), Some((2, 5)));
        assert_eq!(from_ax_range(15_000, 10, CfRange { location: 15_002, length: 3 }), Some((2, 5)));
        assert_eq!(from_ax_range(15_000, 10, CfRange { location: 14_999, length: 3 }), None, "before the part read");
        assert_eq!(from_ax_range(0, 10, CfRange { location: 8, length: 3 }), None, "past its end");
        assert_eq!(from_ax_range(0, 10, CfRange { location: -1, length: 0 }), None);
        // Tibetan stacks are several UTF-16 units; AX counts units, like the session.
        let text = "བཀྲ་ཤིས་";
        let n = text.encode_utf16().count();
        assert_eq!(from_ax_range(0, n, CfRange { location: 0, length: n as isize }), Some((0, n)));
    }

    #[test]
    fn line_ranges_are_cut_to_the_part_read() {
        assert_eq!(clamp_to_part(100, 50, CfRange { location: 90, length: 20 }), Some((0, 10)));
        assert_eq!(clamp_to_part(100, 50, CfRange { location: 140, length: 20 }), Some((40, 50)));
        assert_eq!(clamp_to_part(100, 50, CfRange { location: 200, length: 5 }), None);
        assert_eq!(clamp_to_part(0, 50, CfRange { location: 10, length: 5 }), Some((10, 15)));
    }

    #[test]
    fn edits_go_in_back_to_front_and_never_overlap() {
        let edits = [edit(0, 1, "I", "I"), edit(2, 5, "has", "have"), edit(6, 7, "a", "an")];
        let order: Vec<usize> = back_to_front(&edits, 20).unwrap().iter().map(|e| e.start).collect();
        assert_eq!(order, [6, 2, 0]);
        assert!(back_to_front(&[edit(2, 5, "has", "x"), edit(4, 6, "s ", "y")], 20).is_none(), "overlap");
        assert!(back_to_front(&[edit(2, 25, "x", "y")], 20).is_none(), "past the end");
        // An insertion right where another edit ends is fine.
        assert!(back_to_front(&[edit(2, 5, "has", "x"), edit(5, 5, "", ",")], 20).is_some());
    }

    #[test]
    fn spots_are_cut_at_line_ends() {
        // Lines: [0, 10), [10, 20), [20, 30).
        let line_of = |i: usize| Some((i / 10) as i64);
        let line_range = |l: i64| Some((l as usize * 10, l as usize * 10 + 10));
        assert_eq!(split_by_lines(3, 7, line_of, line_range), [(3, 7)]);
        assert_eq!(split_by_lines(8, 23, line_of, line_range), [(8, 10), (10, 20), (20, 23)]);
        assert_eq!(split_by_lines(5, 5, line_of, line_range), []);
        // An app without line information: one box for the whole spot.
        assert_eq!(split_by_lines(8, 23, |_| None, line_range), [(8, 23)]);
        assert_eq!(split_by_lines(8, 23, line_of, |_| None), [(8, 23)]);
    }

    #[test]
    fn points_become_pixels_per_display() {
        let displays = [(CgRect::new(0.0, 0.0, 1440.0, 900.0), 2.0), (CgRect::new(1440.0, -200.0, 1920.0, 1080.0), 1.0), (CgRect::new(-1280.0, 0.0, 1280.0, 800.0), 2.0)];
        // On the Retina main display: doubled.
        assert_eq!(to_pixels(CgRect::new(100.0, 50.5, 30.0, 12.0), &displays), Rect { x: 200, y: 101, width: 60, height: 24 });
        // On a plain display to the right, partly above the main one: as is.
        assert_eq!(to_pixels(CgRect::new(1500.0, -100.0, 30.0, 12.0), &displays), Rect { x: 1500, y: -100, width: 30, height: 12 });
        // On a Retina display to the left (negative x).
        assert_eq!(to_pixels(CgRect::new(-640.0, 10.0, 10.0, 10.0), &displays), Rect { x: -1280, y: 20, width: 20, height: 20 });
        // Off every display: the main display's scale.
        assert_eq!(to_pixels(CgRect::new(5000.0, 5000.0, 1.0, 1.0), &displays), Rect { x: 10_000, y: 10_000, width: 2, height: 2 });
        assert_eq!(to_pixels(CgRect::new(1.0, 2.0, 3.0, 4.0), &[]), Rect { x: 1, y: 2, width: 3, height: 4 });
    }
}
