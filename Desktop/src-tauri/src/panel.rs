//! macOS: Yigly's floating windows (pill, card, underlines, selection button and popup) as
//! non-activating panels, so a click on them never makes Yigly the active app: the app being typed
//! in keeps its caret, its selection and the keyboard (docs/design/MAC-PARITY.md D6, risk 1).
//!
//! Tauri makes ordinary `NSWindow`s. A window that is not an `NSPanel` still activates its app on a
//! click, even when it can't become key (`focusable(false)`). `NSPanel`'s non-activating style is
//! carried by the window server's "prevents activation" tag, which AppKit also offers on every
//! window (`_setPreventsActivation:`); that is set here, without changing the window's class (tao
//! keeps its own state in the window object, so swapping the class under it is unsafe).
//! Also: shown on every Space and over full-screen apps, never hidden when Yigly is not active.
//! When the private call is missing (a future macOS), the window still works, but a click on it
//! activates Yigly: logged, so a test run sees it.

use tauri::WebviewWindow;

/// `NSWindowCollectionBehavior`: on every Space, beside full-screen apps, not in ⌘` cycling, not
/// moved by Mission Control.
const CAN_JOIN_ALL_SPACES: usize = 1 << 0;
const STATIONARY: usize = 1 << 4;
const IGNORES_CYCLE: usize = 1 << 6;
const FULL_SCREEN_AUXILIARY: usize = 1 << 8;

/// The behaviour every Yigly floating window gets.
pub const COLLECTION_BEHAVIOR: usize = CAN_JOIN_ALL_SPACES | STATIONARY | IGNORES_CYCLE | FULL_SCREEN_AUXILIARY;

/// Makes `window` a non-activating floating window (see the module docs). Runs on the main thread.
pub fn make_non_activating(window: &WebviewWindow) {
    let label = window.label().to_string();
    let w = window.clone();
    let done = window.run_on_main_thread(move || {
        let Ok(ns_window) = w.ns_window() else {
            log::warn!("{label}: no NSWindow");
            return;
        };
        // SAFETY: on the main thread, with the live NSWindow Tauri made for this window; only
        // NSWindow methods are sent, and the private one only after `respondsToSelector:`.
        unsafe { apply(ns_window, &label) };
    });
    if let Err(e) = done {
        log::warn!("{}: panel setup: {e}", window.label());
    }
}

unsafe fn apply(ns_window: *mut std::ffi::c_void, label: &str) {
    use objc2::runtime::AnyObject;
    use objc2::{msg_send, sel};
    let w: &AnyObject = &*(ns_window as *const AnyObject);
    let _: () = msg_send![w, setCollectionBehavior: COLLECTION_BEHAVIOR];
    let _: () = msg_send![w, setHidesOnDeactivate: false];
    let can: bool = msg_send![w, respondsToSelector: sel!(_setPreventsActivation:)];
    if can {
        let _: () = msg_send![w, _setPreventsActivation: true];
        let check: bool = msg_send![w, respondsToSelector: sel!(_preventsActivation)];
        let on = check && { msg_send![w, _preventsActivation] };
        log::info!("{label}: non-activating (prevents activation: {})", if check { on.to_string() } else { "unknown".into() });
    } else {
        log::warn!("{label}: this macOS has no non-activating windows; a click will activate Yigly");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn floating_windows_follow_the_user_across_spaces_and_full_screen() {
        assert_eq!(COLLECTION_BEHAVIOR, 0b1_0101_0001);
    }
}
