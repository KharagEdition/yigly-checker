//! The app's language (Settings → General → App language): English or Tibetan, for every window and
//! the tray menu. The setting is "auto", "en" or "bo". "auto" follows the interface language saved
//! with the signed-in account (the website's Writing preferences, `GET /v1/user/profile`), and
//! without one the system language (Tibetan if Windows, or the first macOS preferred language, is Tibetan; else English). The windows hold all their own text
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

/// The signed-in account's interface language, once read (None: signed out, or none saved).
static PROFILE: Mutex<Option<Locale>> = Mutex::new(None);

/// Remembers the account's interface language ("en", "bo" or none); true when it changed.
pub fn set_profile(language: Option<&str>) -> bool {
    let new = language.and_then(|l| match l {
        "en" => Some(Locale::En),
        "bo" => Some(Locale::Bo),
        _ => None,
    });
    let mut p = PROFILE.lock().unwrap();
    let changed = *p != new;
    *p = new;
    changed
}

/// The language a setting means here.
pub fn resolve(setting: &str) -> Locale {
    let profile = *PROFILE.lock().unwrap();
    resolve_with(setting, profile, system_is_tibetan)
}

fn resolve_with(setting: &str, profile: Option<Locale>, system_is_tibetan: impl FnOnce() -> bool) -> Locale {
    match setting {
        "en" => Locale::En,
        "bo" => Locale::Bo,
        _ => match profile {
            Some(l) => l,
            None if system_is_tibetan() => Locale::Bo,
            None => Locale::En,
        },
    }
}

/// A Windows language id is Tibetan (LANG_TIBETAN, any region).
#[cfg_attr(not(windows), allow(dead_code))]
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

/// The first language in System Settings → General → Language & Region is Tibetan. Apps opened
/// from Finder or at login get no `LANG`, so it is read from the user's preferred languages.
#[cfg(target_os = "macos")]
fn system_is_tibetan() -> bool {
    use objc2_foundation::NSLocale;
    let languages = NSLocale::preferredLanguages();
    languages.firstObject().is_some_and(|first| is_tibetan_tag(&first.to_string()))
}

#[cfg(not(any(windows, target_os = "macos")))]
fn system_is_tibetan() -> bool {
    std::env::var("LANG").is_ok_and(|l| is_tibetan_tag(&l))
}

/// A language tag (`bo`, `bo-CN`, `bo_IN.UTF-8`) is Tibetan.
#[cfg_attr(windows, allow(dead_code))]
pub fn is_tibetan_tag(tag: &str) -> bool {
    let primary = tag.split(['-', '_', '.', '@']).next().unwrap_or("");
    primary.eq_ignore_ascii_case("bo")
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

/// The menu-bar menu's two grey status rows (macOS): whether Yigly is on, and who is signed in.
/// `user` is the account's name or email, None when signed out.
/// The Tibetan "not signed in" is an AI draft that needs a native speaker's review.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub fn status_labels(locale: Locale, paused: bool, user: Option<&str>) -> [String; 2] {
    let (on, off, signed_in, signed_out) = match locale {
        Locale::En => ("Yigly is on", "Yigly is paused", "Signed in as", "Not signed in"),
        Locale::Bo => ("Yigly ལས་ཀ་བྱེད་བཞིན་ཡོད།", "Yigly མཚམས་བཞག་ཡོད།", "ནང་འཛུལ་བྱས་མཁན།", "ནང་འཛུལ་བྱས་མེད།"),
    };
    let state = if paused { off } else { on };
    let who = match user.map(str::trim).filter(|u| !u.is_empty()) {
        Some(u) => format!("{signed_in} {u}"),
        None => signed_out.to_string(),
    };
    [state.to_string(), who]
}

struct TrayItems {
    open: MenuItem<tauri::Wry>,
    pause: CheckMenuItem<tauri::Wry>,
    quit: MenuItem<tauri::Wry>,
    /// The status rows (macOS only), with what they show now.
    status: Option<[MenuItem<tauri::Wry>; 2]>,
    locale: Locale,
    paused: bool,
    user: Option<String>,
}

impl TrayItems {
    /// The status rows with the words they should show now.
    fn status_now(&self) -> Vec<(MenuItem<tauri::Wry>, String)> {
        match &self.status {
            Some(rows) => rows.iter().cloned().zip(status_labels(self.locale, self.paused, self.user.as_deref())).collect(),
            None => vec![],
        }
    }
}

/// Relabels menu items. Called with no lock held: a menu call from another thread waits for the
/// main thread, which may itself be waiting for the lock.
fn relabel(rows: Vec<(MenuItem<tauri::Wry>, String)>) {
    for (row, label) in rows {
        let _ = row.set_text(label);
    }
}

static TRAY: Mutex<Option<TrayItems>> = Mutex::new(None);

/// Keeps the tray's items so a language change can relabel them.
pub fn keep_tray_items(
    open: MenuItem<tauri::Wry>,
    pause: CheckMenuItem<tauri::Wry>,
    quit: MenuItem<tauri::Wry>,
    status: Option<[MenuItem<tauri::Wry>; 2]>,
    locale: Locale,
) {
    *TRAY.lock().unwrap() = Some(TrayItems { open, pause, quit, status, locale, paused: false, user: None });
}

/// Shows `locale` everywhere: the tray's items, and every window (the `ui_language` event).
pub fn apply(handle: &AppHandle, locale: Locale) {
    let items = TRAY.lock().unwrap().as_mut().map(|t| {
        t.locale = locale;
        (t.open.clone(), t.pause.clone(), t.quit.clone(), t.status_now())
    });
    if let Some((open_item, pause_item, quit_item, status)) = items {
        let [open, pause, quit] = tray_labels(locale);
        let _ = open_item.set_text(open);
        let _ = pause_item.set_text(pause);
        let _ = quit_item.set_text(quit);
        relabel(status);
    }
    let _ = handle.emit("ui_language", locale);
}

/// Shows whether Yigly is paused and who is signed in on the menu's status rows (macOS; nothing
/// elsewhere). Only relabels when something changed.
pub fn set_tray_status(paused: bool, user: Option<String>) {
    let rows = TRAY.lock().unwrap().as_mut().and_then(|t| {
        let changed = t.status.is_some() && (t.paused != paused || t.user != user);
        changed.then(|| {
            t.paused = paused;
            t.user = user;
            t.status_now()
        })
    });
    if let Some(rows) = rows {
        relabel(rows);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_chosen_language_wins_over_windows() {
        assert_eq!(resolve_with("en", Some(Locale::Bo), || true), Locale::En);
        assert_eq!(resolve_with("bo", Some(Locale::En), || false), Locale::Bo);
    }

    #[test]
    fn auto_follows_the_account_then_windows() {
        assert_eq!(resolve_with("auto", None, || true), Locale::Bo);
        assert_eq!(resolve_with("auto", None, || false), Locale::En);
        assert_eq!(resolve_with("auto", Some(Locale::Bo), || false), Locale::Bo);
        assert_eq!(resolve_with("auto", Some(Locale::En), || true), Locale::En);
        // An unknown value (hand-edited file) is "auto".
        assert_eq!(resolve_with("fr", None, || false), Locale::En);
    }

    #[test]
    fn the_account_language_is_kept_and_changes_are_noticed() {
        assert!(set_profile(Some("bo")));
        assert!(!set_profile(Some("bo")));
        assert!(set_profile(Some("xx")), "an unknown language is none");
        assert!(!set_profile(None));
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
    fn tibetan_language_tags() {
        for tag in ["bo", "bo-CN", "bo_IN", "bo_IN.UTF-8", "BO"] {
            assert!(is_tibetan_tag(tag), "{tag}");
        }
        for tag in ["en", "en-US", "en_US.UTF-8", "bod", "zh-Hans", ""] {
            assert!(!is_tibetan_tag(tag), "{tag}");
        }
    }

    #[test]
    fn status_rows_say_on_or_paused_and_who_is_signed_in() {
        assert_eq!(status_labels(Locale::En, false, Some("Pema")), ["Yigly is on".to_string(), "Signed in as Pema".to_string()]);
        assert_eq!(status_labels(Locale::En, true, None), ["Yigly is paused".to_string(), "Not signed in".to_string()]);
        assert_eq!(status_labels(Locale::En, false, Some("  ")), ["Yigly is on".to_string(), "Not signed in".to_string()]);
        for paused in [false, true] {
            for row in status_labels(Locale::Bo, paused, None) {
                assert!(row.chars().any(|c| ('\u{0F00}'..='\u{0FFF}').contains(&c)), "{row}");
            }
        }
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
