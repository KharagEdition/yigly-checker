//! The app's language (Settings → General → App language): English or Tibetan, for every window and
//! the tray menu. The setting is "auto", "en" or "bo"; "auto" follows the Windows display language
//! (Tibetan if Windows is set to Tibetan, else English). The windows hold all their own text
//! (src/lib/i18n.tsx); the core only tells them the language (`ui_language` event) and relabels the
//! tray, so a change shows at once, without a restart.
//!
//! The tray's Tibetan labels are an AI draft that needs a native speaker's review
//! (docs/engineering/i18n-audit-2026-11-30-desktop.md §6).

use std::sync::Mutex;

use serde::Serialize;
use tauri::menu::{CheckMenuItem, MenuItem};
use tauri::{AppHandle, Emitter};

/// A language the app can show.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub enum Locale {
    #[serde(rename = "en")]
    En,
    #[serde(rename = "bo")]
    Bo,
}

/// The setting's values. Anything else (an older or hand-edited file) means "auto".
pub fn parse(value: &str) -> Option<&'static str> {
    match value {
        "auto" => Some("auto"),
        "en" => Some("en"),
        "bo" => Some("bo"),
        _ => None,
    }
}

/// The language a setting means here.
pub fn resolve(setting: &str) -> Locale {
    resolve_with(setting, system_is_tibetan)
}

fn resolve_with(setting: &str, system_is_tibetan: impl FnOnce() -> bool) -> Locale {
    match setting {
        "en" => Locale::En,
        "bo" => Locale::Bo,
        _ if system_is_tibetan() => Locale::Bo,
        _ => Locale::En,
    }
}

/// A Windows language id is Tibetan (LANG_TIBETAN, any region).
pub fn is_tibetan_langid(id: u16) -> bool {
    id & 0x3ff == 0x51
}

/// Windows shows itself in Tibetan, or the user's regional format is Tibetan.
#[cfg(windows)]
fn system_is_tibetan() -> bool {
    use windows::Win32::Globalization::{GetUserDefaultLangID, GetUserDefaultUILanguage};
    // SAFETY: both only read the current user's language settings.
    unsafe { is_tibetan_langid(GetUserDefaultUILanguage()) || is_tibetan_langid(GetUserDefaultLangID()) }
}

#[cfg(not(windows))]
fn system_is_tibetan() -> bool {
    std::env::var("LANG").is_ok_and(|l| l.starts_with("bo"))
}

/// What `get_ui_language` answers: the setting and what it means now.
#[derive(Debug, Clone, Serialize)]
pub struct Answer {
    pub setting: &'static str,
    pub locale: Locale,
}

pub fn answer(setting: &str) -> Answer {
    let setting = parse(setting).unwrap_or("auto");
    Answer { setting, locale: resolve(setting) }
}

/// The tray menu's words: Open, Pause, Quit.
pub fn tray_labels(locale: Locale) -> [&'static str; 3] {
    match locale {
        Locale::En => ["Open Yigly", "Pause Yigly", "Quit Yigly"],
        Locale::Bo => ["Yigly ཁ་ཕྱེ།", "Yigly མཚམས་འཇོག", "Yigly ཁ་རྒྱག"],
    }
}

struct TrayItems {
    open: MenuItem<tauri::Wry>,
    pause: CheckMenuItem<tauri::Wry>,
    quit: MenuItem<tauri::Wry>,
}

static TRAY: Mutex<Option<TrayItems>> = Mutex::new(None);

/// Keeps the tray's items so a language change can relabel them.
pub fn keep_tray_items(open: MenuItem<tauri::Wry>, pause: CheckMenuItem<tauri::Wry>, quit: MenuItem<tauri::Wry>) {
    *TRAY.lock().unwrap() = Some(TrayItems { open, pause, quit });
}

/// Shows `locale` everywhere: the tray's items, and every window (the `ui_language` event).
pub fn apply(handle: &AppHandle, locale: Locale) {
    if let Some(t) = TRAY.lock().unwrap().as_ref() {
        let [open, pause, quit] = tray_labels(locale);
        let _ = t.open.set_text(open);
        let _ = t.pause.set_text(pause);
        let _ = t.quit.set_text(quit);
    }
    let _ = handle.emit("ui_language", locale);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_chosen_language_wins_over_windows() {
        assert_eq!(resolve_with("en", || true), Locale::En);
        assert_eq!(resolve_with("bo", || false), Locale::Bo);
    }

    #[test]
    fn auto_follows_windows() {
        assert_eq!(resolve_with("auto", || true), Locale::Bo);
        assert_eq!(resolve_with("auto", || false), Locale::En);
        // An unknown value (hand-edited file) is "auto".
        assert_eq!(resolve_with("fr", || false), Locale::En);
    }

    #[test]
    fn only_known_settings_are_taken() {
        assert_eq!(parse("bo"), Some("bo"));
        assert_eq!(parse("auto"), Some("auto"));
        assert_eq!(parse("tibetan"), None);
        assert_eq!(answer("nonsense").setting, "auto");
    }

    #[test]
    fn tibetan_language_ids() {
        assert!(is_tibetan_langid(0x0451)); // bo-CN
        assert!(is_tibetan_langid(0x0851)); // bo-BT (old id)
        assert!(!is_tibetan_langid(0x0409)); // en-US
        assert!(!is_tibetan_langid(0x0439)); // hi-IN
    }

    #[test]
    fn tray_labels_exist_in_both_languages() {
        for l in [Locale::En, Locale::Bo] {
            assert!(tray_labels(l).iter().all(|s| !s.trim().is_empty()));
        }
        assert!(tray_labels(Locale::Bo).iter().all(|s| s.chars().any(|c| ('\u{0F00}'..='\u{0FFF}').contains(&c))));
        assert_eq!(serde_json::to_string(&Locale::Bo).unwrap(), "\"bo\"");
    }
}
